import {dayNumber,firstAttempts} from './activity.ts'
import {estimate,orderedAttempts,samples,stressRows} from './estimate.ts'
import {builtIn} from './storage.ts'
import {contactsFor,skillFacts} from './skillFacts.ts'
import {quietPlan} from './quiet.ts'
import {rawLoad} from './learning.ts'
import type {Attempt} from './model.ts'
import type {JournalRow} from './provenance.ts'

const bank=new Map(builtIn.map(q=>[q.id,q]))
const day=86400000
type Row=ReturnType<typeof samples>[number]

// Evaluate only the first real check of each new example. A display,
// a retry or a correction can interrupt a delay but cannot pass a test.
function delayedChecks(history:Attempt[],checks:JournalRow[],rows:Row[],asOf:number){
  const delayed={selected:0,total:0,correct:0,interrupted:0,outOfWindow:0,help:0,unknown:0,unverified:0}
  const observations=new Map(rows.map(r=>[r.a.uid,r]))
  const byUid=new Map(history.map(a=>[a.uid,a]))
  const events=contactsFor(history,checks,bank)
  const targets=new Map<string,string>(),balanced=new Set<string>(),logged=new Set<string>()
  let from=Infinity,verified=0
  const successes=new Set<string>()
  for(const {date,detail} of checks){
    const d=detail as {kind:string;attempt?:Attempt;correct?:boolean;pending?:boolean;unknown?:boolean;assisted?:boolean
      choice?:{kind:string;target:string;algorithm?:string}}
    if(d?.kind!=='exam'||!d.attempt)continue
    const a=byUid.get(d.attempt.uid)
    if(!a||d.attempt.id!==a.id||d.attempt.task!==a.task||d.correct!==a.correct||d.pending)continue
    if(typeof d.unknown==='boolean'&&typeof d.assisted==='boolean')logged.add(a.uid)
    if(d.choice?.algorithm==='balanced-v4'){
      from=Math.min(from,a.date)
      balanced.add(a.uid)
    }
    if(d.choice?.kind==='delayed'&&d.choice.target)targets.set(a.uid,d.choice.target)
  }
  // Earlier versions measured from the first success only. V4 restarts a
  // cycle on a new independent success and closes it after a clean check.
  const prior=balanced.size?quietPlan(history,checks,bank,asOf).prior:undefined
  const contact=new Map<string,number>(),training=new Map<string,number>(),open=new Set<string>()
  for(const {date,tags,a} of events){
    const facts=a&&skillFacts(a,bank.get(a.id))
    const target=a&&targets.get(a.uid)
    const row=a&&observations.get(a.uid)
    if(target){
      delayed.selected++
      const current=balanced.has(a.uid),cycle=prior?.get(a.uid)
      const end=current?cycle?.date:training.get(target)
      const trained=cycle&&observations.get(cycle.uid)
      if(!row||row.familiarText||row.quality!=='recorded'||!tags.includes(target)||end===undefined||
        current&&(!trained||trained.quality!=='recorded'||trained.help||trained.familiarText||trained.unknown||
          a.confidence==='unsure'))delayed.unverified++
      else if(row.help)delayed.help++
      else if(date-end<7*day||date-end>14*day)delayed.outOfWindow++
      else if(current?cycle?.interrupted:contact.get(target)!==end)delayed.interrupted++
      else{
        delayed.total++
        delayed.unknown+=Number(row.unknown)
        const full=row.score===(a.task===8||a.task===22?2:1)
        const success=full&&(!current||facts?.get(target)==='success')
        delayed.correct+=Number(success)
        if(current&&end>=from){
          verified++
          if(success)successes.add(target)
        }
      }
    }
    for(const tag of tags){
      contact.set(tag,date)
      if(!a)continue
      if(facts?.get(tag)==='error'){
        training.delete(tag)
        open.add(tag)
      }else if(open.has(tag)&&row&&row.quality==='recorded'&&!row.familiarText&&!row.help&&facts?.get(tag)==='success'&&a.confidence!=='unsure'){
        open.delete(tag)
        training.set(tag,date)
      }
    }
  }
  // From the first v4 selection onward, include all graded practice, not
  // just successful or automatic answers. Exam checks duplicate Attempt time.
  const attempts=history.filter(a=>a.date>=from&&(a.stressRound||bank.has(a.id))&&bank.get(a.id)?.key!=='pending')
  const duration=(n:unknown)=>typeof n==='number'&&Number.isFinite(n)&&n>0?n:0
  let activeSeconds=attempts.reduce((sum,a)=>sum+duration(a.seconds),0)
  const extra=new Set(['correction','quiz','vocabulary','recall','proof','quick','stressSet'])
  const seen=new Set<string>()
  for(const {uid,detail,date} of checks){
    const d=detail as {kind:string;seconds?:number}
    if(date<from||!extra.has(d?.kind)||uid&&seen.has(uid))continue
    if(uid)seen.add(uid)
    activeSeconds+=duration(d.seconds)
  }
  const coverage=attempts.length?attempts.filter(a=>logged.has(a.uid)).length/attempts.length:0
  return {...delayed,distinct:successes.size,verified,activeSeconds,coverage,
    perHour:activeSeconds>0&&verified>0&&coverage>=.8?3600*successes.size/activeSeconds:null}
}

// Pair early and late observations without replacement. Reading load is
// an imperfect proxy, so do not pool unrelated formats or task numbers.
export function matchedPractice(rows:Row[]){
  const groups=new Map<string,Row[]>()
  for(const r of rows){
    if(r.familiarText||r.help||r.a.task===4)continue
    const q=bank.get(r.a.id)!
    const key=[r.a.task,r.format,q.source,Math.floor(rawLoad(q)*10),q.paper?.opts?.length].join('|')
    const list=groups.get(key)??[]
    list.push(r)
    groups.set(key,list)
  }
  const result:Record<number,{pairs:number;early:number;late:number;differentDays:number}>={}
  for(const list of groups.values()){
    for(let i=0;i<Math.floor(list.length/2);i++){
      const a=list[i],b=list[list.length-1-i]
      const count=result[a.a.task]??={pairs:0,early:0,late:0,differentDays:0}
      count.pairs++
      count.early+=Number(a.a.correct)
      count.late+=Number(b.a.correct)
      count.differentDays+=Number(a.day!==b.day)
    }
  }
  return result
}
export function evidence(history:Attempt[],checks:JournalRow[],asOf:number){
  const through=dayNumber(new Date(asOf))
  const ordered=orderedAttempts(history).filter(a=>a.date<=asOf)
  const records=checks.filter(r=>r.date<=asOf)
  const rows=samples(ordered,records,through,true)
  const first=firstAttempts(ordered,Infinity)
  const dates=[...new Set(ordered.map(a=>dayNumber(new Date(a.date))))]
  const forecast=estimate(ordered,records,through)
  return {schema:3,first:first.length,usable:rows.length,days:dates.length,
    span:dates.length?dates.at(-1)!-dates[0]+1:0,breaks:dates.slice(1).map((d,i)=>d-dates[i]-1).filter(Boolean),
    help:rows.filter(r=>r.help).length,legacy:rows.filter(r=>r.quality==='legacy').length,
    familiarText:rows.filter(r=>r.familiarText).length,stressSets:stressRows(records,through,ordered).length,
    matched:matchedPractice(rows),delayed:delayedChecks(ordered,records,rows,asOf),
    forecast:{formula:'v3',scale:2026,missing:forecast.missing,current:forecast.current??null}}
}
