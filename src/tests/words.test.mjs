import test from 'node:test'
import assert from 'node:assert/strict'
import { paronymPool } from '../engine/paronyms.ts'
import { stressPool } from '../engine/stress.ts'
import { dueWords } from '../engine/repetition.ts'
import { makeDeck, compare, solution, coverage } from '../engine/training.ts'
import { moveCard } from '../engine/feed.ts'
import { recommend } from '../engine/recommendation.ts'
import { validExercise, mergeProgress, base } from '../engine/storage.ts'

const day = n=>new Date(2026,0,1+n,12).getTime()
const attempt = (q,date,correct=true)=>({
  uid:q.id+'-'+date,task:q.taskNumber,id:q.id,tags:q.ruleTags,correct,date,seconds:8,
  mistakes:correct ? [] : [{kind:'missing',tag:q.ruleTags[0]}],
})
test('№4 — интервалы растут, преждевременный повтор не ускоряет их, ошибка сбрасывает',()=>{
  const h=[], word=stressPool[0]
  let d=0
  for(const interval of [1,3,8,17,41,82,82]){
    h.push(attempt(word,day(d)),attempt(word,day(d)+5000))
    d+=interval
    assert.equal(dueWords(h,day(d-1)).size,0)
    assert.ok(dueWords(h,day(d)).has(word.id))
  }
  h.push(attempt(word,day(d),false))
  assert.equal(dueWords(h,day(d+70)).size,0)
  h.push(attempt(word,day(d+1)))
  assert.equal(dueWords(h,day(d+2)).size,1)
})
test('Авто повторяет только созревшие слова, даже после прохождения всего словника',()=>{
  const now=Date.now()
  const pool=[...stressPool,paronymPool[0],base[0]]
  const history=pool.map(q=>attempt(q,now-2*86400000))
  const p={history,saved:[]}
  // Ручная практика доступна и после исчерпания словаря.
  assert.equal(makeDeck(pool,4,'',p).length,stressPool.length)
  const deck=makeDeck([...pool,base[1]],'auto','',p)
  assert.equal(deck.length,230)
  const word=recommend(history,deck,now).deck[0]
  assert.equal(word.taskNumber,4)
  history.push(attempt(word,now))
  const next=makeDeck([...pool,base[1]],'auto','',p)
  assert.ok(!next.includes(word))
  assert.equal(recommend(history,next,now).deck[0],base[1])
  assert.equal(coverage(pool,history)[0].solved,229)
})
test('№5 — 100 карточек, все ключи и альтернативный ответ',()=>{
  assert.equal(new Set(paronymPool.map(q=>q.id)).size,100)
  assert.equal(new Set(paronymPool.map(q=>q.choices.join(' '))).size,100)
  for(const q of paronymPool){
    assert.ok(validExercise(q))
    assert.ok(q.choices[q.answers[0]-1].includes(q.paronym.word))
    assert.ok(q.explanation.toLowerCase().includes(q.paronym.keys[0]))
    assert.ok(q.choices.every(line=>line.match(/[А-ЯЁ]{4,}/g)?.length===1))
    for(const key of q.paronym.keys) assert.ok(compare(q,[],' '+key.toUpperCase()+' ').correct)
    assert.ok(!compare(q,[],q.paronym.word).correct)
    assert.ok(!compare(q,[],'').correct)
  }
  assert.equal(solution(paronymPool[16]),'наличии или наличие')
})
test('№5 — сохранение черновика, перенос ошибок и статистика',()=>{
  const q=paronymPool[0]
  const start={index:0,deck:paronymPool,selected:[],draft:'жилищных',frames:{},result:null,serial:0}
  assert.equal(moveCard(start,1,1000),undefined)
  assert.equal(moveCard(moveCard({...start,result:attempt(q,day(0),false)},1,1000),-1,2000).draft,start.draft)
  const p=mergeProgress({history:[],saved:[]},{history:[attempt(q,day(0),false)],saved:[q.id]})
  assert.deepEqual(makeDeck(paronymPool,'mistakes','',p),[q])
  assert.equal(coverage(paronymPool,p.history).find(x=>x.task===5).errors,1)
})
