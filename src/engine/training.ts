import { TASKS, type Attempt, type Exercise, type Mode, type Progress } from './model.ts'

export function slotsFor(q: Exercise, exam = false): number[] {
  if (q.choices) return q.choices.map((_, i) => i + 1)
  if (exam && q.positions) return q.positions
  const words = q.sentence!.split(' ')
  return words.flatMap((word, i) => {
    const next = words[i + 1]
    if (!next || /[,;:.!?…–—]$/.test(word) || (/^[–—]/.test(next) && !q.positions?.includes(i + 1))) return []
    return [i + 1]
  })
}

export function matchingVariant(q: Exercise, answer: number[]) {
  if (!q.alternative) return q
  const distance = (key: number[]) => key.filter(i => !answer.includes(i)).length +
    answer.filter(i => !key.includes(i)).length
  return distance(q.alternative) < distance(q.answers) ? { ...q, answers: q.alternative } : q
}

export function compare(item: Exercise, answer: number[]) {
  const q = matchingVariant(item, answer)
  const missing = q.answers.filter((n) => !answer.includes(n))
  const extra = answer.filter((n) => !q.answers.includes(n))
  const mistakes: Attempt['mistakes'] = []
  for (const kind of ['missing', 'extra'] as const) {
    for (const n of kind === 'missing' ? missing : extra) {
      const tag = q.focus?.[n] ?? (q.positions && !q.positions.includes(n) ? 'outside' : q.ruleTags[0])
      if (!mistakes.some((m) => m.tag === tag && m.kind === kind)) mistakes.push({ tag, kind })
    }
  }
  return { missing, extra, correct: !mistakes.length, mistakes }
}

export function solution(q: Exercise) {
  return q.choices
    ? [...q.answers].sort((a, b) => a - b).join(', ')
    : q
        .sentence!.split(' ')
        .map((w, i) => w + (q.answers.includes(i + 1) ? ',' : ''))
        .join(' ')
}
export function outstanding(history: Attempt[]) {
  const ids = new Set<string>()
  for (const a of history) {
    if (!a.correct) ids.add(a.id)
    else ids.delete(a.id)
  }
  return ids
}
export function makeDeck(pool: Exercise[], mode: Mode, tag: string, progress: Progress, limit?: number) {
  const { history, saved } = progress
  const last = new Map(history.map((a) => [a.id, a.date]))
  const recent = (q: Exercise) => last.get(q.id) ?? 0
  const ordered = [...pool].sort((a, b) => recent(a) - recent(b))
  if (mode === 'mix') {
    return TASKS.map((t) => {
      const candidates = ordered.filter((q) => (q.key === 'official' || q.key === 'school') && q.taskNumber === t && (q.choices || q.positions))
      return candidates[0]
    }).filter(Boolean)
  }
  if (mode === 'import') return ordered.filter((q) => q.origin === 'import')
  if (mode === 'saved') return ordered.filter((q) => saved.includes(q.id))
  if (mode === 'mistakes') {
    const missed = outstanding(history)
    return ordered.filter((q) => missed.has(q.id))
  }
  const items = ordered.filter((q) => q.taskNumber === mode && (!tag || q.ruleTags.includes(tag)))
  if (mode === 16 && !tag)
    items.sort((a, b) => Number(!!a.choices) - Number(!!b.choices) || recent(a) - recent(b))
  return items.slice(0, limit)
}
