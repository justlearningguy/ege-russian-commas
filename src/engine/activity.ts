import type { Attempt } from './model.ts'

// Convert local calendar dates to day numbers. Advancing a day works across DST.
export const dayNumber = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000
export function dayDate(day: number) {
  const d = new Date(day * 86400000)
  return new Date(d.getUTCFullYear(),d.getUTCMonth(),d.getUTCDate(),12)
}
export function activity(history: Attempt[], today = dayNumber(new Date())) {
  const ids = new Map<number, Set<string>>()
  for (const a of history) {
    const day = dayNumber(new Date(a.date))
    if (day > today) continue
    const items = ids.get(day) ?? new Set<string>()
    items.add(a.id)
    ids.set(day, items)
  }
  const count = (day:number) => ids.get(day)?.size ?? 0
  const days = [...ids.keys()].sort((a,b)=>a-b)
  let run = 0, best = 0
  days.forEach((day,i) => {
    run = day === days[i-1]+1 ? run+1 : 1
    best = Math.max(run,best)
  })
  const current = (days.at(-1) ?? -Infinity) >= today-1 ? run : 0
  return {count,today,current,best,first:days[0] ?? today}
}
export type Activity = ReturnType<typeof activity>
export function calendar(anchor:number, month:boolean) {
  const date = dayDate(anchor)
  const year = date.getFullYear(), m = date.getMonth()
  const start = month ? dayNumber(new Date(year,m,1)) : anchor - (date.getDay()+6)%7
  const end = month ? dayNumber(new Date(year,m+1,1))-1 : start+6
  return {start,end,offset:(dayDate(start).getDay()+6)%7}
}

// Keep the original outcome even when a later retry falls inside the displayed period.
export function firstAttempts(history: Attempt[], limit: number) {
  const first = new Map<string,Attempt>()
  for (const a of history) if (!first.has(a.id)) first.set(a.id,a)
  return Array.from(first.values()).slice(-limit)
}
