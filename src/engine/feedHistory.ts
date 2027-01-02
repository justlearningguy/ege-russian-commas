import {roundExercise,validRound} from './stressRound.ts'
import type {Session} from '../components/Trainer'
import type {Attempt,Exercise} from './model.ts'
import {frameKey} from './feed.ts'

export type PastAnswer={attempt:Attempt;item:Exercise}

// A gap belongs just before the next local slide. Never insert history into
// the ranked deck: its indices also drive drafts, mini exercises and retries.
export function historyGaps(s:Session,pool:Exercise[],history:Attempt[]){
  const gaps=new Map<number,PastAnswer[]>()
  if(s.mode!=='auto'||s.trial||s.review||!history.length)return gaps
  const slots=new Map<string,number>()
  let next:number|undefined=s.index
  for(let i=0;i<s.deck.length;i++){
    const frame=i===s.index?s:s.frames[frameKey(s.deck[i])]
    if(!frame&&i>s.index)break
    const uid=frame?.result?.uid??frame?.second?.uid
    if(uid)slots.set(uid,i)
    // After a checked card the next new recommendation must always be first.
    // An unfinished correction, like a draft, stays after the latest answers.
    next=frame?.result?undefined:i
  }
  const items=new Map(pool.map(q=>[q.id,q]))
  const attempts=[...new Map(history.map(a=>[a.uid,a])).values()].sort((a,b)=>a.date-b.date)
  // The synced history is in attempt order. Walk backwards to find the
  // nearest saved slide, including when the user is reviewing older cards.
  for(let i=attempts.length-1;i>=0;i--){
    const attempt=attempts[i]
    const slot=slots.get(attempt.uid)
    if(slot!==undefined){next=slot;continue}
    if(next===undefined)continue
    const round=attempt.stressRound
    const anchor=round&&validRound(round)&&items.get(round.words[0])
    const item=anchor&&round?roundExercise(anchor,round):items.get(attempt.id)
    if(!item||item.key==='pending')continue
    const gap=gaps.get(next)??[]
    gap.push({item,attempt})
    gaps.set(next,gap)
  }
  for(const gap of gaps.values())gap.reverse()
  return gaps
}
