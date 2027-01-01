import {test} from 'node:test'
import assert from 'node:assert/strict'
import {builtIn} from '../engine/storage.ts'
import {replayFeed} from '../../scripts/replay-feed.mjs'
const pool=builtIn.filter(q=>q.taskNumber===12).slice(0,4)
const answer=(i,correct=true)=>({uid:'u'+i,id:pool[i].id,task:12,correct,date:1e12+i*60000,seconds:10,
  tags:pool[i].ruleTags,mistakes:correct?[]:[{tag:pool[i].ruleTags[0],kind:'missing'}]})
test('Сравнение проверяет возможности до ответа и не получает результат выбранного примера',()=>{
 const a=replayFeed([answer(0,false),answer(1)],[],pool)
 assert.deepEqual(a,replayFeed([answer(1,false),answer(0,false),answer(0,false)],[],pool))
 assert.equal(a.current.moves,2)
 assert.equal(a.current.weakFresh,1)
 assert.equal(a.current.coverage,1)
 assert.equal(a.current.repeats,0)
 assert.equal(a.current.lastExample,0)
})
test('Исчерпание не выдаётся за новые задания, пустой пул не даёт фиктивной задержки',()=>{
 const result=replayFeed([answer(0)],[],[])
 for(const row of [result.current,result.baseline]){
  assert.equal(row.moves,0)
  assert.equal(row.delay,null)
 }
})

const day=86400000
const card=(id,tag='intro',taskNumber=18)=>({id,ruleTags:[tag],taskNumber,key:'official',answers:[1],sentence:id})
const response=(q,i,correct=true)=>({uid:'synthetic-'+i,id:q.id,task:q.taskNumber,correct,date:1e12+i*60000,
  seconds:10*(i+1),tags:q.ruleTags,mistakes:correct?[]:q.ruleTags.map(tag=>({tag,kind:'missing'}))})
const versions=r=>[r.baseline,r.v3,r.current]
test('Три алгоритма получают одинаковый знаменатель и общие минуты, номера сравниваются по фиксированному старому порогу',()=>{
 const bank=Array.from({length:11},(_,i)=>card('ex'+i))
 const h=bank.slice(0,10).map((q,i)=>response(q,i,i<7))
 // At the last two cutoffs the only unseen choice is the same item, but
 // the actual answers belong to a different task outside this pool.
 const r=replayFeed([...h,response(pool[0],10),response(pool[1],11)],[],bank)
 for(const row of versions(r)){
   assert.equal(row.weakNumberFresh,2)
   assert.equal(row.weakNumberUnique,1)
   assert.equal(row.weakFresh,4)
   assert.ok(row.weakUnique<=4)
   assert.equal(row.paired.steps,7)
   assert.equal(row.paired.seconds,310/7)
   assert.equal(row.paired.weakNumberUniquePerHour,3600/310)
   assert.equal(row.paired.weakNumberFreshPerHour,7200/310)
   assert.equal(row.paired.weakFreshPerHour,14400/310)
   assert.equal(row.paired.weakUniquePerHour,row.weakUnique*3600/310)
 }
 assert.ok(!JSON.stringify(r).includes('synthetic-'))
})
test('Выбор не использует будущие показы, повторные предложения и две метки одной ошибки учитываются один раз',()=>{
 const a={...card('a'),ruleTags:['intro','false']},b={...a,id:'b'}
 const h=[response(a,0,false),response(pool[0],1),response(pool[1],2)]
 const result=replayFeed(h,[],[a,b])
 assert.equal(result.recentEligible,1)
 for(const x of versions(result)){
   assert.equal(x.recentHits,1)
   assert.deepEqual(x.recentByStep,[1,1,1,1])
   assert.equal(x.paired.steps,0)
   assert.equal(x.paired.weakNumberFreshPerHour,null)
 }
 const shown={date:h.at(-1).date+1,detail:{kind:'exposure',id:b.id}}
 assert.deepEqual(replayFeed(h,[shown],[a,b]),result)
 assert.equal(replayFeed(h,[{...shown,date:h[0].date+1}],[a,b]).recentEligible,0)
 assert.equal(replayFeed([h[0],{...h[1],date:h[0].date+day+1}],[],[a,b]).recentEligible,0)
 assert.equal(replayFeed(h,[],[a,card('c','intro',19)]).recentEligible,0)
})
test('Заявленную недельную проверку сверяем с реальными контактами по теме',()=>{
 const a=card('a'),b=card('b'),c=card('c'),bank=[a,b,c]
 const h=[response(a,0,false),response(a,1),response(b,2),{...response(pool[0],3),date:1e12+8*day}]
 const clean=replayFeed(h,[],bank)
 assert.equal(clean.current.inWindow,1)
 assert.equal(clean.current.interrupted,0)
 assert.equal(clean.v3.delayed,1)
 assert.equal(clean.v3.interrupted,0)
 assert.equal(clean.v3.outOfWindow,0)
 const marker={date:1e12+4*day,detail:{kind:'exposure',id:a.id}}
 const shown=replayFeed(h,[marker],bank)
 assert.equal(shown.v3.delayed,1)
 assert.equal(shown.v3.interrupted,1)
 assert.equal(shown.current.delayed,0)
 assert.equal(shown.baseline.delayed,0)
 assert.equal(replayFeed([...h.slice(0,3),{...h[3],date:1e12+16*day}],[],bank).v3.outOfWindow,1)
})
test('Одна возможность контрольного ответа считается один раз при нескольких предложениях, включая ленту без пометок',()=>{
 const a=card('a'),b=card('b'),c=card('c'),bank=[a,b,c]
 const h=[response(a,0,false),response(a,1),response(b,2),
   {...response(pool[0],3),date:1e12+8*day},{...response(pool[1],4),date:1e12+8*day+1}]
 const result=replayFeed(h,[],bank)
 assert.equal(result.dueCycles,1)
 for(const version of versions(result)){
   assert.equal(version.selectedCycles,1)
   assert.equal(version.opportunities,2)
 }
})

test('Охват разных меток не растёт с числом разных карточек одной темы',()=>{
 const bank=Array.from({length:9},(_,i)=>card('item'+i))
 const h=bank.map((q,i)=>response(q,i,false))
 for(const row of versions(replayFeed(h,[],bank))){
   assert.equal(row.weakTags,1)
   assert.equal(row.paired.weakTags,1)
   assert.ok(row.weakUnique>1)
   assert.ok(row.paired.weakTagsPerHour>0)
 }
})
