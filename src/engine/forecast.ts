import { ALL_TASKS, type Attempt, type Task } from './model.ts'
import { dayNumber } from './activity.ts'

// 2026, test only (essay = 0). https://t-j.ru/perevod-ballov-ege-russkii/
const scale = [0,3,5,8,10,12,15,17,20,22,24,27,29,32,34,36,37,39,40,42,43,45,46,48,49,51,52,54,55]
export const minimumCards = 5
const size = 10
export const sampleSize = ALL_TASKS.length * size
export type ScorePoint = { day:number; primary:number; secondary:number; filled:number }

const maximum = (task:Task) => task===8 || task===22 ? 2 : 1
function pointsFor(a:Attempt) {
  if (maximum(a.task)===1) return Number(a.correct)
  if (a.correct) return 2
  // comparePaper records one mistake per mismatched position.
  return a.mistakes.length===1 || a.mistakes.length===2 ? 1 : 0
}
function contribution(task:Task,scores:number[]) {
  if (scores.length < minimumCards) return 0
  const max = maximum(task)
  const earned = scores.reduce((sum,x)=>sum+x,0)
  return earned * 100 >= 80 * max * scores.length ? max : 0
}

export function forecast(history:Attempt[]) {
  const windows = new Map<Task,number[]>()
  const seen = new Set<string>()
  const points:ScorePoint[] = []
  let primary = 0, filled = 0
  for (const a of [...history].sort((a,b)=>a.date-b.date)) {
    if (seen.has(a.id)) continue
    seen.add(a.id)
    const window = windows.get(a.task) ?? []
    primary -= contribution(a.task,window)
    if (window.length===size) window.shift()
    else filled++
    window.push(pointsFor(a))
    windows.set(a.task,window)
    primary += contribution(a.task,window)
    const day = dayNumber(new Date(a.date))
    if (points.at(-1)?.day===day) points.pop()
    points.push({day,primary,secondary:scale[primary],filled})
  }
  return points
}

// Simulate the same sliding window as the chart, including the oldest score dropping out.
export function outlook(history:Attempt[]){
  const seen=new Set<string>()
  const windows=new Map<Task,number[]>()
  for(const a of [...history].sort((a,b)=>a.date-b.date)){
    if(seen.has(a.id))continue
    seen.add(a.id)
    addFirstAnswer(windows,a)
  }
  return windowOutlook(windows)
}

export function addFirstAnswer(windows:Map<Task,number[]>,a:Attempt){
  const w=windows.get(a.task)??[]
  w.push(pointsFor(a))
  if(w.length>size)w.shift()
  windows.set(a.task,w)
}

export function windowOutlook(windows:Map<Task,number[]>){
  const incomplete=ALL_TASKS.filter(t=>(windows.get(t)?.length??0)<size)
  const gains=ALL_TASKS.flatMap(task=>{
    const w=windows.get(task)?.slice()
    if(!w||contribution(task,w))return []
    const gain=maximum(task)
    for(let steps=1;steps<=size;steps++){
      w.push(gain)
      if(w.length>size)w.shift()
      if(contribution(task,w))return [{task,steps,gain}]
    }
    return []
  }).sort((a,b)=>a.steps-b.steps||b.gain-a.gain)
  return {incomplete,gains}
}
