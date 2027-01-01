import { dayNumber } from './activity.ts'
import type { Attempt } from './model.ts'

const counts = () => ({total: 0, correct: 0, sameRule: 0, unknown: 0})
const summary = () => ({
  errors: 0, ...counts(),
  byInterval: {'0-2': counts(), '3-6': counts(), '7-13': counts(), '14-29': counts(), '30+': counts()},
})
type Summary = ReturnType<typeof summary>

function recordRepeat(row: Summary, days: number, correct: boolean, sameRule: boolean, unknown: boolean) {
  const interval = days < 3 ? '0-2' : days < 7 ? '3-6' : days < 14 ? '7-13' : days < 30 ? '14-29' : '30+'
  for (const count of [row, row.byInterval[interval]]) {
    count.total++
    if (correct) count.correct++
    if (sameRule) count.sameRule++
    if (unknown) count.unknown++
  }
}

export function recurrence(history: Attempt[], unknownUids: ReadonlySet<string> = new Set(),
  ineligible: ReadonlySet<string> = new Set()) {
  const repeats = summary()
  const byRule = new Map<string, Summary>()
  const lastError = new Map<string, {day: number, rules: Set<string>}>()
  const seen = new Set<string>()
  const pending = new Set<string>()
  const transfer = {total: 0, correct: 0}
  const transferByRule = new Map<string, typeof transfer>()

  for (const a of [...history].sort((a, b) => a.date - b.date)) {
    const day = dayNumber(new Date(a.date))
    const unknown = unknownUids.has(a.uid)
    const rules = new Set(unknown ? [] : a.mistakes.map(m => m.tag))
    const outside = rules.delete('outside')

    // One new example tests each pending rule once, even after several misses.
    if (!seen.has(a.id) && !ineligible.has(a.uid) && !unknown && !a.hintUsed && a.confidence !== 'unsure') {
      for (const tag of a.tags) {
        const failed = rules.has(tag)
        // As in learning(), an unassigned comma prevents inferring rule success.
        if (outside && !failed) continue
        if (!pending.delete(tag)) continue
        const row = transferByRule.get(tag) ?? {total: 0, correct: 0}
        for (const count of [transfer, row]) {
          count.total++
          if (!failed) count.correct++
        }
        transferByRule.set(tag, row)
      }
    }
    seen.add(a.id)

    const previous = lastError.get(a.id)
    if (previous) {
      const days = day - previous.day
      let sameRule = false
      for (const tag of previous.rules) {
        if (rules.has(tag)) sameRule = true
        recordRepeat(byRule.get(tag)!, days, a.correct, rules.has(tag), unknown)
      }
      recordRepeat(repeats, days, a.correct, sameRule, unknown)
    }
    if (a.correct) {
      lastError.delete(a.id)
    } else {
      lastError.set(a.id, {day, rules})
      repeats.errors++
      for (const tag of rules) {
        pending.add(tag)
        const row = byRule.get(tag) ?? summary()
        row.errors++
        byRule.set(tag, row)
      }
    }
  }
  return {
    repeats: {...repeats, byRule: Object.fromEntries(byRule)},
    transfer: {...transfer, byRule: Object.fromEntries(transferByRule)},
  }
}
