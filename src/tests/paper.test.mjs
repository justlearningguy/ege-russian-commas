import test from 'node:test'
import assert from 'node:assert/strict'
import { builtIn, validExercise, validateProgress } from '../engine/storage.ts'
import { makeDeck, compare, coverage, solution } from '../engine/training.ts'
import { recommend } from '../engine/recommendation.ts'
import { paperPool, paperReview, incomplete } from '../engine/paper.ts'
import { byTag } from '../rules/index.ts'
import { paperRules } from '../rules/reshu.ts'
import { links } from '../engine/paperNotes.ts'

const counts={1:100,2:100,3:98,8:100,9:100,10:100,11:100,12:100,13:88,14:90,15:100,22:82,23:31,24:29,25:31,26:29}
const empty={history:[],saved:[]}
test('16 вариантов PDF — комплектность, отсутствие повторов, разметка',()=>{
  assert.equal(paperPool.length,1278)
  assert.equal(new Set(paperPool.map(q=>q.catalog)).size,paperPool.length)
  assert.equal(coverage(builtIn,[]).length,26)
  for(const [task,count] of Object.entries(counts))
    assert.equal(makeDeck(builtIn,+task,'',empty).length,count)
  for(const q of paperPool){
    const p=q.paper
    assert.ok(validExercise(q))
    if(p.opts) assert.equal(p.opts.length,p.left?9:5)
    if(p.left) assert.equal(p.left.length,5)
    if(q.taskNumber===2) assert.ok(p.body.split('§').length>=11,q.id)
    if(q.taskNumber===26) assert.ok(links[q.catalog])
    for(const s of [p.body,...p.left??[],...p.opts??[]].filter(Boolean))assert.equal(s.split('§').length%2,1,q.id)
    p.fill?.forEach((letters,i)=>{
      assert.equal(letters.length,p.opts[i].match(/\.{2,}/g).length,q.id)
      assert.equal(new Set(letters).size===1,p.keys[0].includes(String(i+1)),q.id)
    })
  }
})
test('Проверка всех ключей и показанных вариантов ответа, разборы',()=>{
  for(const q of paperPool){
    assert.equal(compare(q,[],'').correct,false)
    for(const k of [...q.paper.keys,...solution(q).split(' или ')]){
      assert.ok(!incomplete(q,k))
      assert.ok(compare(q,[],k).correct,q.id+' '+k)
      const rows=paperReview(q,k)
      assert.ok(rows.length)
      for(const r of rows){
        assert.ok(!r.wrong&&r.quote&&r.note&&!r.quote.includes('undefined'),q.id)
        if(q.taskNumber===2)assert.ok(r.quote.includes('§'),q.id)
        if(q.taskNumber===15)assert.ok(!r.quote.includes('('))
      }
    }
  }
})
test('№8 и №22 — ошибочное соответствие затрагивает только одну тему',()=>{
  for(const q of paperPool.filter(q=>q.paper.left)){
    const key=q.paper.keys[0]
    assert.ok(incomplete(q,key.slice(0,4)+'_'))
    for(let j=0;j<5;j++){
      const wrong=key.slice(0,j)+'0'+key.slice(j+1)
      assert.deepEqual(compare(q,[],wrong).mistakes.map(m=>m.tag),[q.ruleTags[j]])
    }
  }
})
test('Правила доступны в фильтре и в рекомендациях, ошибки переносятся',()=>{
  for(const r of paperRules){
    assert.equal(byTag.get(r.id).task,r.task)
    const [q,...rest]=makeDeck(builtIn,r.task,r.id,empty)
    assert.ok(q,r.id)
    const a={uid:'a',date:Date.now(),id:q.id,task:q.taskNumber,tags:q.ruleTags,seconds:42,...compare(q,[],'')}
    const p=validateProgress({history:[a],saved:[q.id]})
    assert.deepEqual(makeDeck(builtIn,'mistakes','',p),[q])
    if(rest.length)assert.ok(recommend([a],rest).deck[0].ruleTags.includes(r.id))
  }
})

test('Авто после 26 пропусков охватывает весь банк без повторов номеров',()=>{
  let rest=builtIn
  const skips=[]
  for(let i=0;i<78;i++){
    const [next,...remaining]=recommend([],rest,123456789,skips).deck
    assert.ok(!skips.slice(-12).some(q=>q.taskNumber===next.taskNumber))
    skips.push(next)
    rest=remaining
  }
  assert.equal(new Set(skips.map(q=>q.id)).size,78)
  for(let i=0;i<78;i+=26)assert.equal(new Set(skips.slice(i,i+26).map(q=>q.taskNumber)).size,26)
})
test('После трёх ошибок на разных карточках Авто даёт передышку и возвращается к правилу',()=>{
  const [a,b,c,d]=makeDeck(builtIn,9,'',empty)
  const [other]=makeDeck(builtIn,3,'',empty)
  const attempts=[a,b,c].map((q,i)=>({id:q.id,tags:q.ruleTags,task:9,date:1000+i,seconds:40,...compare(q,[],'')}))
  assert.equal(recommend(attempts.slice(0,2),[other,d],2000).deck[0],d)
  assert.equal(recommend(attempts,[other,d],2000).deck[0],other)
  const history=[...attempts,{id:other.id,task:3,tags:other.ruleTags,date:2000,seconds:25,correct:true,mistakes:[]}]
  assert.equal(recommend(history,[other,d],3000).deck[0],d)
})
test('Разбор различает пропущенный и лишний варианты и выбирает ближайший допустимый ключ',()=>{
  const q=paperPool.find(q=>q.catalog===51122)
  const rows=paperReview(q,'135')
  assert.deepEqual(rows.filter(r=>r.wrong).map(r=>r.problem),['пропущено','лишняя отметка'])
  assert.equal(compare(q,[],'431').correct,true)
  assert.equal(compare(q,[],'344').correct,false)
  for(const n of [8,22]){
    const q=paperPool.find(q=>q.taskNumber===n)
    const key=q.paper.keys[0]
    const swapped=key[1]+key[0]+key.slice(2)
    assert.deepEqual(paperReview(q,swapped).filter(r=>r.wrong).map(r=>r.problem),['выбрано '+key[1],'выбрано '+key[0]])
  }
})

import { reconcileDeck } from '../engine/feed.ts'
test('№2 — каждое из пяти толкований связано со своим словом',()=>{
  for(const q of paperPool.filter(q=>q.taskNumber===2)){
    const hits=paperReview(q,'').map(row=>row.quote.match(/§([^§]+)§/)[1])
    assert.equal(new Set(hits).size,5,q.id)
    if(q.catalog===61515)assert.equal(hits[3],'прошёл')
    if(q.catalog===45151)assert.equal(hits[4],'пределы')
  }
})
test('Синхронизация обновляет хвост ленты без сброса текущего ответа и истории',()=>{
  const [previous,current,visited,removed,kept,added]=builtIn
  const state={deck:[previous,current,visited,removed,kept],index:1,frames:{[visited.id]:{draft:'12'}}}
  const fresh=[kept,added]
  assert.deepEqual(reconcileDeck(state,fresh,false),[previous,current,visited,kept])
  assert.deepEqual(reconcileDeck(state,fresh,true),[previous,current,visited,kept,added])
  assert.equal(state.frames[visited.id].draft,'12')
})
