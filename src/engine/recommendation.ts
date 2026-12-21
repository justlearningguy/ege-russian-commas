import { dueWords } from './repetition.ts'
import { ALL_TASKS, type Attempt, type Exercise } from './model.ts'

export const accuracy = (a: Attempt[]) => (a.length ? a.filter((x) => x.correct).length / a.length : 0)
export const streak = (a: Attempt[], correct = true) =>
  a.length - 1 - a.findLastIndex((x) => x.correct !== correct)

export interface Reason {
  tag: string
  kind: 'repair' | 'new' | 'review' | 'practice'
  wins: number
  target: number
}

// Count a successful gap for the relevant rule even if another rule was missed.
// Repeating the same example cannot earn several independent successes.
function skills(history: Attempt[], now: number) {
  const samples = new Map<string, { id: string; failed: boolean; date: number; index: number }[]>()
  history.forEach((a, index) => {
    for (const tag of new Set(a.tags)) {
      const failed = a.mistakes.some(m => m.tag === tag)
      if (!failed && a.mistakes.some(m => m.tag === 'outside')) continue
      const rows = samples.get(tag) ?? []
      // Do not let many immediate retries of one card evict the original error.
      const previous = rows.at(-1)
      if (!failed && previous?.id === a.id && !previous.failed) rows.pop()
      rows.push({id:a.id, failed, date:a.date, index})
      if (rows.length > 12) rows.shift()
      samples.set(tag,rows)
    }
  })
  const states = new Map<string, {wins:number; target:number; weak:boolean; priority:number; due:number}>()
  for (const [tag, rows] of samples) {
    const last = rows.at(-1)!
    const failures = rows.filter(r => r.failed).length
    const wins = new Set(rows.slice(rows.findLastIndex(r => r.failed)+1).map(r => r.id)).size
    const target = Math.min(5, 2 + failures)
    const gap = history.length - 1 - last.index
    const days = Math.max(0, now - last.date) / 86400000
    const due = (days + gap / 8) / (wins < 3 ? 1 : wins < 5 ? 3 : wins < 8 ? 7 : 14)
    const priority = 4 * failures / rows.length + (target - wins) + Math.min(5, gap) + Math.min(3, days)
    states.set(tag,{wins,target,weak:failures > 0 && wins < target,priority,due})
  }
  return states
}

// Compare active time only within one exam number. A single long interruption
// is capped, and repeat attempts never replace the first result.
const typicalSeconds = {1:60,2:90,3:100,8:150,9:50,10:50,11:45,12:50,13:50,14:55,15:45,22:120,23:150,24:140,25:85,26:95,4:6,5:50,6:30,7:30,16:65,17:30,18:25,19:30,20:40,21:80}
function difficulty(history: Attempt[]) {
  type Sample = { failed:boolean; first:boolean; seconds:number; task:Attempt['task'] }
  const groups = new Map<string | number, Sample[]>()
  const seen = new Set<string>()
  const tried = new Map<number,number>()
  function add(key:string | number, row:Sample) {
    const group = groups.get(key) ?? []
    group.push(row)
    groups.set(key,group)
  }
  for (const a of history) {
    const row = {failed:!a.correct, first:!seen.has(a.id), seconds:a.seconds, task:a.task}
    if (row.first) tried.set(a.task, (tried.get(a.task) ?? 0) + 1)
    seen.add(a.id)
    add(a.task,row)
    for (const tag of new Set(a.tags)) {
      const failed = a.mistakes.some(m => m.tag === tag)
      if (failed || !a.mistakes.some(m => m.tag === 'outside')) add(tag,{...row,failed})
    }
  }
  const baseline = new Map<number,number>()
  for (const [key,rows] of groups) {
    if (typeof key !== 'number') continue
    const times = rows.filter(r => r.first && r.seconds > 0).slice(-50).map(r => r.seconds).sort((a,b)=>a-b)
    baseline.set(key, times.length >= 5 ? times[Math.floor(times.length/2)] : typicalSeconds[rows[0].task])
  }
  const weights = new Map<string | number,number>()
  const rate = (rows:Sample[]) => (1 + rows.filter(r => r.failed).length)/(3 + rows.length)
  for (const [key,rows] of groups) {
    const first = rows.filter(r => r.first).slice(-50)
    const times = first.filter(r => r.seconds > 0).slice(-12)
    const slow = times.reduce((total,r) => total + Math.min(1,Math.max(0,r.seconds / baseline.get(r.task)! - 1)),0)
    weights.set(key, 8*(rate(first)-1/3) + 5*(rate(rows.slice(-20))-1/3) + slow/(times.length+1))
  }
  return {weights, tried, seen}
}

// Only move one item. The next choice uses the next actual answer, including skips.
export function recommend(history: Attempt[], candidates: Exercise[], now = Date.now(), skipped: Exercise[] = [], afterAnswer = false) {
  const due = dueWords(history,now)
  const reviewWord = !history.slice(-6).some(a=>a.task===4 && now-a.date < 86400000)
  const {weights, tried, seen} = difficulty(history)
  // Keep skipped IDs across answers, but stop penalizing entire topics after a solve.
  const recentSkips = afterAnswer ? [] : skipped.slice(-12).reverse()
  const avoid = new Set(skipped.slice(-12).map(q => q.id))
  // Every third turn after the initial consolidation, explore underused numbers.
  // Never take a scheduled stress review slot for exploration.
  const explore = history.length >= 4 && history.length % 3 === 1 &&
    !(reviewWord && candidates.some(q => q.stress && due.has(q.id)))
  const recentTasks = new Set(history.slice(-6).map(a => a.task))
  // A stride coprime with 26 reaches every task instead of cycling through
  // the first few entries in the bank. Keep the order reproducible after sync.
  const pivot = recentSkips[0]?.taskNumber
  const rotation = pivot ? (ALL_TASKS.indexOf(pivot) + 11) % ALL_TASKS.length : 0
  const taskDistance = new Map<number,number>()
  const tagDistance = new Map<string,number>()
  recentSkips.forEach((q,i)=>{
    if(!taskDistance.has(q.taskNumber))taskDistance.set(q.taskNumber,i)
    for(const tag of q.ruleTags) if(!tagDistance.has(tag))tagDistance.set(tag,i)
  })
  const states = skills(history,now)
  const last = history.at(-1)
  const reviewTurn = (history.length + 1) % 7 === 0
  const recent = history.slice(-3)
  const changeTopic = recent.length === 3 && recent.every(a => a.task === last?.task) &&
    (recent.every(a => a.correct) || (recent.every(a=>!a.correct)&&new Set(recent.map(a=>a.id)).size===3))
  let best = -Infinity
  let chosen = 0
  let reason: Reason | undefined
  candidates.forEach((q,i) => {
    for (const tag of q.ruleTags) {
      const state = states.get(tag)
      const kind = !state ? 'new' : state.weak ? 'repair' : state.wins >= 2 ? 'review' : 'practice'
      // Reserve a periodic retrieval slot. Avoid an immediate echo of the previous example.
      const spaced = kind === 'review' && reviewTurn && !last?.tags.includes(tag)
      let score = spaced ? 100 : kind === 'repair' ? 70 : kind === 'new' ? 50 : kind === 'practice' ? 30 : 15
      if (kind === 'repair') score += state!.priority
      if (kind === 'review' || kind === 'practice') score += Math.min(12,state!.due)
      if (changeTopic && q.taskNumber === last?.task) score -= 38
      if (last?.task === q.taskNumber) score -= 2
      score += (weights.get(tag) ?? 0) + .65 * (weights.get(q.taskNumber) ?? 0)
      if (explore) {
        const count = tried.get(q.taskNumber) ?? 0
        // Keep difficulty as a tie-breaker within comparably familiar material.
        score = score * .15 + (kind === 'new' ? 18 : 0) +
          (count === 0 ? 40 : 24 / Math.sqrt(count)) - (recentTasks.has(q.taskNumber) ? 55 : 0)
      }
      const overdue = due.get(q.id)
      if (q.stress && overdue !== undefined) {
        score = (reviewWord ? 115 : -45) + Math.min(12,overdue)
      }
      // Rotate numbers and rules after skips, even on a scheduled review turn.
      const distance = taskDistance.get(q.taskNumber)
      if (distance !== undefined) score -= [125,90,65,45,30,15][distance] ?? 6
      const skippedAt = tagDistance.get(tag)
      if (skippedAt !== undefined) score -= 36 / (skippedAt + 1)
      if (pivot) {
        const offset = (ALL_TASKS.indexOf(q.taskNumber)-rotation+ALL_TASKS.length)%ALL_TASKS.length
        score += (1-offset/ALL_TASKS.length)*1.2
      }
      if (seen.has(q.id) && overdue === undefined) score -= 400
      if (avoid.has(q.id) && !(afterAnswer && overdue !== undefined)) score -= 300
      if (q.key === 'pending') score -= 200
      // Prefer examples concentrated on the target, without excluding mixed sentences.
      score += (q.focus && !pivot ? Object.values(q.focus).filter(t => t === tag).length / Math.max(1,Object.keys(q.focus).length) : 0)
      if (score > best) {
        best = score
        chosen = i
        reason = {tag,kind,wins:state?.wins ?? 0,target:state?.target ?? 0}
      }
    }
  })
  const deck = candidates.slice()
  if (chosen) deck.unshift(...deck.splice(chosen,1))
  return {deck,reason}
}
