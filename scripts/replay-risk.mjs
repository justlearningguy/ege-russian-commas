// Compare probabilities of an incomplete first response. The intervention
// flag is binary, so report its frequency and reach separately from Brier.
import {dayNumber} from '../src/engine/activity.ts'
import {orderedAttempts,samples} from '../src/engine/estimate.ts'
import {taskRisks} from '../src/engine/risk.ts'
import {builtIn} from '../src/engine/storage.ts'

const bank=new Set(builtIn.filter(q=>q.key!=='pending').map(q=>q.id))
const mean=xs=>xs.length?xs.reduce((sum,x)=>sum+x,0)/xs.length:null
const matching=t=>t===8||t===22
function summarize(rows){
  const result={n:rows.length}
  for(const model of ['local','pooled','risk']){
    const loss=x=>(x[model]-x.actual)**2
    result[model]=mean(rows.map(loss))
    result[model+'ByTask']=mean(Object.values(Object.groupBy(rows,x=>x.task)).map(xs=>mean(xs.map(loss))))
  }
  for(const key of ['weak','support']){
    const chosen=rows.filter(x=>x[key])
    result[key]=chosen.length
    result[key+'Errors']=chosen.filter(x=>x.actual).length
  }
  return result
}

export function replayRisk(history,checks=[]){
  const ordered=orderedAttempts(history).filter(a=>bank.has(a.id))
  const eligible=new Set(samples(ordered,checks,Infinity)
    .filter(r=>!r.familiarText&&r.a.task!==4).map(r=>r.a.uid))
  const rows=[],past=[],firsts=new Map(),seen=new Set()
  let i=0
  for(const a of ordered){
    if(!eligible.has(a.uid))continue
    while(ordered[i].date<a.date){
      const prev=ordered[i++]
      past.push(prev)
      if(seen.has(prev.id))continue
      seen.add(prev.id)
      const xs=firsts.get(prev.task)??[]
      xs.push(Number(!prev.correct))
      firsts.set(prev.task,xs)
    }
    const task=a.task
    const {risk,support}=taskRisks(past,a.date,undefined,checks.filter(c=>c.date<a.date)).get(task)
    const recent=firsts.get(task)?.slice(-10)??[]
    const family=past.filter(x=>eligible.has(x.uid)&&matching(x.task)===matching(task))
    const pooled=mean(family.map(x=>Number(!x.correct)))??.5
    const local=mean(recent)??.5
    rows.push({task,day:dayNumber(new Date(a.date)),actual:Number(!a.correct),risk,local,pooled,
      established:recent.length===10,weak:recent.length===10&&local>.2,support})
  }
  const established=rows.filter(x=>x.established)
  const lastDay=rows.at(-1)?.day
  return {all:summarize(rows),start:summarize(rows.filter(x=>!x.established)),established:summarize(established),
    latest:summarize(established.filter(x=>x.day>lastDay-3))}
}
