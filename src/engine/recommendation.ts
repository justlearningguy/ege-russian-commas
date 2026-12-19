import { rules } from '../rules/index.ts'
import type { Attempt, Exercise, Task } from './model.ts'

export const weight: Record<Task, number> = { 16: 1, 17: 1, 18: 1, 19: 1, 20: 1, 21: 1 }
export const accuracy = (a: Attempt[]) => (a.length ? a.filter((x) => x.correct).length / a.length : 0)
export const streak = (a: Attempt[], correct = true) =>
  a.length - 1 - a.findLastIndex((x) => x.correct !== correct)

export function recommend(history: Attempt[], pool: Exercise[], now = Date.now()) {
  return rules
    .map((rule) => {
      const items = pool.filter((q) => q.ruleTags.includes(rule.id))
      const samples = history.filter((a) => a.tags.includes(rule.id)).slice(-20)
      // A mistake on one part of a multi-rule exercise should not penalise the other parts.
      const results = samples.map((a) => ({ ...a, correct: !a.mistakes.some((m) => m.tag === rule.id) }))
      const count = results.length
      const date = results.at(-1)?.date
      const days = date === undefined ? null : Math.max(0, Math.floor((now - date) / 86400000))
      const rate = accuracy(results)
      const ready = count >= 10 && rate >= 0.85
      const deficit = count ? 1 - rate : 0.5
      const recency = days === null ? 0.5 : Math.min(1, days / 14)
      const score =
        65 * deficit + 25 * recency + (10 * weight[rule.task]) / Math.max(...Object.values(weight))
      return {
        rule,
        count,
        days,
        rate,
        score,
        ready,
        misses: streak(results, false),
        size: Math.min(5, items.length),
      }
    })
    .filter((r) => r.size)
    .sort((a, b) => Number(a.ready) - Number(b.ready) || b.score - a.score || b.size - a.size)
}
