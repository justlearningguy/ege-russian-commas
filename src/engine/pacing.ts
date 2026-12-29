import {firstAttempts} from './activity.ts'
import type {Attempt,Exercise,Task} from './model.ts'

const attemptsFor=(history:Attempt[],task:Task)=>firstAttempts(history.filter(a=>a.task===task),Infinity)

function factor(first:Attempt[]){
  const recent=first.slice(-10)
  if(recent.length<10)return 0
  const right=recent.filter(a=>a.correct).length
  return right>=8 ? 0 : right===7 ? .8 : right===6 ? 1 : right===5 ? 1.2 : 1.5
}

export function weakNumber(history:Attempt[],task:Task){
  return factor(attemptsFor(history,task))>0
}

type Options={retry?:boolean;minEnabled?:boolean;recheckEnabled?:boolean}
export function pacing(history:Attempt[],q:Exercise|undefined,{retry,minEnabled=true,recheckEnabled=true}:Options={}){
  const off={minimum:0,recheck:false}
  if(!q || retry || q.key==='pending' || (!minEnabled&&!recheckEnabled))return off
  const first=attemptsFor(history,q.taskNumber)
  const scale=factor(first)
  if(!scale || first.some(a=>a.id===q.id))return off
  // Only unconstrained attempts measure the learner's usual pace. Reusing
  // a forced wait as a baseline would increase the minimum after each miss.
  const times=first.filter(a=>!a.paced&&Number.isFinite(a.seconds)&&a.seconds>=0)
    .slice(-10).map(a=>a.seconds).sort((a,b)=>a-b)
  const middle=(times.length-1)/2
  const median=times.length ? (times[Math.floor(middle)]+times[Math.ceil(middle)])/2 : 10
  const seconds=Math.round(median*scale)
  const bounded=q.taskNumber===4 ? Math.min(3,Math.max(1,seconds)) : Math.min(90,Math.max(3,seconds))
  return {minimum:minEnabled?bounded:0,recheck:recheckEnabled}
}

export function remaining(minimum:number,activeMs:number){
  return Math.max(0,Math.ceil(minimum-activeMs/1000))
}

// All paths, including the keyboard and the reader, use the same gate.
// Only an explicit confirmation from the open dialog can complete a review.
export function checkAction(plan:ReturnType<typeof pacing>,activeMs:number,unknown:boolean,reviewing:boolean,confirm:boolean){
  if(remaining(plan.minimum,activeMs)>0 || reviewing!==confirm)return 'block'
  return plan.recheck&&!unknown&&!confirm ? 'review' : 'submit'
}

export function reviewAnswer(q:Exercise,selected:number[],draft=''){
  if(q.paper||q.grammar||q.lexical||q.paronym)return draft.trim()
  if(q.choices)return [...selected].sort((a,b)=>a-b).join(', ')||'Нет отметок'
  if(q.stress)return [...q.sentence!].map((c,i)=>selected.includes(i)?c.toUpperCase():c).join('')
  return q.sentence!.split(' ').map((word,i)=>word+(selected.includes(i+1)?',':'')).join(' ')
}
