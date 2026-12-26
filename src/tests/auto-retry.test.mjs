import test from 'node:test'
import assert from 'node:assert/strict'
import {base} from '../engine/storage.ts'
import {makeDeck} from '../engine/training.ts'
import {recommend} from '../engine/recommendation.ts'
import {moveCard} from '../engine/feed.ts'
import {pendingRetries} from '../engine/repetition.ts'

const now=Date.now()
const [a,b,c,...more]=base
const attempt=(q,correct,date=now)=>({id:q.id,uid:crypto.randomUUID(),task:q.taskNumber,tags:q.ruleTags,date,seconds:12,correct,mistakes:correct?[]:[{tag:q.ruleTags[0],kind:'missing'}]})

test('Возврат после пяти других проверок или суток, исправление снимает ошибку',()=>{
  const h=[attempt(a,false)]
  const deck=()=>makeDeck([a,b],'auto','',{history:h,saved:[]})
  assert.deepEqual(deck(),[b])
  assert.ok(pendingRetries(h,now+86400000).pending.has(a.id))
  h.push(...more.slice(0,4).map(q=>attempt(q,true)))
  assert.deepEqual(deck(),[b])
  h.push(attempt(c,true))
  assert.equal(recommend(h,deck(),now).deck[0],a)
  h.push(attempt(a,true))
  assert.deepEqual(deck(),[b])
  assert.deepEqual(recommend(h,[b],now,[],true,[a]).deck,[b])
})
test('Повтор в текущей сессии начинается без ответа и не меняет старый разбор',()=>{
  const error=attempt(a,false)
  const h=[error,...more.slice(0,5).map(q=>attempt(q,true))]
  const tail=recommend(h,[b],now,[],true,[a,b]).deck
  assert.equal(tail[0].id,a.id)
  const old={selected:[2],result:error,elapsed:15}
  const state={index:1,serial:1,deck:[a,c,b],result:h.at(-1),selected:[],frames:{[a.id]:old}}
  const retry=moveCard(state,1,10,[a,c,...tail])
  assert.equal(retry.result,null)
  assert.deepEqual(retry.selected,[])
  const back=moveCard({...retry,result:attempt(a,true)},-1,10)
  assert.equal(moveCard(back,-1,10).result,error)
  assert.equal(moveCard(back,1,10).result.correct,true)
  assert.deepEqual(recommend(h,[b],now,[a],true,[a,b]).deck,tail)
})
test('Старая ошибка не создаёт очередь повторов подряд',()=>{
  const h=[attempt(a,false,now-90000000),attempt(b,false,now-90000000)]
  assert.equal(recommend(h,[b,c,a],now).deck[0],a)
  h.push(attempt(a,false))
  assert.equal(recommend(h,[b,c],now).deck[0],c)
})
