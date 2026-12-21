import { ALL_TASKS, type Attempt, type Task } from './model.ts'
import { dayNumber } from './activity.ts'

// 2026, test only (essay = 0). https://t-j.ru/perevod-ballov-ege-russkii/
const scale = [0,3,5,8,10,12,15,17,20,22,24,27,29,32,34,36,37,39,40,42,43,45,46,48,49,51,52,54,55]
const size = 10
export const sampleSize = ALL_TASKS.length * size
export type ScorePoint = { day:number; primary:number; secondary:number; filled:number }

export function forecast(history:Attempt[]) {
  const windows = new Map<Task,boolean[]>()
  const seen = new Set<string>()
  const points:ScorePoint[] = []
  // Integer tenths avoid rounding a half down after repeated window updates.
  let units = 0, filled = 0
  for (const a of [...history].sort((a,b)=>a.date-b.date)) {
    if (seen.has(a.id)) continue
    seen.add(a.id)
    const window = windows.get(a.task) ?? []
    const weight = a.task===8 || a.task===22 ? 2 : 1
    if (window.length===size) units -= Number(window.shift()) * weight
    else filled++
    window.push(a.correct)
    windows.set(a.task,window)
    units += Number(a.correct)*weight
    const day = dayNumber(new Date(a.date))
    if (points.at(-1)?.day===day) points.pop()
    points.push({day,primary:units/size,secondary:scale[Math.round(units/size)],filled})
  }
  return points
}
