import {validStressAnswer,roundId,roundExercise} from './stressRound.ts'
import {dayNumber} from './activity.ts'
import {ALL_TASKS,type Attempt,type Exercise,type Task} from './model.ts'
import {sharedTexts} from './paper.ts'
import {exposureIndex,keyVersion,type JournalRow} from './provenance.ts'
import {typicalSeconds} from './recommendation.ts'
import {builtIn,canonicalId} from './storage.ts'

const bank=new Map(builtIn.map(q=>[q.id,q]))
const localDay=(ms:number)=>dayNumber(new Date(ms))
type Check={kind:string;attempt?:Attempt;assisted?:boolean;pending?:boolean;keyVersion?:string;choice?:{keyVersion?:string}}
export type TaskRisk={
  risk:number;count:number;effective:number;prior:number;support:boolean;seconds:number;timed:number
}

// Keep the time of the first contact. A later exposure cannot invalidate an
// earlier independent answer. Never substitute a retry for an excluded first.
function observations(history:Attempt[],now:number,exposures:ReadonlyMap<string,number>,
  checks:readonly JournalRow[],items:ReadonlyMap<string,Exercise>){
  const records=checks.filter(r=>r.date<=now)
  const logs=new Map<string,Check>()
  for(const {detail} of records){
    const d=detail as Check
    if(d?.kind==='exam'&&d.attempt?.uid&&!logs.has(d.attempt.uid))logs.set(d.attempt.uid,d)
  }
  const texts=new Map<string,number>(),shown=new Map<string,number>()
  for(const [raw,date] of [...exposureIndex(records),...exposures]){
    const id=canonicalId(raw),text=sharedTexts.get(id)
    shown.set(id,Math.min(shown.get(id)??Infinity,date))
    if(text)texts.set(text,Math.min(texts.get(text)??Infinity,date))
  }
  const cards=new Set<string>(),uids=new Set<string>()
  const grouped=new Map<Task,Attempt[]>()
  const today=localDay(now)
  for(const a of history.filter(a=>a.date<=now).sort((a,b)=>a.date-b.date||(a.uid<b.uid?-1:a.uid>b.uid?1:0))){
    if(uids.has(a.uid))continue
    uids.add(a.uid)
    const id=canonicalId(a.id)
    if(cards.has(id))continue
    cards.add(id)
    const round=a.stressRound
    const q=round&&validStressAnswer(a)&&id===roundId(round)
      ?roundExercise(bank.get(round.words[0])!,round):items.get(id)??bank.get(id)
    if(!q||q.taskNumber!==a.task)continue
    const text=sharedTexts.get(id)
    if(text&&(texts.get(text)??Infinity)<=a.date)continue
    if(text)texts.set(text,a.date)
    if(q.key==='pending'||localDay(a.date)<=today-90||a.hintUsed||(shown.get(id)??Infinity)<=a.date)continue
    const d=logs.get(a.uid)
    if(d?.attempt&&typeof d.attempt.id==='string'&&canonicalId(d.attempt.id)===id&&(d.assisted||d.pending||
      d.keyVersion&&d.keyVersion!==keyVersion(q)||d.choice?.keyVersion&&d.choice.keyVersion!==keyVersion(q)))continue
    const xs=grouped.get(a.task)??[]
    xs.push(a)
    grouped.set(a.task,xs)
  }
  const rounds=grouped.get(4)?.filter(a=>a.stressRound)
  if(rounds?.length)grouped.set(4,rounds)
  return grouped
}

// Weighted beta-binomial update. Pool only other numbers of comparable
// format, so the same answer cannot also contribute to its own prior.
const family=(t:Task)=>t===4?'word':t===8||t===22?'match':'single'
export function taskRisks(history:Attempt[],now:number,exposures:ReadonlyMap<string,number>=new Map(),
  checks:readonly JournalRow[]=[],items:ReadonlyMap<string,Exercise>=bank){
  const groups=observations(history,now,exposures,checks,items)
  const today=localDay(now)
  const estimates=ALL_TASKS.map(task=>{
    const xs=groups.get(task)??[]
    let effective=0,misses=0,errors=0
    for(const [i,a] of xs.entries()){
      const weight=2**(-(today-localDay(a.date))/45-(xs.length-1-i)/20)
      effective+=weight
      if(!a.correct){misses+=weight;errors++}
    }
    const times=xs.filter(a=>!a.paced&&a.seconds>0&&Number.isFinite(a.seconds))
      .slice(-10).map(a=>a.seconds).sort((a,b)=>a-b)
    const middle=(times.length-1)/2
    const seconds=times.length>=5?(times[Math.floor(middle)]+times[Math.ceil(middle)])/2:typicalSeconds[task]
    return {task,effective,misses,errors,count:xs.length,timed:times.length,seconds}
  })
  const out=new Map<Task,TaskRisk>()
  for(const {task,effective,misses,errors,count,timed,seconds} of estimates){
    let others=0,failed=0
    for(const x of estimates)if(task!==x.task&&family(task)===family(x.task)){
      others+=x.effective
      failed+=x.misses
    }
    const prior=(1+failed)/(2+others)
    const strength=Math.min(5,2+others)
    const risk=(prior*strength+misses)/(strength+effective)
    const sd=Math.sqrt(risk*(1-risk)/(strength+effective+1))
    // Ranking is continuous. A hard intervention needs stronger evidence.
    const support=count>=10&&effective>=5&&errors>=3&&risk-sd>.25
    out.set(task,{risk,count,effective,prior,support,seconds,timed})
  }
  return out
}
