import test from 'node:test'
import assert from 'node:assert/strict'
import { grammarPool as pool, grammarHighlight } from '../engine/grammar.ts'
import { builtIn, validExercise, mergeProgress } from '../engine/storage.ts'
import { coverage, makeDeck, compare, solution } from '../engine/training.ts'
import { recommend } from '../engine/recommendation.ts'
import { theoryRules, byTag } from '../rules/index.ts'

test('№7 — 100 разных заданий, 500 выделенных фрагментов и 112 ключей',()=>{
  assert.equal(pool.length,100)
  assert.equal(new Set(pool.map(q=>q.choices.join('|'))).size,100)
  assert.equal(new Set(builtIn.map(q=>q.id)).size,builtIn.length)
  assert.equal(pool.flatMap(q=>q.grammar.keys).length,112)
  for(const q of pool) {
    assert.ok(validExercise(q),q.id)
    assert.equal(q.choices.length,5)
    for(const line of q.choices) assert.equal(line.split(grammarHighlight).length,3,line)
    assert.equal(q.choices[q.answers[0]-1].split(grammarHighlight)[1],q.grammar.word)
    assert.equal(byTag.get(q.ruleTags[0]).task,7)
    assert.ok(q.explanation.length>20)
    for(const key of [...q.grammar.keys,...solution(q).split(' или ')])
      assert.ok(compare(q,[],' '+key.toUpperCase()+' ').correct,q.id)
    for(const wrong of ['',q.grammar.word,String(q.answers[0])])
      assert.equal(compare(q,[],wrong).correct,false,q.id)
  }
})
test('№7 — многословные ответы, альтернативные формы и е/ё',()=>{
  for(const [n,answer] of [[15,'две тысячи'],[19,'с плеч'],[32,'с пятьюстами'],[46,'более поздно'],[46,'позже'],[97,'прочтя'],[84,'испечет']])
    assert.ok(compare(pool[n-1],[],answer).correct)
  assert.equal(solution(pool[83]),'испечёт')
  assert.equal(solution(pool[14]),'две тысячи')
})
test('№7 — темы, прогресс, закладки, работа над ошибками и рекомендации',()=>{
  const rules=theoryRules.filter(rule=>rule.task===7)
  assert.equal(rules.length,12)
  for(const rule of rules) {
    const group=makeDeck(builtIn,7,rule.id,{history:[],saved:[]})
    assert.ok(group.length>=2 && group.every(q=>q.ruleTags.includes(rule.id)))
    const q=group[0]
    const attempt={uid:q.id,id:q.id,task:7,tags:q.ruleTags,seconds:8,date:Date.now(),...compare(q,[],q.grammar.word)}
    const p=mergeProgress({history:[],saved:[]},{history:[attempt],saved:[q.id]})
    for(const mode of ['saved','mistakes']) assert.deepEqual(makeDeck(builtIn,mode,'',p),[q])
    assert.equal(coverage(builtIn,p.history).find(c=>c.task===7).errors,1)
    const next=recommend(p.history,makeDeck(builtIn,'auto','',p)).deck[0]
    assert.notEqual(q.id,next.id)
    assert.ok(next.ruleTags.includes(rule.id))
  }
})
