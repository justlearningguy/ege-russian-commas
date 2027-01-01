import type {Attempt,Exercise} from './model.ts'
import {sharedTexts} from './paper.ts'
import {exposureIndex,keyVersion,type JournalRow} from './provenance.ts'
import {contactsFor,skillFacts} from './skillFacts.ts'
import {canonicalId} from './storage.ts'

const day=86400000
type Training={uid:string;date:number;interrupted:boolean}
type Log={kind:string;attempt?:Attempt;pending?:boolean;assisted?:boolean;unknown?:boolean
  keyVersion?:string;choice?:{kind?:string;keyVersion?:string;target?:string;trainingAt?:number}}

// Replay only known contacts. This allows an old answer to drive scheduling
// without treating absence of a help record as proof of unaided performance.
export function quietPlan(history:Attempt[],checks:readonly JournalRow[],bank:Map<string,Exercise>,
  now:number,exposures?:ReadonlyMap<string,number>){
  const records=checks.filter(c=>c.date<=now)
  const exposed=exposureIndex(records)
  for(const [id,date] of exposures??[]){
    if(date>now||exposed.get(id)===date)continue
    records.push({date,detail:{kind:'exposure',id}})
    exposed.set(id,Math.min(date,exposed.get(id)??Infinity))
  }
  const logs=new Map<string,Log>()
  const shown=new Map<string,number>(),texts=new Map<string,number>()
  for(const [id,date] of exposed){
    const canonical=canonicalId(id),text=sharedTexts.get(canonical)
    if(text)texts.set(text,Math.min(date,texts.get(text)??Infinity))
    shown.set(canonical,Math.min(date,shown.get(canonical)??Infinity))
  }
  for(const {detail} of records){
    const d=detail as Log
    if(d?.kind==='exam'&&d.attempt?.uid&&!logs.has(d.attempt.uid))logs.set(d.attempt.uid,d)
  }
  const seen=new Set<string>(),uids=new Set<string>()
  const open=new Set<string>(),training=new Map<string,Training>()
  // For export, keep the state *before* a scheduled check consumes its cycle.
  const prior=new Map<string,Training>()
  for(const {date,tags,a} of contactsFor(history,records,bank)){
    if(date>now)break
    if(!a){
      for(const tag of tags){
        const start=training.get(tag)
        if(start)training.set(tag,{...start,interrupted:true})
      }
      continue
    }
    if(a.task===4||uids.has(a.uid))continue
    uids.add(a.uid)
    const id=canonicalId(a.id),q=bank.get(id),text=sharedTexts.get(id)
    const log=logs.get(a.uid)
    const valid=q?.key!=='pending'&&!log?.pending&&(!q||q.taskNumber===a.task)&&
      (!log?.keyVersion||q&&keyVersion(q)===log.keyVersion)&&
      (!log?.choice?.keyVersion||q&&keyVersion(q)===log.choice.keyVersion)
    const fresh=valid&&!seen.has(id)&&(shown.get(id)??Infinity)>date&&
      (!text||(texts.get(text)??Infinity)>date)&&!a.hintUsed&&!log?.assisted&&a.confidence!=='unsure'
    seen.add(id)
    if(text)texts.set(text,date)
    const facts=skillFacts(a,q)
    for(const tag of new Set(tags)){
      const start=training.get(tag),fact=valid?facts.get(tag):undefined
      if(start&&log?.choice?.kind==='delayed'&&log.choice.target===tag&&fact&&
        (log.choice.trainingAt===undefined||log.choice.trainingAt===start.date))prior.set(a.uid,start)
      if(fact==='error'){
        open.add(tag)
        training.delete(tag)
      }else if(open.has(tag)&&fresh&&fact==='success'&&!log?.unknown){
        if(start&&!start.interrupted&&date-start.date>=7*day&&date-start.date<=14*day){
          // An independent check in a manual session also resolves this need.
          open.delete(tag)
          training.delete(tag)
        }else training.set(tag,{uid:a.uid,date,interrupted:false})
      }else if(start)training.set(tag,{...start,interrupted:true})
    }
  }
  const held=new Set<string>(),due=new Map<string,number>(),waiting=new Set<string>()
  for(const [tag,{date,interrupted}] of training){
    if(interrupted||now-date>14*day){waiting.add(tag);continue}
    held.add(tag)
    if(now-date>=7*day)due.set(tag,date)
  }
  return {protected:held,due,waiting,prior}
}
