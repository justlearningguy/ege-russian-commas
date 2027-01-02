import { comparePaper, displayKey } from './paper.ts'
import { dueWords, pendingRetries } from './repetition.ts'
import { acceptsGrammar, grammarSolution } from './grammar.ts'
import { acceptsLexical, lexicalSolution } from './lexicon.ts'
import { checkParonym } from './paronyms.ts'
import {wordHistory} from './stressRound.ts'
import { vowelPositions } from './stress.ts'
import { ALL_TASKS, type Attempt, type Exercise, type Mode, type Progress } from './model.ts'

export function slotsFor(q: Exercise, exam = false): number[] {
  if (q.paper || q.lexical) return []
  if (q.round) return [1,2,3,4,5]
  if (q.stress) return vowelPositions(q.sentence!)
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

export function compare(item: Exercise, answer: number[], draft = '') {
  if (item.paper) return comparePaper(item,draft)
  if (item.paronym || item.lexical || item.grammar) {
    const correct = item.grammar ? acceptsGrammar(item.grammar.keys,draft)
      : item.lexical ? acceptsLexical(item.lexical.keys,draft) : checkParonym(item,draft)
    return {correct, missing:correct ? [] : item.answers, extra:[],
      mistakes:correct ? [] : [{tag:item.ruleTags[0],kind:'missing' as const}]}
  }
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
  if (q.stress && !q.round && mistakes.length > 1) mistakes.splice(1)
  return { missing, extra, correct: !mistakes.length, mistakes }
}

export function solution(q: Exercise) {
  if (q.paper) return displayKey(q)
  if (q.grammar) return grammarSolution(q.grammar.keys)
  if (q.lexical) return lexicalSolution(q.lexical.keys)
  if (q.paronym) return q.paronym.keys.join(' или ')
  if (q.round) return q.answers.join('')
  if (q.stress) return q.stress.marked
  return q.choices
    ? [...q.answers].sort((a, b) => a - b).join(', ')
    : q
        .sentence!.split(' ')
        .map((w, i) => w + (q.answers.includes(i + 1) ? ',' : ''))
        .join(' ')
}
export function outstanding(history: Attempt[]) {
  const ids = new Set<string>()
  for (const a of wordHistory(history)) {
    if (!a.correct) ids.add(a.id)
    else ids.delete(a.id)
  }
  return ids
}
export function coverage(pool: Exercise[], history: Attempt[]) {
  const last = new Map(wordHistory(history).map(a => [a.id, a.correct]))
  return ALL_TASKS.filter(task => task >= 16 || pool.some(q => q.taskNumber === task)).map(task => {
    const items = pool.filter(q => q.taskNumber === task)
    const solved = items.filter(q => last.get(q.id)).length
    const fresh = items.filter(q => !last.has(q.id)).length
    return { task, solved, fresh, total: items.length, errors: items.length - solved - fresh }
  })
}

export function makeDeck(pool: Exercise[], mode: Mode, tag: string, progress: Progress, limit?: number, review = false, now=Date.now()) {
  if (mode === 'vocab' || mode === 'mini' || mode === 'pronouns') return []
  const last = new Map(wordHistory(progress.history).map(a => [a.id, a]))
  const recent = (q: Exercise) => last.get(q.id)?.date ?? 0
  const ordered = [...pool].sort((a, b) => recent(a) - recent(b))
  if (mode === 'saved') {
    const saved = new Set(progress.saved)
    return ordered.filter(q => saved.has(q.id))
  }
  if (mode === 'mistakes') return ordered.filter(q => last.get(q.id)?.correct === false && (!tag||q.ruleTags.includes(tag)))
  const available = ordered.filter(q => review ? last.get(q.id)?.correct : !last.has(q.id))
  if (mode === 'auto') {
    if (review) return available
    const due = dueWords(progress.history,now)
    const {pending}=pendingRetries(progress.history,now)
    return [...available,...ordered.filter(q => pending.has(q.id) || (q.stress && due.has(q.id)))]
  }
  if (mode === 'import') return available.filter(q => q.origin === 'import')
  if(mode===4&&!review){
    const words=ordered.filter(q=>q.stress&&(!tag||q.ruleTags.includes(tag)))
    const due=dueWords(progress.history,now)
    const priority=(q:Exercise)=>last.get(q.id)?.correct===false?0:due.has(q.id)?1:!last.has(q.id)?2:3
    return words.sort((a,b)=>priority(a)-priority(b)).slice(0,limit)
  }
  const items = available.filter(q => q.taskNumber === mode && (!tag || q.ruleTags.includes(tag)))
  if (mode === 16 && !tag)
    items.sort((a, b) => Number(!!a.choices) - Number(!!b.choices) || recent(a) - recent(b))
  return items.slice(0, limit)
}
