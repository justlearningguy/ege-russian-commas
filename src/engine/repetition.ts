import type {Attempt} from './model.ts'
import {wordHistory} from './stressRound.ts'
import {dueWords as due,pendingRetries as pending} from './wordIntervals.ts'
export {validPace,lapse,nextInterval,type Interval} from './wordIntervals.ts'

export function dueWords(history:Attempt[],now=Date.now()){
  return due(wordHistory(history),now)
}

export function pendingRetries(history:Attempt[],now:number){
  return pending(wordHistory(history),now)
}
