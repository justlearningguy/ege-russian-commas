import type {Attempt} from './model.ts'
import {dayNumber} from './activity.ts'

const intervals = [1,3,7,14,30,60]
// Pace belongs to one learner and one item. Keep the old level range for sync.
// Missing pace on older devices means a neutral starting estimate.
export type Interval = {level:number;due:number;pace?:number}
export function validPace(value:unknown):number {
  return typeof value==='number' && Number.isInteger(value) && value>=-4 && value<=3 ? value : 0
}
export function lapse(previous:Interval|undefined,day:number):Interval {
  if(previous?.level===-1&&previous.due===day)return previous
  const pace=Math.max(-4,Math.min(0,validPace(previous?.pace))-2)
  return {level:-1,due:day,pace}
}
export function nextInterval(previous:Interval|undefined, day:number, assisted=false):Interval {
  if (previous && day < previous.due) return previous
  const prior=previous?.level??-1
  const level=assisted ? Math.max(0,prior) : Math.min(prior+1,intervals.length-1)
  // Only delayed retrieval gives positive evidence. A successful late return
  // provides a little extra evidence, even after missing several weeks.
  const late=previous && prior>=0 && day-previous.due>=intervals[prior]
  const delta=assisted ? -1 : Number(prior>=1)+Number(!!late)
  const pace=Math.min(3,Math.max(-4,validPace(previous?.pace)+delta))
  const scale=1+pace*.12
  const days=level===0?1:Math.min(assisted ? 7 : 90,Math.max(1,Math.round(intervals[level]*scale)))
  return {level,due:day+days,...(pace?{pace}:{})}
}
// An early manual retry cannot promote a word to the next interval.
export function dueWords(history:Attempt[], now=Date.now()) {
  const schedule = new Map<string,{level:number;due:number}>()
  for (const a of history) {
    if (a.task !== 4) continue
    const day = dayNumber(new Date(a.date))
    const prev=schedule.get(a.id)
    schedule.set(a.id,a.correct?nextInterval(prev,day,!!a.hintUsed||a.confidence==='unsure'):lapse(prev,day))
  }
  const today = dayNumber(new Date(now))
  return new Map([...schedule].filter(([,entry])=>entry.level>=0&&entry.due<=today).map(([id,entry])=>[id,today-entry.due]))
}

// An old mistake is eligible again after five intervening checks or a day.
// Preserve the last attempt UID to distinguish a retry from its original slide.
export function pendingRetries(history:Attempt[],now:number) {
  const pending=new Map<string,{index:number;attempt:Attempt}>()
  let lastRetry=-1,retryDate=0
  // All five word decisions in one response occupy one queue position.
  let index=-1,previous=''
  for(const attempt of history){
    const uid=attempt.task===4?attempt.uid?.replace(/#[0-4]$/,''):attempt.uid
    if(!previous||previous!==uid)index++
    previous=uid
    if(pending.has(attempt.id)){lastRetry=index;retryDate=attempt.date}
    pending.delete(attempt.id)
    if(!attempt.correct)pending.set(attempt.id,{index,attempt})
  }
  const count=index+1
  for(const [id,{index,attempt}] of pending)
    if(count-index-1<5 && now-attempt.date<86400000)pending.delete(id)
  const ready=lastRetry<0 || count-lastRetry-1>=5 || now-retryDate>=86400000
  return {pending,ready}
}
