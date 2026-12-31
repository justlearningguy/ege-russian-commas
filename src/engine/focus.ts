import { firstAttempts } from './activity.ts'
import type { Attempt, Task } from './model.ts'

const minute = 60_000
interface Drop {
  uid:string
  onset:number
  detected:number
  minutes:number
}

// Compare two adjacent groups of four. The same task in both groups cancels
// out. For unmatched task numbers, subtract the expected effect of the mix.
// Insufficient history? Assume the change of task could explain the error.
function declined(window:Attempt[], prior:Map<Task,boolean[]>) {
  const balance = new Map<Task,number>()
  let before=0, after=0
  window.forEach(({correct,task},i)=>{
    if(i<4) before+=Number(correct)
    else after+=Number(correct)
    balance.set(task,(balance.get(task)??0)+(i<4?1:-1))
  })
  if(before<3 || after>1) return false
  let expected=0
  for(const [task,difference] of balance) {
    const known=prior.get(task)??[]
    expected+=known.length>=5 ? difference*known.filter(Boolean).length/known.length : Math.max(0,difference)
  }
  return before-after-expected>=1.6
}

export function focusDrops(history:Attempt[]) {
  const {drops}=focusSessions(firstAttempts(history,Infinity))
  return drops.map(({afterTasks,...drop})=>drop)
}

// Receives chronological first attempts so pace and sessions share the same sample.
export function focusSessions(first:Attempt[]) {
  const drops:(Drop & {afterTasks:number})[]=[]
  const prior=new Map<Task,boolean[]>()
  let start=0, found=false, eligible=0
  for(let i=0;i<first.length;i++) {
    const attempt=first[i]
    if(i && attempt.date-first[i-1].date>=15*minute) {
      start=i
      found=false
    }
    if(i-start===7) eligible++
    if(i>=8) {
      const older=first[i-8]
      const values=prior.get(older.task)??[]
      values.push(older.correct)
      prior.set(older.task,values.slice(-10))
    }
    if(found || i-start<7 || attempt.correct || !declined(first.slice(i-7,i+1),prior)) continue
    const onsetIndex=i-3+first.slice(i-3,i+1).findIndex(a=>!a.correct)
    const onset=first[onsetIndex].date
    drops.push({
      uid:attempt.uid, onset, detected:attempt.date,
      minutes:1+Math.floor((onset-first[start].date)/minute),
      afterTasks:onsetIndex-start,
    })
    found=true
  }
  return {eligible,drops}
}

export function currentDrop(drops:Drop[], history:Attempt[], now:number) {
  const drop=drops.at(-1)
  if(drop && drop.uid===history.at(-1)?.uid && now>=drop.detected && now-drop.detected<2*minute) return drop
}
