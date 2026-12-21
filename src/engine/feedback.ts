import type { Exercise } from './model.ts'
import { compare, matchingVariant } from './training.ts'
import { breakdown } from './explanations.ts'
import { byTag } from '../rules/index.ts'

export interface Note {
  tag: string
  title: string
  rule: string
  example?: string
  places: string[]
}

// A free-form editor can receive commas in gaps not tested in the numbered exercise.
export function feedbackNotes(item: Exercise, selected: number[]) {
  const q = matchingVariant(item, selected)
  const { missing, extra } = compare(q, selected)
  const words = q.sentence?.split(' ') ?? []
  const rows = breakdown(q)
  const notes = new Map<string, Note>()
  for (const n of [...missing, ...extra]) {
    const needed = missing.includes(n)
    const pos = q.positions?.indexOf(n) ?? -1
    const outside = !!q.positions && pos < 0 && !q.focus?.[n]
    const tag = outside ? '' : q.focus?.[n] ?? q.ruleTags[0]
    const rule = byTag.get(tag)
    const place = q.choices
      ? (needed ? 'Пропущено предложение ' : 'Лишнее предложение ') + n
      : (needed ? 'Нужна запятая' : 'Без запятой') +
        (pos >= 0 ? ' · позиция ' + (pos + 1) : '') +
        ' · «' + words[n - 1] + (needed ? ', ' : ' ') + words[n] + '»'
    const note = notes.get(tag) ?? {
      tag,
      places: [] as string[],
      title: rule?.title ?? 'Запятая вне позиций задания',
      rule: rule?.summary ?? 'Здесь в исходном тексте нет запятой. Проверьте, есть ли граница частей предложения, перечисления или оборота. Одной паузы для запятой недостаточно.',
      example: rule?.good,
    }
    const detail = rows[q.choices ? n - 1 : pos]
    if (detail && note.places.length && (q.steps || q.commaSlots) && detail.reason !== note.rule) {
      note.places.push(place + ' · ' + detail.reason)
      notes.set(tag, note)
      continue
    }
    if (detail && !note.places.length && (q.steps || q.commaSlots)) {
      note.rule = detail.reason
      if (q.choices) note.example = detail.quote
    }
    if (!needed && words[n - 1]?.toLowerCase() === 'не' && !note.places.length) {
      note.rule = 'Частицу «не» не отделяют запятой от слова, к которому она относится. ' + (rule?.summary ?? '')
    }
    if (q.taskNumber === 21) {
      note.rule = q.explanation
      note.example = undefined
      if (detail && !needed) note.places.push(place + ' · ' + detail.reason)
    } else if (q.alternative && tag === 'address') {
      note.rule = q.explanation
      note.example = undefined
    }
    if (q.taskNumber === 21 && detail && !needed) { notes.set(tag, note); continue }
    if (q.taskNumber === 16 && q.choices && !needed) {
      const count = q.multiple?.includes(n) ? 'Здесь нужно несколько запятых.' : q.multiple ? 'Здесь запятые не нужны.' : ''
      note.places.push(count ? place + ' · ' + count : place)
    } else note.places.push(place)
    notes.set(tag, note)
  }
  return [...notes.values()]
}

// Keep the rest of the current session in order, without giving away the next answer.
export function followUp(deck: Exercise[], index: number, tag: string) {
  const current = deck[index]
  const next = deck.findIndex((q, i) =>
    i > index && q.id !== current.id && q.taskNumber === current.taskNumber &&
    q.ruleTags.includes(tag) && (current.taskNumber !== 21 || current.explanation === q.explanation))
  if (!tag || next < 0) return
  const reordered = deck.slice()
  reordered.splice(index + 1, 0, ...reordered.splice(next, 1))
  return reordered
}
