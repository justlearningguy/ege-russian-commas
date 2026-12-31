import test from 'node:test'
import assert from 'node:assert/strict'
import { recurrence } from '../engine/recurrence.ts'

function answer(id, day, failures = [], options = {}) {
  return {
    id, uid: id + '-' + day, task: 16, date: new Date(2026, 2, 1 + day, 12).getTime(),
    seconds: 30, correct: !failures.length, tags: ['a', 'b'],
    mistakes: failures.map(tag => ({tag, kind: tag === 'outside' ? 'extra' : 'missing'})),
    ...options,
  }
}

for (const [days, interval] of [
  [0, '0-2'], [2, '0-2'], [3, '3-6'], [6, '3-6'], [7, '7-13'], [13, '7-13'],
  [14, '14-29'], [29, '14-29'], [30, '30+'], [60, '30+'],
]) test('Повтор спустя ' + days + ' местных дней попадает в ' + interval, () => {
  const first = answer('x', 0, ['a'], {date: new Date(2026, 2, 1, 23, 59).getTime()})
  const next = answer('x', days, [], {
    uid: 'next', date: days ? new Date(2026, 2, 1 + days, 0, 1).getTime() : first.date + 1000,
  })
  const {repeats} = recurrence([next, first])
  for (const row of [repeats, repeats.byRule.a]) {
    assert.equal(row.total, 1)
    assert.deepEqual(row.byInterval[interval], {total: 1, correct: 1, sameRule: 0, unknown: 0})
  }
})

test('Каждая ошибка связана только с ближайшим повтором, даже если он тоже ошибочный', () => {
  const first = answer('x', 0, ['a', 'b'])
  first.mistakes.push({tag: 'a', kind: 'extra'})
  const {repeats} = recurrence([
    first, answer('x', 3, ['b']), answer('x', 10, ['a']), answer('x', 11),
    answer('x', 15), answer('y', 18, ['a']),
  ])
  assert.equal(repeats.errors, 4)
  assert.equal(repeats.total, 3)
  assert.equal(repeats.correct, 1)
  assert.equal(repeats.sameRule, 1)
  assert.equal(repeats.byRule.a.errors, 3)
  assert.equal(repeats.byRule.a.total, 2)
  assert.equal(repeats.byRule.a.sameRule, 0)
  assert.equal(repeats.byRule.b.sameRule, 1)
  assert.equal(repeats.byRule.b.correct, 0)
  assert.equal(repeats.byRule.b.byInterval['3-6'].sameRule, 1)
  assert.equal(repeats.byRule.b.byInterval['7-13'].sameRule, 0)
})

test('«Не знаю» и лишняя запятая вне позиций не доказывают ошибку по правилу', () => {
  const {repeats} = recurrence([
    answer('x', 1, ['a']), answer('x', 2, ['a', 'b']), answer('x', 3, ['b']),
    answer('y', 4, ['outside']), answer('y', 5, ['outside']),
  ], new Set(['x-2']))
  assert.equal(repeats.errors, 5)
  assert.equal(repeats.total, 3)
  assert.equal(repeats.unknown, 1)
  assert.equal(repeats.sameRule, 0)
  assert.equal(repeats.byRule.a.unknown, 1)
  assert.equal(repeats.byRule.b.errors, 1)
  assert.equal(repeats.byRule.outside, undefined)
})

test('Перенос проверяется только первым самостоятельным решением незнакомой карточки', () => {
  const history = [
    answer('old', 0), answer('x', 1, ['a']), answer('x', 2, ['a']),
    answer('x', 3), answer('old', 4), answer('hint', 5, [], {hintUsed: true}),
    answer('hint', 6), answer('unsure', 7, [], {confidence: 'unsure'}),
    answer('unknown', 8, ['a', 'b']), answer('other', 9, [], {tags: ['b']}),
    answer('new', 10, ['a']), answer('new', 11),
  ]
  const unknown = new Set(['unknown-8'])
  assert.deepEqual(recurrence(history.slice().reverse(), unknown).transfer,
    {total: 1, correct: 0, byRule: {a: {total: 1, correct: 0}}})
  history.push(answer('next', 12), answer('last', 13))
  assert.deepEqual(recurrence(history, unknown).transfer,
    {total: 2, correct: 1, byRule: {a: {total: 2, correct: 1}}})
})

test('На карточке с несколькими правилами проверяем каждое отдельно, без повторов тегов', () => {
  const {transfer} = recurrence([
    answer('x', 1, ['a', 'b']), answer('y', 2, ['a'], {tags: ['a', 'b', 'a']}),
    answer('z', 3, ['b']),
  ])
  assert.deepEqual(transfer, {total: 3, correct: 2, byRule: {
    a: {total: 2, correct: 1}, b: {total: 1, correct: 1},
  }})
})

test('Лишняя запятая вне позиций скрывает успех, но сохраняет явную ошибку по правилу', () => {
  const history = [
    answer('x', 1, ['a', 'b']), answer('y', 2, ['a', 'outside']),
  ]
  assert.deepEqual(recurrence(history).transfer, {
    total: 1, correct: 0, byRule: {a: {total: 1, correct: 0}},
  })
  assert.deepEqual(recurrence([...history, answer('z', 3, [], {tags: ['b']})]).transfer, {
    total: 2, correct: 1, byRule: {a: {total: 1, correct: 0}, b: {total: 1, correct: 1}},
  })
})
