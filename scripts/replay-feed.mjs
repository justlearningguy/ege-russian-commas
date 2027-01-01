// Counterfactual selections only. The history advances by the real answer,
// never by a synthetic outcome assigned to a recommendation.
import {autoDeck,baselineAutoDeck} from '../src/engine/sharedFeed.ts'
import {passageKey,transferPlan} from '../src/engine/transferFeed.ts'
import {builtIn} from '../src/engine/storage.ts'
import {orderedAttempts} from '../src/engine/estimate.ts'
import {dueWords,pendingRetries} from '../src/engine/repetition.ts'
import {exposureIndex} from '../src/engine/provenance.ts'
import {quietPlan} from '../src/engine/quiet.ts'
import {exerciseTags} from '../src/engine/balance.ts'
import {contactsFor} from '../src/engine/skillFacts.ts'

const day=86400000
const windows=[1,3,5,10]
const key=(task,tag)=>task+'/'+tag
const average=xs=>xs.length?xs.reduce((a,b)=>a+b,0)/xs.length:null

// Keep the original 8/10 benchmark fixed across policies. Count distinct
// recommendations separately: a learner may actually have answered another item.
function targeted(){
  const numbers=new Set(),rules=new Set(),tags=new Set()
  let weakFresh=0,weakNumberFresh=0
  function add(q,weak,firsts){
    if(q.ruleTags.some(t=>weak.has(t))){
      weakFresh++
      rules.add(q.id)
      for(const tag of q.ruleTags)if(weak.has(tag))tags.add(tag)
    }
    const outcomes=firsts.get(q.taskNumber)
    if(q.taskNumber!==4&&outcomes?.length===10&&outcomes.filter(Boolean).length<8){
      weakNumberFresh++
      numbers.add(q.id)
    }
  }
  return {add,totals:()=>({weakFresh,weakUnique:rules.size,weakTags:tags.size,weakNumberFresh,weakNumberUnique:numbers.size})}
}

// Estimate costs on the intersection only. Only prior positive first-response
// times without a required minimum qualify. No elapsed time is imputed for gaps.
function pairedCosts(){
  const targetedMoves=targeted()
  let steps=0,total=0
  function observe(cost,q,state){
    steps++
    total+=cost
    if(state.fresh(q))targetedMoves.add(q,state.weak,state.firsts)
  }
  function summarize(){
    const totals=targetedMoves.totals()
    const rates=Object.fromEntries(Object.entries(totals).map(([name,n])=>[name+'PerHour',total?n*3600/total:null]))
    return {steps,seconds:steps?total/steps:null,...totals,...rates}
  }
  return {observe,summarize}
}

// Audit the reason assigned at selection time against the actual intervening
// contacts. Merely recommending a test is not a measurement of retention.
function auditDelay(q,{history,checks,bank,full,now,exposed}){
  const tag=q.choice.target
  const last=contactsFor(history,checks,full).findLast(e=>e.tags.includes(tag))
  const start=q.choice.algorithm==='transfer-v3'
    ?transferPlan(bank,history,now,new Set(),exposed).needs.get(tag)?.practice
    :q.choice.trainingAt
  if(start===undefined||!last?.a||last.date!==start)return 'interrupted'
  if(now-start<7*day||now-start>14*day)return 'outOfWindow'
  return 'inWindow'
}

function accumulator(){
  const numbers=new Set(),ids=new Set(),delays=[],costs=[]
  const targets=targeted(),paired=pairedCosts(),hits=new Map()
  let moves=0,repeats=0,lastExample=0,unfamiliar=0,words=0,errors=0,previous,consecutive=0
  const selected=new Set()
  let opportunities=0
  const checks={delayed:0,interrupted:0,outOfWindow:0,inWindow:0}
  function observe(q,state,pairedStep){
    if(!q)return
    const {history,now,known,weak,firsts,times,remaining,open}=state
    moves++
    consecutive+=Number(previous===q.id)
    previous=q.id
    ids.add(q.id)
    numbers.add(q.taskNumber)
    if(q.choice?.kind==='delayed'){
      checks.delayed++
      checks[auditDelay(q,state)]++
    }
    const sample=times.get(q.taskNumber)?.slice(-10).sort((a,b)=>a-b)
    // Preserve the original upper median for the unpaired descriptive metric.
    if(sample?.length)costs.push(sample[Math.floor(sample.length/2)])
    if(pairedStep){
      const mid=(sample.length-1)/2
      paired.observe((sample[Math.floor(mid)]+sample[Math.ceil(mid)])/2,q,state)
    }
    if(known.has(q.id)){
      repeats++
      const a=known.get(q.id)
      if(!a.correct){
        errors++
        const i=history.lastIndexOf(a)
        const ready=Math.min(a.date+day,history[i+5]?.date??Infinity)
        delays.push(Math.max(0,now-ready)/day)
      }else if(q.stress){
        words++
        delays.push(dueWords(history,now).get(q.id)??0)
      }
    }else if(state.fresh(q)){
      unfamiliar++
      const cycles=state.due.get(q.id)
      if(cycles?.length){
        opportunities++
        for(const k of cycles)selected.add(k)
      }
      targets.add(q,weak,firsts)
      lastExample+=Number(q.ruleTags.some(tag=>remaining.get(tag)===1))
      for(const tag of q.ruleTags){
        const missed=open.get(key(q.taskNumber,tag))
        if(missed!==undefined&&!hits.has(missed))hits.set(missed,history.length-missed)
      }
    }
  }
  function summarize(){
    const recentByStep=windows.map(limit=>[...hits.values()].filter(n=>n<=limit).length)
    return {moves,coverage:numbers.size,unique:ids.size,consecutive,repeats,words,errors,unfamiliar,lastExample,
      delay:average(delays),overdueSamples:delays.length,seconds:average(costs),timed:costs.length,
      ...targets.totals(),...checks,opportunities,selectedCycles:selected.size,recentHits:recentByStep[2],recentByStep,paired:paired.summarize()}
  }
  return {observe,summarize}
}

export function replayFeed(raw,checks=[],bank=builtIn){
  const pool=bank.filter(q=>q.key!=='pending')
  const full=new Map([...builtIn,...bank].map(q=>[q.id,q]))
  const ordered=orderedAttempts(raw).filter(a=>full.get(a.id)?.key!=='pending'&&full.has(a.id))
  const versions={baseline:accumulator(),v3:accumulator(),current:accumulator()}
  const weak=new Set(),known=new Map(),times=new Map(),texts=new Set(),firsts=new Map()
  const open=new Map(),eligible=new Set(),dueCycles=new Set()
  const history=[]
  for(const a of ordered){
    const now=a.date
    const priorChecks=checks.filter(c=>c.date<now)
    const exposed=exposureIndex(priorChecks)
    for(const id of exposed.keys()){
      const item=full.get(id)
      const text=item&&passageKey(item)
      if(text)texts.add(text)
    }
    const fresh=q=>!known.has(q.id)&&!exposed.has(q.id)&&!texts.has(passageKey(q))
    // Open one window per missed task/tag. Count an eligible attempt only once
    // even if several tags match. The available bank can only shrink over time.
    for(const [k,i] of open)if(history.length-i>windows.at(-1)||now-history[i].date>day)open.delete(k)
    // Apply the same opportunity definition to all strategies, including
    // the original algorithm which had no label for a spaced assessment.
    const windowsOpen=quietPlan(history,priorChecks,full,now,exposed).due
    const remaining=new Map(),due=new Map()
    for(const q of pool){
      if(!fresh(q))continue
      if(windowsOpen.size){
        const keys=exerciseTags(q).filter(t=>windowsOpen.has(t)).map(t=>JSON.stringify([t,windowsOpen.get(t)]))
        if(keys.length)due.set(q.id,keys)
        for(const k of keys)dueCycles.add(k)
      }
      for(const tag of q.ruleTags){
        remaining.set(tag,(remaining.get(tag)??0)+1)
        const i=open.get(key(q.taskNumber,tag))
        if(i!==undefined)eligible.add(i)
      }
    }
    const progress={history,saved:[]}
    const state={history,now,due,known,weak,firsts,times,remaining,open,fresh,exposed,checks:priorChecks,bank:pool,full}
    const options={exposures:exposed,checks:priorChecks}
    const choices={
      baseline:baselineAutoDeck(pool,progress,now)[0],
      v3:autoDeck(pool,progress,now,{...options,v3:true})[0],
      current:autoDeck(pool,progress,now,options)[0]
    }
    const pairedStep=Object.values(choices).every(q=>q&&times.get(q.taskNumber)?.length>=5)
    for(const [name,q] of Object.entries(choices))versions[name].observe(q,state,pairedStep)
    if(!known.has(a.id)){
      const durations=times.get(a.task)??[]
      if(!a.paced&&Number.isFinite(a.seconds)&&a.seconds>0)durations.push(a.seconds)
      times.set(a.task,durations)
      firsts.set(a.task,[...(firsts.get(a.task)??[]),a.correct].slice(-10))
      if(a.correct&&!a.hintUsed&&!exposed.has(a.id))for(const tag of a.tags)weak.delete(tag)
    }
    const item=full.get(a.id)
    if(fresh(item)&&!a.hintUsed&&a.confidence!=='unsure'&&!a.mistakes.some(m=>m.tag==='outside')){
      for(const tag of a.tags)open.delete(key(a.task,tag))
    }
    for(const {tag} of a.mistakes)if(tag!=='outside'){
      weak.add(tag)
      if(a.task!==4&&a.tags.includes(tag))open.set(key(a.task,tag),history.length)
    }
    const text=passageKey(item)
    if(text)texts.add(text)
    history.push(a)
    known.set(a.id,a)
  }
  const end=ordered.at(-1)?.date
  return {steps:ordered.length,dueCycles:dueCycles.size,recentEligible:eligible.size,
    ...Object.fromEntries(Object.entries(versions).map(([name,x])=>[name,x.summarize()])),
    eligible:end===undefined?null:{errors:pendingRetries(history,end).pending.size,words:dueWords(history,end).size}}
}
