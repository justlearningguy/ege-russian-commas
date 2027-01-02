import { ALL_TASKS, type Attempt, type Task } from './model.ts'

export function variantTime(history: Attempt[], stressSeconds: number[] = []): {covered:number;seconds?:number} {
  const times = new Map<Task, {total:number;count:number}>()
  for (const {task,seconds} of firstAttempts(history,Infinity).reverse()) {
    if (!ALL_TASKS.includes(task) || !Number.isFinite(seconds) || seconds<0) continue
    const row = times.get(task) ?? {total:0,count:0}
    if (row.count===10) continue
    row.total+=seconds
    row.count++
    times.set(task,row)
  }
  const rounds=firstAttempts(history,Infinity).filter(a=>a.stressRound).map(a=>a.seconds)
  const sets=(rounds.length?rounds:stressSeconds).filter(t=>Number.isFinite(t)&&t>=0).slice(-10)
  if(sets.length)times.set(4,{total:sets.reduce((sum,t)=>sum+t,0),count:sets.length})
  const covered=times.size
  if (covered<ALL_TASKS.length) return {covered}
  let total=0
  for (const [task,row] of times) total+=(row.total/row.count)*(task===4&&!sets.length?5:1)
  return {covered,seconds:Math.round(total)}
}

// Convert local calendar dates to day numbers. Advancing a day works across DST.
export const dayNumber = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000
// Keep today's attempts available to learning while reporting only closed local days.
export function completedHistory(history: Attempt[], today: number) {
  const start = dayDate(today)
  start.setHours(0,0,0,0)
  const cutoff = start.getTime()
  return history.filter(a => a.date < cutoff)
}

export function dayDate(day: number) {
  const d = new Date(day * 86400000)
  return new Date(d.getUTCFullYear(),d.getUTCMonth(),d.getUTCDate(),12)
}
export type Correction={id:string;day:number}

export function archivedCorrections(rows:readonly {date:number;detail:unknown}[],known:readonly (Correction & {stamp:number})[]=[]):Correction[]{
  // Older journals lack the local day. Match the marker written just after the check.
  const byCard=new Map<string,typeof known[number][]>()
  for(const marker of known){
    if(!byCard.has(marker.id))byCard.set(marker.id,[])
    byCard.get(marker.id)!.push(marker)
  }
  const result:Correction[]=[]
  for(const {date,detail} of rows){
    const d=detail as {day?:number;kind?:string;pending?:boolean;correct?:boolean;attempt?:Attempt}
    if(d?.kind==='correction'&&d.pending===false&&d.correct===true&&d.attempt?.correct===true&&
      typeof d.attempt.id==='string'&&Number.isFinite(new Date(date).getTime())){
      const id=d.attempt.id
      const localDay=dayNumber(new Date(date))
      const day=typeof d.day==='number'&&Number.isInteger(d.day)&&Math.abs(d.day-localDay)<=2
        ? d.day : byCard.get(id)?.find(m=>Math.abs(m.stamp-date)<2000)?.day??localDay
      result.push({id,day})
    }
  }
  return result
}

// A later mistake changes coverage, but never removes a day of successful practice.
export function activity(history: Attempt[], today = dayNumber(new Date()), pool?: readonly {id:string}[], correctionDays: readonly number[] = [], corrections: readonly Correction[] = []) {
  const allowed = pool && new Set(pool.map(q=>q.id))
  const attempts=new Map<number,number>(),firstRight=new Map<number,number>()
  const seen=new Set<string>()
  const successfulDays = new Set<number>()
  const solved = new Map<number,Set<string>>()
  const practicedDays = new Set<number>()
  function solve(day:number,id:string){
    if(!solved.has(day))solved.set(day,new Set())
    solved.get(day)!.add(id)
    successfulDays.add(day)
    practicedDays.add(day)
  }
  for (const a of [...history].sort((a,b)=>a.date-b.date)) {
    if (allowed && !allowed.has(a.id)&&!a.stressRound?.words.some(id=>allowed.has(id))) continue
    const day = dayNumber(new Date(a.date))
    if (day > today) continue
    attempts.set(day,(attempts.get(day)??0)+1)
    if(a.correct&&!seen.has(a.id))firstRight.set(day,(firstRight.get(day)??0)+1)
    seen.add(a.id)
    practicedDays.add(day)
    if(a.correct)solve(day,a.id)
  }
  for(const {day,id} of corrections){
    if(day<=today&&(!allowed||allowed.has(id)||history.some(a=>a.id===id&&a.stressRound?.words.some(word=>allowed.has(word)))))solve(day,id)
  }
  const count = (day:number) => solved.get(day)?.size ?? 0
  const practiced = (day:number) => practicedDays.has(day)
  // Corrections never add extra exam attempts.
  for (const day of correctionDays) if (day <= today) successfulDays.add(day)
  const days = [...successfulDays].sort((a,b)=>a-b)
  let run = 0, best = 0
  days.forEach((day,i) => {
    run = day === days[i-1]+1 ? run+1 : 1
    best = Math.max(run,best)
  })
  const current = (days.at(-1) ?? -Infinity) >= today-1 ? run : 0
  return {solvedToday:count(today),attempts:(d:number)=>attempts.get(d)??0,firstRight:(d:number)=>firstRight.get(d)??0,count,practiced,today,current,best,earnedToday:successfulDays.has(today),first:Math.min(today,...practicedDays)}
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
  for (const a of [...history].sort((a,b)=>a.date-b.date)) if (!first.has(a.id)) first.set(a.id,a)
  return Array.from(first.values()).slice(-limit)
}
