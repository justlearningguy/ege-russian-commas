import type { Attempt, Exercise } from './model.ts'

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

// Only move one item. The next choice uses the next actual answer, including skips.
export function recommend(history: Attempt[], candidates: Exercise[], now = Date.now()) {
  const states = skills(history,now)
  const last = history.at(-1)
  const reviewTurn = (history.length + 1) % 7 === 0
  const recent = history.slice(-3)
  const changeTopic = recent.length === 3 && recent.every(a => a.task === last?.task && a.correct)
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
      if (q.key === 'pending') score -= 200
      // Prefer examples concentrated on the target, without excluding mixed sentences.
      score += (q.focus ? Object.values(q.focus).filter(t => t === tag).length / Math.max(1,Object.keys(q.focus).length) : 0)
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
