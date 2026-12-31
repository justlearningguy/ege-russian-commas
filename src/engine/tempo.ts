import { firstAttempts } from './activity.ts'
import { focusSessions } from './focus.ts'
import type { Attempt, Task } from './model.ts'

const counts=()=>({fast:{total:0,errors:0},usual:{total:0,errors:0}})

function median(times:number[]) {
  const sorted=[...times].sort((a,b)=>a-b)
  const middle=(sorted.length-1)/2
  return (sorted[Math.floor(middle)]+sorted[Math.ceil(middle)])/2
}

export function tempo(history:Attempt[],unknownUids:ReadonlySet<string>) {
  const first=firstAttempts(history,Infinity)
  const byTask:Partial<Record<Task,ReturnType<typeof counts>>>={}
  const pace={...counts(),byTask}
  const recent=new Map<Task,number[]>()
  for(const {task,seconds,correct,uid,paced,hintUsed} of first) {
    if(paced || hintUsed || unknownUids.has(uid) || !Number.isFinite(seconds) || seconds<0) continue
    const times=recent.get(task)??[]
    if(times.length>=5) {
      const bucket=seconds<median(times)?'fast':'usual'
      const row=byTask[task]??=counts()
      for(const counter of [row[bucket],pace[bucket]]) {
        counter.total++
        if(!correct) counter.errors++
      }
    }
    times.push(seconds)
    if(times.length>10) times.shift()
    recent.set(task,times)
  }
  return {pace,sessions:focusSessions(first)}
}
