import type {Attempt,Exercise} from './model.ts'
import {compare,slotsFor} from './training.ts'
import {rawLoad as load,observations,topics} from './learning.ts'

export type Second={uid:string;draft?:string;selected:number[];done?:boolean}
export function unchanged(second:Second|undefined,selected:number[],draft=''){
  return !!second&&(second.draft??'').trim()===draft.trim()&&
    selected.length===second.selected.length&&selected.every(n=>second.selected.includes(n))
}
export function oneError(q:Exercise,selected:number[],draft=''){
  const diff=compare(q,selected,draft)
  if(diff.correct||q.key==='pending')return false
  if(q.round)return diff.missing.length+diff.extra.length===1
  if(q.stress||q.grammar||q.paronym||q.lexical||q.paper&&!q.paper.left&&!q.paper.opts&&q.taskNumber!==15)return true
  return diff.missing.length+diff.extra.length===1
}
export function correction(first:Attempt,q:Exercise,selected:number[],draft=''):Attempt{
  const {correct,mistakes}=compare(q,selected,draft)
  return {...first,...(q.round?{stressRound:{...q.round,answer:selected,unknown:false}}:{}),correct,mistakes,facets:undefined,...observations(q,draft)}
}

export const proofLabel='Найди ошибку'
export interface Proof {proof:true;topic:string;id:string;initial:number[];selected:number[];checked:boolean}
export function proofCard(pool:Exercise[],history:Attempt[],previous:string[]=[],random=Math.random):Proof|undefined{
  const candidates=pool.filter(q=>q.taskNumber>=16&&q.taskNumber<=20&&q.sentence&&!q.choices&&!q.alternative&&q.key!=='pending'&&q.origin!=='import'&&q.answers.length)
  const fresh=candidates.filter(q=>!previous.includes(q.id))
  const available=fresh.length?fresh:candidates
  const misses=new Map(history.map(a=>[a.id,!a.correct]))
  const weak=available.filter(q=>misses.get(q.id))
  const practiced=available.filter(q=>misses.has(q.id))
  const pick=<T>(items:T[])=>items[Math.floor(random()*items.length)]
  // Prefer familiar material to avoid revealing a future exam answer.
  const review=practiced.length>=4?practiced:available
  const q=pick(weak.length&&random()<.5?weak:review)
  if(!q)return
  const editable=new Set(slotsFor(q))
  const extra=(q.positions??[]).filter(x=>!q.answers.includes(x)&&editable.has(x))
  const removed=pick(q.answers)
  const initial=extra.length&&random()<.5?[...q.answers,pick(extra)]:q.answers.filter(x=>x!==removed)
  return {proof:true,topic:proofLabel,id:q.id,initial,selected:initial.slice(),checked:false}
}

const measures=new WeakMap<Exercise,number>()
function complexity(q:Exercise){
  const saved=measures.get(q)
  if(saved!==undefined)return saved
  const concepts=new Set(topics(q).flat().filter(t=>!t.includes('«')))
  const value=load(q)+.035*concepts.size+.015*(q.positions?.length??0)
  measures.set(q,value)
  return value
}

// Load is only compared inside one task number, so length cannot suppress entire subjects.
export function difficultyFit(history:Attempt[],pool:Exercise[]){
  const bounds=new Map<number,[number,number]>()
  for(const q of pool){
    const n=q.taskNumber,v=complexity(q)
    const [lo,hi]=bounds.get(n)??[v,v]
    bounds.set(n,[Math.min(lo,v),Math.max(hi,v)])
  }
  const seen=new Set<string>(),samples=new Map<number,number[]>()
  for(const a of history){
    if(seen.has(a.id))continue
    seen.add(a.id)
    const rows=samples.get(a.task)??[]
    rows.push(!a.correct?0:(a.hintUsed||a.confidence==='unsure') ? .5 : 1)
    if(rows.length>10)rows.shift()
    samples.set(a.task,rows)
  }
  return (q:Exercise)=>{
    const [lo,hi]=bounds.get(q.taskNumber)??[0,0]
    if(hi-lo<.025||q.taskNumber===4)return 0
    const rows=samples.get(q.taskNumber)??[]
    const goal=(1+rows.reduce((s,x)=>s+x,0))/(4+rows.length)
    return -5*Math.abs((complexity(q)-lo)/(hi-lo)-goal)
  }
}
