import {roundId} from './stressRound.ts'
import {taskRisks} from './risk.ts'
import {canonicalId} from './storage.ts'
import type {JournalRow} from './provenance.ts'
import type {Attempt,Exercise,Task} from './model.ts'

export function weakNumber(history:Attempt[],task:Task,now=Date.now(),
  exposures?:ReadonlyMap<string,number>,checks?:readonly JournalRow[]){
  return taskRisks(history,now,exposures,checks).get(task)!.support
}

type Options={
  retry?:boolean;minEnabled?:boolean;now?:number
  exposures?:ReadonlyMap<string,number>;checks?:readonly JournalRow[]
}
export function pacing(history:Attempt[],q:Exercise|undefined,
  {retry,minEnabled=true,now=Date.now(),exposures,checks}:Options={}){
  const off={minimum:0}
  if(!q||retry||q.key==='pending'||!minEnabled)return off
  const id=q.round?roundId(q.round):q.id
  if(history.some(a=>a.date<=now&&canonicalId(a.id)===id))return off
  const eligible=q.round?history.filter(a=>a.task!==4||a.stressRound):history
  const state=taskRisks(eligible,now,exposures,checks).get(q.taskNumber)!
  if(!state.support)return off
  // Do not impose the bank's typical reading time on a learner without
  // enough unpaced measurements. Keep the short initial fallback instead.
  const seconds=Math.round((state.timed>=5?state.seconds:10)*(.5+state.risk))
  const bounded=q.taskNumber===4&&!q.round ? Math.min(3,Math.max(1,seconds)) : Math.min(90,Math.max(3,seconds))
  return {minimum:bounded}
}

export function remaining(minimum:number,activeMs:number){
  return Math.max(0,Math.ceil(minimum-activeMs/1000))
}

// All paths, including the keyboard and the reader, use the same gate.
export function checkAction(plan:ReturnType<typeof pacing>,activeMs:number){
  return remaining(plan.minimum,activeMs)>0 ? 'block' : 'submit'
}
