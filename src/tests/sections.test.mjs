import test from 'node:test'
import assert from 'node:assert/strict'
import { ruleSections } from '../rules/sections.ts'
import { theoryRules } from '../rules/index.ts'

test('Каждое правило доступно в оглавлении ровно один раз и открывается по ссылке из тренажёра', () => {
  for(let task = 1; task <= 26; task++) {
    const groups = ruleSections(task)
    const expected = theoryRules.filter(rule => rule.task === task)
    assert.deepEqual(groups.flatMap(group => group.rules.map(r => r.id)).sort(), expected.map(r => r.id).sort())
    if ([7, 8, 22].includes(task)) assert.ok(groups.every(group => group.title && group.rules.length))
    for(const rule of expected) assert.deepEqual(ruleSections(task, rule.id), [{title: '', rules: [rule]}])
  }
})
