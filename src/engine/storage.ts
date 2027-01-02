import {cached,mirror} from '../sync/archive.ts'
import { paperPool, paperById } from './paper.ts'
import Papa from 'papaparse'
import { grammarPool } from './grammar.ts'
import { lexicalPool } from './lexicon.ts'
import { paronymPool } from './paronyms.ts'
import {validStressAnswer,roundId} from './stressRound.ts'
import { stressPool } from './stress.ts'
import { TASKS, ALL_TASKS, validNotes, type Progress, type Exercise, type Attempt } from './model.ts'
import { byTag } from '../rules/index.ts'
import { slotsFor } from './training.ts'
import seed from '../data/fipi-seed.json' with { type: 'json' }

import merged from '../data/merged-ids.json' with { type: 'json' }
export const canonicalId = (id: string) => Object.hasOwn(merged, id) ? merged[id as keyof typeof merged] : id
export function migrateProgress(p: Progress): Progress {
  return {
    saved: [...new Set(p.saved.map(canonicalId))],
    history: p.history.map(a => ({...a, id: canonicalId(a.id)})),
  }
}

import school from '../data/shkolkovo.json' with { type: 'json' }

export const base = [...seed, ...school] as Exercise[]
export const builtIn = [...base, ...stressPool, ...paronymPool, ...lexicalPool, ...grammarPool, ...paperPool]
const fingerprint = (q: Exercise) => [
  q.taskNumber, q.sign, (q.sentence || q.choices?.join(' ') || '').toLowerCase().replaceAll('ё', 'е').replace(/[^а-я0-9]/g, '')
].join('|')
export function uniqueImports(extra: Exercise[]) {
  const texts = new Set(builtIn.map(fingerprint))
  const ids = new Set(builtIn.map(q => q.id))
  return extra.filter(q => {
    const text = fingerprint(q)
    if (texts.has(text) || ids.has(q.id)) return false
    texts.add(text)
    ids.add(q.id)
    return true
  })
}
export const keys = { extraExpanded: 'zap.stats.extra.expanded', errorsExpanded: 'zap.errors.expanded', statsExpanded: 'zap.stats.expanded', autoSkips: 'zap.auto.skips', progress: 'zap.progress.v1', pool: 'zap.import.v1', theme: 'zap.theme' }
export function read<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(cached(key) || 'null') ?? fallback
  } catch {
    return fallback
  }
}
export function write(key: string, value: unknown) {
  let raw:string
  try { raw=JSON.stringify(value) } catch { return false }
  let ok=true
  try { localStorage.setItem(key,raw) } catch { ok=false }
  mirror(key,raw,ok)
  return ok
}
export function download(data: unknown, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
  a.download = name + '.json'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
const str = (v: unknown, limit = 5000): v is string =>
  typeof v === 'string' && !!v.trim() && v.length <= limit
const strings = (arr: unknown): arr is string[] => Array.isArray(arr) && arr.every((x) => str(x, 100))
const validTags = (q: Exercise) =>
  strings(q.ruleTags) &&
  q.ruleTags.length > 0 &&
  q.ruleTags.every((t) => byTag.get(t)?.task === q.taskNumber)
const validList = (v: unknown, allowed: number[]): v is number[] =>
  Array.isArray(v) && new Set(v).size === v.length && v.every((i) => allowed.includes(i))
export function validExercise(q: Exercise) {
  if (q?.paper) return JSON.stringify(paperById.get(q.id)) === JSON.stringify(q)
  if (q?.taskNumber === 7) return grammarPool.some(x => x.id === q.id && q.key === 'reshu' &&
    x.grammar?.word === q.grammar?.word && x.grammar?.keys.join('|') === q.grammar?.keys?.join('|') &&
    x.answers[0] === q.answers?.[0] && q.answers?.length === 1 && q.ruleTags?.length === 1 &&
    x.ruleTags[0] === q.ruleTags[0] && JSON.stringify(x.choices) === JSON.stringify(q.choices))
  if (q?.taskNumber === 6) return lexicalPool.some(x => x.id === q.id && x.sentence === q.sentence &&
    x.lexical?.replace === q.lexical?.replace && x.lexical?.keys.join('|') === q.lexical?.keys?.join('|') &&
    q.key === 'reshu' && q.answers?.length === 0 && q.ruleTags?.length === 1 && q.ruleTags[0] === x.ruleTags[0])
  if (q?.taskNumber === 5) return paronymPool.some(x => x.id === q.id && q.key === 'reshu' &&
    x.paronym?.word === q.paronym?.word && x.paronym?.keys.join('|') === q.paronym?.keys?.join('|') &&
    x.answers[0] === q.answers?.[0] && q.answers?.length === 1 && validTags(q) &&
    JSON.stringify(x.choices) === JSON.stringify(q.choices))
  if (q?.taskNumber === 4) return stressPool.some(x => x.id === q.id && x.stress?.marked === q.stress?.marked && x.answers[0] === q.answers?.[0] && q.answers?.length === 1 && x.sentence === q.sentence && q.key === 'wordlist' && validTags(q))
  if (
    !q ||
    (q.source !== 'fipi' && !(q.source === 'shkolkovo' && q.origin === 'shkolkovo')) ||
    q.examYear !== '2026-2027' ||
    !TASKS.some(task => task === q.taskNumber) ||
    !validTags(q) ||
    !str(q.explanation) ||
    !str(q.id, 80)
  )
    return false
  if (q.choices !== undefined) {
    if (
      q.sentence ||
      ![16, 21].includes(q.taskNumber) ||
      !Array.isArray(q.choices) ||
      q.choices.length < 2 ||
      q.choices.length > 30 ||
      !q.choices.every((x) => str(x)) ||
      !q.answers?.length
    )
      return false
    if (q.taskNumber === 21 && !['тире', 'двоеточие', 'запятая'].includes(q.sign!)) return false
    if (q.taskNumber === 16 && q.choices.length !== 5) return false
  } else if (q.taskNumber === 21 || !str(q.sentence) || !slotsFor(q).length) return false
  const allowed = slotsFor(q)
  if (
    q.positions &&
    (!validList(q.positions, allowed) ||
      !q.positions.length ||
      q.choices ||
      q.positions.some((v, i) => i > 0 && v <= q.positions![i - 1]))
  )
    return false
  if (
    q.focus &&
    Object.entries(q.focus).some(([k, v]) => !allowed.includes(Number(k)) || !q.ruleTags.includes(v))
  )
    return false
  return validList(q.answers, q.positions || allowed)
}
export function parsePool(text: string, csv = false) {
  let rows
  if (csv) {
    const parsed = Papa.parse<Record<string, string>>(text, {
      header: true,
      skipEmptyLines: 'greedy',
      transformHeader: (k) => k.trim(),
    })
    if (parsed.errors.length) throw Error('Проверьте заголовки, кавычки и разделители CSV.')
    rows = parsed.data.map((r) =>
      Object.fromEntries(
        Object.entries(r)
          .filter(([, v]) => v?.trim())
          .map(([k, v]) => [
            k,
            ['answers', 'positions', 'ruleTags', 'choices', 'focus', 'taskNumber'].includes(k)
              ? JSON.parse(v)
              : v.trim(),
          ]),
      ),
    )
  } else {
    rows = JSON.parse(text)
    if (!Array.isArray(rows)) rows = rows?.exercises
  }
  if (!Array.isArray(rows) || !rows.length || rows.length > 3000)
    throw Error('Нужен непустой массив до 3000 заданий.')
  const seen = new Set()
  return rows.map((row, i): Exercise => {
    const code = String(row?.fipiId || '')
      .trim()
      .toUpperCase()
    const q: Exercise = {
      id: 'bank-' + code,
      source: row?.source,
      examYear: row?.examYear,
      taskNumber: row?.taskNumber,
      fipiId: code,
      ruleTags: row?.ruleTags,
      explanation: row?.explanation,
      sentence: typeof row?.sentence === 'string' ? row.sentence.trim().replace(/\s+/g, ' ') : undefined,
      choices: row?.choices,
      sign: row?.sign,
      answers: row?.answers,
      positions: row?.positions ?? undefined,
      focus: row?.focus ?? undefined,
      key: 'pending',
      origin: 'import',
      reference: 'Локальная выгрузка',
    }
    if (
      !/^[0-9A-F]{6}$/.test(code) ||
      !validExercise(q) ||
      (q.taskNumber >= 17 && q.taskNumber <= 20 && !q.answers.length)
    )
      throw Error(
        'Запись ' + (i + 1) + ' не соответствует формату. Проверьте ID ФИПИ, год, номер, теги и позиции.',
      )
    if (seen.has(code)) throw Error('Повторяется ID ' + code + '. Для каждого ID оставьте одну запись.')
    seen.add(code)
    return q
  })
}
export function validateProgress(data: unknown): Progress {
  const p = data as Progress
  if (
    !p ||
    !strings(p.saved) ||
    !Array.isArray(p.history) ||
    !p.history.every(
      (a: Attempt) =>
        a &&
        str(a.uid, 100) &&
        str(a.id, 80) &&
        ALL_TASKS.includes(a.task) &&
        typeof a.correct === 'boolean' &&
        Number.isSafeInteger(a.seconds) &&
        a.seconds >= 0 &&
        Number.isSafeInteger(a.date) &&
        a.date > 0 &&
        a.date < Date.now() + 86400000 &&
        strings(a.tags) &&
        a.tags.length &&
        a.tags.every((t) => byTag.get(t)?.task === a.task) &&
        (a.stressRound===undefined||validStressAnswer(a)&&roundId(a.stressRound)===a.id) &&
        (a.notes===undefined||validNotes(a.notes)) &&
        (a.paced===undefined||a.paced===true) &&
        (a.goalsWon===undefined||a.goalsWon===true) &&
        (a.confidence===undefined||a.confidence==='sure'||a.confidence==='unsure') &&
        (a.hintUsed===undefined||typeof a.hintUsed==='boolean') &&
        (a.trial===undefined||a.trial&&str(a.trial.id,100)&&Number.isInteger(a.trial.block)&&a.trial.block>=0&&a.trial.block<=4) &&
        (a.facets===undefined || (Array.isArray(a.facets)&&a.facets.length<=32&&a.facets.every(t=>typeof t==="string"&&t.length<160))) &&
        Array.isArray(a.mistakes) &&
        a.correct === !a.mistakes.length &&
        a.mistakes.every((m) => m && (a.tags.includes(m.tag) || (m.tag === 'outside' && m.kind === 'extra')) && ['missing', 'extra'].includes(m.kind)),
    )
  )
    throw Error('Файл не содержит корректной истории RusEGE.')
  return p
}
export function mergeProgress(current: Progress, data: unknown): Progress {
  const p = validateProgress(data)
  const history = [...new Map([...p.history, ...current.history].map((a) => [a.uid, a])).values()].sort(
    (a, b) => a.date - b.date,
  )
  return migrateProgress({ history, saved: [...current.saved, ...p.saved] })
}
