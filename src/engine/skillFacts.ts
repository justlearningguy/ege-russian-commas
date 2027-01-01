import {validNotes,type Attempt,type Exercise} from './model.ts'
import {basics} from './adaptive.ts'
import {positionKey,positionTopics} from './learning.ts'
import {normalizeNote,noteRows} from './wordMemory.ts'
import type {JournalRow} from './provenance.ts'

export type Fact='success'|'error'|'digits'|'uncertain'
export function skillFacts(a:Attempt,q?:Exercise){
  const facts=new Map<string,Fact>()
  const failed=new Set(a.mistakes.map(m=>m.tag))
  if(a.task>=9&&a.task<=15){
    const fields=q&&validNotes(a.notes)?noteRows(q).flat():[]
    const positions=q&&fields.length?positionTopics(q):[]
    let entered=0,wrong=false
    for(const [i,field] of fields.entries()){
      const entry=normalizeNote(a.task,a.notes?.[i])
      if(!entry)continue
      entered++
      const missed=entry!==field.expected
      if(missed)wrong=true
      if(facts.get(positions[i])!=='error')facts.set(positions[i],missed?'error':'success')
    }
    for(const tag of a.tags){
      facts.set(tag,a.correct?'success':!wrong&&entered>0&&entered===fields.length?'digits':'uncertain')
    }
  }else{
    const unclear=(a.task===8||a.task===22)&&a.tags.length===5&&a.tags.every(tag=>failed.has(tag))
    for(const tag of a.tags){
      if(failed.has(tag))facts.set(tag,unclear?'uncertain':'error')
      else facts.set(tag,a.correct||failed.size&&!failed.has('outside')?'success':'uncertain')
    }
  }
  return facts
}

export function miniTopic(tag:string){
  if(tag.startsWith('p22-'))return 'Средства выразительности'
  if(tag.startsWith('pair-'))return 'Паронимы'
  return basics[tag]
}

export function wordTags(word:string,pos:number){
  return Array.from({length:7},(_,i)=>positionKey(9+i,word,pos))
}

export function contactsFor(history:Attempt[],checks:JournalRow[],bank:Map<string,Exercise>){
  const topics=new Map<string,Set<string>>()
  for(const a of history)for(const tag of a.tags){
    const topic=miniTopic(tag)
    if(!topic)continue
    if(!topics.has(topic))topics.set(topic,new Set())
    topics.get(topic)!.add(tag)
  }
  const byUid=new Map(history.map(a=>[a.uid,a]))
  // Merely seeing a gap interrupts the quiet period, even if the field is
  // left blank. Only explicitly filled positions contribute skill facts.
  function touched(a:Attempt){
    const q=bank.get(a.id)
    return q&&a.task>=9&&a.task<=15?[...a.tags,...positionTopics(q)]:a.tags
  }
  const events=history.map(a=>({date:a.date,tags:touched(a),a:a as Attempt|undefined}))
  for(const {date,detail} of checks){
    const d=detail as {kind:string;id:string;words:string[];attemptUid?:string;attempt?:Attempt;topic?:string;word?:string;pos?:number;card?:{id?:string;word?:string;pos?:number}}
    if(d?.kind==='skillShown'||d?.kind==='quiz'||d?.kind==='vocabulary'){
      const word=d.word??d.card?.word,pos=d.pos??d.card?.pos
      const tags=typeof word==='string'&&typeof pos==='number'?wordTags(word,pos):[...(topics.get(d.topic??'')??[])]
      if(tags.length)events.push({date,tags,a:undefined})
      continue
    }
    const attempt=byUid.get(d?.attemptUid??d?.attempt?.uid??'')
    if((d?.kind==='review'||d?.kind==='correction'||d?.kind==='recall')&&attempt&&date>=attempt.date){
      events.push({date,tags:touched(attempt),a:undefined})
      continue
    }
    const ids=d?.kind==='exposure'?[d.id]:d?.kind==='stressShown'&&Array.isArray(d.words)?d.words:
      d?.kind==='proof'?[d.card?.id]:d?.kind==='quick'&&typeof d.card?.id==='string'?[d.card.id.replace(/-\d+$/,'')]:[]
    for(const id of ids){
      const q=id&&bank.get(id)
      if(q)events.push({date,tags:[...q.ruleTags,...positionTopics(q)],a:undefined})
    }
  }
  return events.sort((x,y)=>x.date-y.date)
}
