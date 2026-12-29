import type {Attempt,Exercise} from './model.ts'
import {paperById} from './paper.ts'

// Only unordered digit sets. E.g. a two-digit sentence number in №26 is one answer.
function digits(q:Exercise){
  if(q.key!=='pending'&&[2,3,9,10,11,12,13,14,15,23,24].includes(q.taskNumber))
    return q.paper?.keys[0]
}
export function diversity(history:Attempt[]){
  const samples=new Map<number,string[]>()
  const seen=new Set<string>()
  for(const a of history){
    if(seen.has(a.id))continue
    seen.add(a.id)
    const item=paperById.get(a.id)
    const key=item&&digits(item)
    if(!key)continue
    const recent=samples.get(a.task)??[]
    recent.push(key)
    if(recent.length>5)recent.shift()
    samples.set(a.task,recent)
  }
  return (q:Exercise)=>{
    const recent=samples.get(q.taskNumber)
    if(!recent||recent.length<3)return 0
    const key=digits(q)
    if(!key||seen.has(q.id))return 0
    // Counterexamples to a habitual number of digits or the same selected rows.
    const repeated=recent.filter(k=>k.length===recent.at(-1)!.length).length
    const varySize=repeated>=Math.max(3,recent.length-1)&&key.length!==recent.at(-1)!.length
    const varyRows=recent.filter(k=>k===recent.at(-1)).length>=2&&key!==recent.at(-1)
    return (varySize?2:0)+(varyRows ? 0.6 : 0)
  }
}

// In a fixed set only promote a nearby unseen example, occasionally leaving the
// order alone. Never change the set, revisit schedule, keys or order of rows.
export function variedTail(history:Attempt[],deck:Exercise[]){
  const seed=history.at(-1)?.uid
  if(!seed||seed.charCodeAt(0)%3===0)return deck
  const bonus=diversity(history)
  const scores=deck.slice(0,8).map(bonus)
  const best=scores.indexOf(Math.max(...scores))
  if(best<=0)return deck
  return [deck[best],...deck.slice(0,best),...deck.slice(best+1)]
}
