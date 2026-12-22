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
