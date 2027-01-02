import {dayNumber,firstAttempts} from './activity.ts'
import {secondary2026,type ScorePoint} from './forecast.ts'
import {ALL_TASKS,validNotes,type Attempt,type Task} from './model.ts'
import {builtIn,canonicalId} from './storage.ts'
import {comparePaper} from './paper.ts'
import {exposureIndex,keyVersion,formatFor,type JournalRow} from './provenance.ts'
import {matchesSet,stressSets} from './stressSets.ts'
import {roundId,validStressAnswer,wordHistory} from './stressRound.ts'
import {passageKey} from './transferFeed.ts'
import {contactsFor} from './skillFacts.ts'
import {wordResults,needsNotes} from './wordMemory.ts'

const bank=new Map(builtIn.map(q=>[q.id,q]))
const localDay=(date:number)=>dayNumber(new Date(date))
type Detail={kind:string;attempt?:Attempt;answer?:{draft?:string};pending?:boolean;assisted?:boolean
  correct?:boolean;unknown?:boolean;keyVersion?:string;choice?:{keyVersion?:string;kind?:string};short?:boolean;mode?:string}
type Sample={a:Attempt;day:number;score:number;quality:'legacy'|'recorded';unknown:boolean;help:boolean
  familiarText:boolean;format:string;short?:boolean;mode?:string}
const double=(n:number)=>n===8||n===22
const validAttempt=(a:Attempt)=>!a.stressRound||validStressAnswer(a)&&roundId(a.stressRound)===a.id

export function orderedAttempts(history:Attempt[]){
  const ordered=[...history].sort((a,b)=>a.date-b.date||(a.uid<b.uid?-1:a.uid>b.uid?1:0))
  const seen=new Set<string>()
  return ordered.filter(a=>!seen.has(a.uid)&&seen.add(a.uid)).map(a=>{
    const id=canonicalId(a.id)
    return id===a.id?a:{...a,id}
  })
}

function allSamples(history:Attempt[],checks:JournalRow[],through:number,includeHelp=false){
  const logs=new Map<string,Detail>()
  const exposed=exposureIndex(checks)
  const fixed=fixedRounds(checks,through)
  for(const {detail} of checks){
    const d=detail as Detail
    if(d?.kind==='exam'&&d.attempt?.uid&&!logs.has(d.attempt.uid))logs.set(d.attempt.uid,d)
  }
  const texts=new Map<string,number>()
  for(const [id,date] of exposed){
    const q=bank.get(canonicalId(id))
    const text=q&&passageKey(q)
    if(text)texts.set(text,Math.min(date,texts.get(text)??Infinity))
  }
  const rows:Sample[]=[]
  for(const a of firstAttempts(orderedAttempts(history),Infinity)){
    const day=localDay(a.date)
    if(day>through)break
    const record=logs.get(a.uid)
    const d=record?.attempt&&canonicalId(record.attempt.id)===a.id&&record.attempt.task===a.task&&
      record.correct===a.correct?record:undefined
    const help=!!a.hintUsed||!!d?.assisted
    if(a.stressRound){
      if(!validAttempt(a)||(fixed.get(a.id)?.a.date??Infinity)<=a.date)continue
      fixed.delete(a.id)
      if(d?.pending||help&&!includeHelp)continue
      rows.push({a,day,score:help?0:Number(a.correct),unknown:a.stressRound.unknown,help,
        quality:'recorded',format:'kim4',familiarText:false})
      continue
    }
    const q=bank.get(a.id)
    if(!q||q.taskNumber!==a.task)continue
    const text=passageKey(q),familiarText=!!text&&(texts.get(text)??Infinity)<=a.date
    if(text)texts.set(text,a.date)
    if(q.key==='pending'||d?.pending||((exposed.get(a.id)??Infinity)<=a.date))continue
    if((d?.keyVersion&&d.keyVersion!==keyVersion(q))||(d?.choice?.keyVersion&&d.choice.keyVersion!==keyVersion(q)))continue
    if(help&&!includeHelp)continue
    const unknown=d?.unknown===true
    let score=Number(a.correct)
    let reliable=typeof d?.assisted==='boolean'&&typeof d.unknown==='boolean'
    if(double(a.task)){
      const draft=d?.answer?.draft
      if(!unknown&&typeof draft==='string'&&!/^[1-9]{5}$/.test(draft)){
        score=0
        if(a.correct)continue
      }else if(!unknown&&typeof draft==='string'&&d?.keyVersion){
        score=comparePaper(q,draft).points??0
        if((score===2)!==a.correct)continue
      }else if(!unknown){
        if(a.tags.length!==5||a.mistakes.length>5||a.mistakes.some(m=>!a.tags.includes(m.tag)))continue
        score=a.correct?2:a.mistakes.length>0&&a.mistakes.length<=2?1:0
        reliable=false
      }
    }
    rows.push({a,score:help||unknown?0:score,day,unknown,help,quality:reliable?'recorded':'legacy',
      familiarText,format:formatFor(q),short:d?.short,mode:d?.mode})
  }
  return {rows,fixed:[...fixed.values()].filter(s=>includeHelp||!s.help)}
}

export function samples(history:Attempt[],checks:JournalRow[],through:number,includeHelp=false){
  return allSamples(history,checks,through,includeHelp).rows
}

function fixedRounds(checks:JournalRow[],through:number){
  const rows=new Map<string,Sample>(),seen=new Set<string>()
  for(const {date,detail} of checks.slice().sort((a,b)=>a.date-b.date)){
    const d=detail as {kind:string;id:string;words:string[];answer:number[];unknown:boolean;correct:boolean;seconds:number;repeat?:boolean;assisted?:boolean}
    if(d?.kind!=='stressSet'||localDay(date)>through||seen.has(d.id))continue
    seen.add(d.id)
    const set=stressSets.find(s=>s.id===d.id)
    if(!set||d.repeat||!Array.isArray(d.words)||d.words.join('|')!==set.words.join('|')||
      !Array.isArray(d.answer)||!d.answer.every(x=>Number.isInteger(x)&&x>=1&&x<=5)||
      typeof d.unknown!=='boolean'||!Number.isFinite(d.seconds)||d.seconds<0)continue
    const correct=!d.unknown&&matchesSet(set,d.answer)
    if(correct!==d.correct)continue
    const id=roundId(set),help=!!d.assisted
    const tags=[...new Set(set.words.flatMap(id=>bank.get(id)!.ruleTags))]
    const stressRound={words:set.words,forms:set.forms,answer:d.answer,unknown:d.unknown}
    rows.set(id,{a:{uid:set.id,id,task:4,tags,mistakes:[],correct,seconds:d.seconds,date,stressRound},quality:'recorded',
      day:localDay(date),score:help?0:Number(correct),help,unknown:d.unknown,format:'kim4',familiarText:false})
  }
  return rows
}

export function stressRows(checks:JournalRow[],through:number,history:Attempt[]=[]){
  const {rows,fixed}=allSamples(history.filter(a=>a.stressRound),checks,through)
  return rows.concat(fixed).sort((a,b)=>a.a.date-b.a.date)
}

function snapshot(rows:Sample[],day:number){
  const grouped=new Map<Task,number[]>()
  const last=new Map<Task,number>()
  let total=0,hits=0,legacy=0,words=0,rightWords=0,lastWord=-Infinity
  for(const row of rows){
    if(row.day>day||row.day<=day-90)continue
    if(row.quality==='legacy')legacy++
    const n=row.a.task
    if(n===4&&row.format==='word'){
      words++
      rightWords+=row.score
      lastWord=row.day
      continue
    }
    const group=grouped.get(n)??[]
    group.push(row.score)
    grouped.set(n,group)
    last.set(n,row.day)
    if(!double(n)&&n!==4){total++;hits+=row.score}
  }
  const base=total?hits/total:.5
  const missing:{task:Task;need:number;stale:boolean}[]=[]
  let expected=0,filled=0,wordEstimate=false
  for(const task of ALL_TASKS){
    const values=grouped.get(task)??[],n=values.length
    const stale=(last.get(task)??-Infinity)<=day-30
    const sum=values.reduce((x,y)=>x+y,0)
    if(task===4&&(n<3||stale)&&words>=15&&lastWord>day-30){
      // Three rounds' worth of distinct words. Approximate five independent
      // decisions with smoothed word accuracy. Give that estimate the same
      // weight as the two prior observations used for actual rounds below.
      const p=(rightWords+1)/(words+2)
      expected+=(sum+2*p**5)/(n+2)
      filled+=n+words
      wordEstimate=true
      continue
    }
    if(n<3||stale){missing.push({task,need:Math.max(Number(stale),3-n),stale});continue}
    filled+=n
    // Symmetric Dirichlet prior on 0/1/2.
    if(double(task)){
      const p1=(values.filter(x=>x===1).length+1)/(n+3)
      const p2=(values.filter(x=>x===2).length+1)/(n+3)
      expected+=p1+2*p2
    }else expected+=task===4?(sum+1)/(n+2):(sum+5*base)/(n+5)
  }
  const primary=Math.round(expected)
  const covered=ALL_TASKS.length-missing.length
  const point={day,covered,primary,secondary:secondary2026(primary)}
  const current=missing.length?undefined:{day,primary,secondary:point.secondary,filled}
  return {current,missing,legacy,point,wordEstimate}
}

export function estimate(history:Attempt[],checks:JournalRow[],through:number){
  const {rows:all,fixed}=allSamples(history,checks,through)
  const rows=[...all,...fixed]
    .sort((a,b)=>a.a.date-b.a.date)
  const days=new Set(rows.map(r=>r.day))
  const points:ScorePoint[]=[],timeline=[]
  let start=0,end=0
  for(const day of [...days].sort((a,b)=>a-b)){
    while(end<rows.length&&rows[end].day<=day)end++
    while(start<end&&rows[start].day<=day-90)start++
    const {current,point}=snapshot(rows.slice(start,end),day)
    if(current)points.push(current)
    if(point.covered)timeline.push(point)
  }
  return {...snapshot(rows,through),points,timeline}
}

const capacity=new Map<string,number>()
for(const q of builtIn)if(q.key!=='pending')for(const tag of new Set(q.ruleTags))capacity.set(tag,(capacity.get(tag)??0)+1)
export function mastery(history:Attempt[],checks:JournalRow[],through:number){
  const groups=new Map<string,{task:Task;examples:number;days:Set<number>;last:number;delayed:number;right:number;errors:number;legacy:number;latestError:boolean}>()
  const contacts=new Map<string,number>()
  const {rows,fixed}=allSamples(history,checks,through,true)
  const first=new Map(rows.concat(fixed).map(x=>[x.a.uid,x]))
  const ordered=orderedAttempts(history.concat(fixed.map(r=>r.a))).filter(a=>localDay(a.date)<=through&&validAttempt(a))
  const events=contactsFor(ordered,checks,bank)
  for(const {date,tags,a} of events){
    const day=localDay(date)
    if(day>through)break
    const sample=a&&first.get(a.uid)
    const words=a?.stressRound&&sample?wordHistory([a]):undefined
    for(const tag of new Set(tags)){
      const previous=contacts.get(tag)
      contacts.set(tag,date)
      if(!a||!sample)continue
      const decisions=words?.filter(w=>w.tags.includes(tag))
      if(!(decisions?.length??bank.get(a.id)?.ruleTags.includes(tag)))continue
      const r=groups.get(tag)??{task:a.task,examples:0,days:new Set<number>(),last:day,delayed:0,right:0,errors:0,legacy:0,latestError:false}
      groups.set(tag,r)
      // Keep old rules visible without carrying past confirmations forever.
      if(day<=through-90){r.last=day;continue}
      if(sample.quality==='legacy')r.legacy++
      if(sample.help||sample.familiarText||a.confidence==='unsure')continue
      let successes=1,errors=0
      if(decisions){
        successes=decisions.filter(w=>w.correct).length
        errors=decisions.length-successes
      }else{
        const missed=a.mistakes.some(m=>m.tag===tag)
        if(!missed&&!a.correct&&(a.mistakes.some(m=>m.tag==='outside')||!double(a.task)))continue
        const q=bank.get(a.id)!
        if(validNotes(a.notes)&&a.task>=9&&a.task<=15&&!needsNotes(q,a.notes)&&wordResults(q,a.notes).every(w=>w.correct)&&!a.correct)continue
        if(missed||sample.unknown){errors=1;successes=0}
      }
      r.last=day
      r.latestError=errors>0
      r.errors+=errors
      if(!successes)continue
      r.right+=successes
      r.examples+=successes
      r.days.add(day)
      if(previous!==undefined&&date-previous>=7*86400000)r.delayed=day
    }
  }
  const last=new Map(wordHistory(ordered).map(a=>[a.id,a]))
  const available=new Set<string>(),errors=new Set<string>()
  for(const q of builtIn){
    if(q.key==='pending')continue
    const prior=last.get(q.id)
    if(!prior?.correct)for(const tag of q.ruleTags)(prior?errors:available).add(tag)
  }
  return [...groups].map(([tag,r])=>{
    const action=available.has(tag)?'new':errors.has(tag)?'mistakes':'review'
    const scarce=(capacity.get(tag)??0)<3
    const enough=r.examples>=2&&r.days.size>=2
    const stable=enough&&r.examples>=3&&r.days.size>=3&&r.delayed>0&&through-r.delayed<90&&r.right>=3*r.errors
    const status=stable?'Устойчиво освоено':enough&&r.right>=2*r.errors&&through-r.last<90?'Предварительно освоено':'Изучается'
    return {...r,tag,status,scarce,action,days:r.days.size,insufficient:!enough,refresh:r.latestError||through-r.last>=30}
  }).sort((a,b)=>Number(b.refresh)-Number(a.refresh)||a.task-b.task||a.tag.localeCompare(b.tag))
}
