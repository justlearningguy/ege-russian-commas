import {builtIn} from './storage.ts'
import {quietPlan} from './quiet.ts'
import {taskRisks} from './risk.ts'
import type {Attempt,Exercise,Task} from './model.ts'
import type {JournalRow} from './provenance.ts'
import {positionTopics} from './learning.ts'
import {sharedTexts} from './paper.ts'

const base=new Map(builtIn.map(q=>[q.id,q]))
export function protection(pool:Exercise[],history:Attempt[],now:number,checks:readonly JournalRow[],exposures?:ReadonlyMap<string,number>){
  const bank=new Map(base)
  for(const q of pool)bank.set(q.id,q)
  return quietPlan(history,checks,bank,now,exposures)
}
export type Quiet=ReturnType<typeof protection>
export type Balance={quiet:Quiet;risks:ReturnType<typeof taskRisks>}

export function exerciseTags(q:Exercise){
  return q.taskNumber>=9&&q.taskNumber<=15?[...q.ruleTags,...positionTopics(q)]:q.ruleTags
}

// Reserve the whole passage even when the source question itself is a retry.
// Only a clean question may release a due target, never an adjacent one.
export function protectedCards(items:Exercise[],tags:Set<string>){
  const ids=new Set<string>(),texts=new Set<string>()
  if(!tags.size)return ids
  for(const q of items){
    if(!exerciseTags(q).some(tag=>tags.has(tag)))continue
    ids.add(q.id)
    const text=sharedTexts.get(q.id)
    if(text)texts.add(text)
  }
  if(texts.size)for(const q of items)if(texts.has(sharedTexts.get(q.id)??''))ids.add(q.id)
  return ids
}

// Deterministic weighted sampling: avoid repeating one top task forever
// when priorities are close. Never seed with a device or user identifier.
function sample(text:string){
  let h=2166136261
  for(let i=0;i<text.length;i++)h=Math.imul(h^text.charCodeAt(i),16777619)
  h=Math.imul(h^(h>>>16),0x7feb352d)
  h=Math.imul(h^(h>>>15),0x846ca68b)
  return (((h^(h>>>16))>>>0)+.5)/4294967296
}

export function practiceGroup(items:Exercise[],history:Attempt[],risks:Balance['risks']){
  const seed=history.length+'|'+history.at(-1)?.uid
  const recent=history.slice(-5)
  const eligible=new Map<Task,Exercise[]>()
  for(const q of items){
    const r=risks.get(q.taskNumber)
    if(q.taskNumber===4||!r||r.count<3||r.risk<=r.prior&&r.risk<.25)continue
    const xs=eligible.get(q.taskNumber)??[]
    xs.push(q)
    eligible.set(q.taskNumber,xs)
  }
  let best=Infinity,group:Exercise[]=[]
  for(const [task,xs] of eligible){
    const r=risks.get(task)!
    // Potential for repair, tempered by likely independent success.
    // Bounded cost elasticity protects long tasks from cheap-item bias.
    const opportunity=r.risk*(1-.5*r.risk)
    const cost=Math.max(.65,Math.min(1.6,(r.seconds/60)**.35))
    const confidence=r.effective/(r.effective+5)
    const repeats=recent.filter(a=>a.task===task).length
    const weight=opportunity*confidence/(cost*(1+repeats))
    const priority=-Math.log(sample(seed+'|'+task))/weight
    if(priority<best){best=priority;group=xs}
  }
  // Choose among different shortlists, keeping the familiar ranker's
  // difficulty and answer-key diversity within each shortlist.
  return group.map(q=>({q,key:sample(seed+'|'+q.id)})).sort((a,b)=>a.key-b.key)
    .slice(0,Math.min(12,Math.ceil(Math.sqrt(group.length)))).map(x=>x.q)
}
