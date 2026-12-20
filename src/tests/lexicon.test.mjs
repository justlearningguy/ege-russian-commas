import test from 'node:test'
import assert from 'node:assert/strict'
import { lexicalPool as pool } from '../engine/lexicon.ts'
import { theoryRules, byTag } from '../rules/index.ts'
import { validExercise, mergeProgress } from '../engine/storage.ts'
import { makeDeck, compare, coverage, solution } from '../engine/training.ts'
import { recommend } from '../engine/recommendation.ts'
import { moveCard } from '../engine/feed.ts'

test('№6 — все 100 предложений и 156 вариантов ключа',()=>{
  assert.equal(pool.length,100)
  assert.equal(new Set(pool.map(q=>q.id)).size,100)
  assert.equal(new Set(pool.map(q=>q.sentence)).size,100)
  assert.equal(pool.filter(q=>q.lexical.replace).length,32)
  assert.equal(pool.flatMap(q=>q.lexical.keys).length,156)
  for (const q of pool) {
    assert.ok(validExercise(q),q.id)
    assert.equal(byTag.get(q.ruleTags[0]).task,6)
    assert.ok(q.explanation.length>15)
    for (const key of [...q.lexical.keys,...solution(q).split(' или ')]) {
      assert.ok(key && compare(q,[],' '+key.toUpperCase()+' ').correct,q.id)
    }
    for(const bad of ['', 'другое слово',q.sentence]) assert.equal(compare(q,[],bad).correct,false)
  }
})
test('№6 — многословные ответы, е/ё и перенос ключа на вторую строку',()=>{
  for(const [n,text] of [[94,'без слов'],[97,'после   сна'],[63,'не хватал'],[22,'серьезно'],[65,'разом'],[65,'нежданно-негаданно']])
    assert.ok(compare(pool[n-1],[],text).correct)
  assert.equal(solution(pool[93]),'без слов или молча')
  assert.equal(pool[64].lexical.keys.length,11)
})
test('№6 — каждая тема ведёт к подборке, ошибки и закладки сохраняются',()=>{
  const rules=theoryRules.filter(r=>r.task===6)
  assert.equal(rules.length,6)
  for(const r of rules){
    const deck=makeDeck(pool,6,r.id,{history:[],saved:[]})
    assert.ok(deck.length && deck.every(q=>q.ruleTags.includes(r.id)))
    const q=deck[0]
    const attempt={uid:q.id,id:q.id,task:6,tags:q.ruleTags,seconds:9,date:Date.now(),...compare(q,[],'ошибка')}
    const p=mergeProgress({history:[],saved:[]},{history:[attempt],saved:[q.id]})
    for(const mode of ['saved','mistakes']) assert.deepEqual(makeDeck(pool,mode,'',p),[q])
    assert.equal(coverage(pool,p.history)[0].errors,1)
    const next=recommend(p.history,makeDeck(pool,'auto','',p)).deck[0]
    assert.notEqual(q.id,next.id)
    assert.ok(next.ruleTags.includes(r.id))
  }
})
test('№6 — возврат к карточке сохраняет ответ и разбор',()=>{
  const start={index:0,deck:pool,selected:[],draft:'своей',frames:{},result:compare(pool[0],[],'своей'),serial:0}
  const back=moveCard(moveCard(start,1,1700),-1,2000)
  assert.equal(back.draft,start.draft)
  assert.ok(back.result.correct)
})
