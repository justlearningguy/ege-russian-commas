import type {Attempt} from './model.ts'
import {dayNumber} from './activity.ts'

const intervals = [1,3,7,14,30,60]
export type Interval = {level:number;due:number}
export function nextInterval(previous:Interval|undefined, day:number):Interval {
  if (previous && day < previous.due) return previous
  const level = Math.min((previous?.level ?? -1)+1,intervals.length-1)
  return {level,due:day+intervals[level]}
}
// An early manual retry cannot promote a word to the next interval.
export function dueWords(history:Attempt[], now=Date.now()) {
  const schedule = new Map<string,{level:number;due:number}>()
  for (const a of history) {
    if (a.task !== 4) continue
    if (!a.correct) {
      schedule.delete(a.id)
      continue
    }
    const day = dayNumber(new Date(a.date))
    schedule.set(a.id,nextInterval(schedule.get(a.id),day))
  }
  const today = dayNumber(new Date(now))
  return new Map([...schedule].filter(([,entry])=>entry.due<=today).map(([id,entry])=>[id,today-entry.due]))
}

// An old mistake is eligible again after five intervening checks or a day.
// Preserve the last attempt UID to distinguish a retry from its original slide.
export function pendingRetries(history:Attempt[],now:number) {
  const pending=new Map<string,{index:number;attempt:Attempt}>()
  let lastRetry=-1
  history.forEach((attempt,index)=>{
    if(pending.has(attempt.id))lastRetry=index
    pending.delete(attempt.id)
    if(!attempt.correct)pending.set(attempt.id,{index,attempt})
  })
  for(const [id,{index,attempt}] of pending)
    if(history.length-index-1<5 && now-attempt.date<86400000)pending.delete(id)
  const ready=lastRetry<0 || history.length-lastRetry-1>=5 || now-history[lastRetry].date>=86400000
  return {pending,ready}
}
