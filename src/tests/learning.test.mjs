import test from 'node:test'
import assert from 'node:assert/strict'
import {miniTopics} from '../engine/mini.ts'
import {generate,matches,grade} from '../engine/pronouns.ts'
import {noteRows} from '../engine/wordMemory.ts'
import {paperPool} from '../engine/paper.ts'
import {builtIn,validateProgress} from '../engine/storage.ts'
import {observations,learning} from '../engine/learning.ts'
import {recommend} from '../engine/recommendation.ts'
import {activity,dayNumber} from '../engine/activity.ts'
import {outlook} from '../engine/forecast.ts'
import {pack,unpack} from '../sync/codec.ts'

const now=Date.now()
const row=(id,correct=true)=>({id,uid:crypto.randomUUID(),task:9,date:now,seconds:15,correct,tags:['root'],mistakes:correct?[]:[{kind:'missing',tag:'root'}]})
test('В каждой мини-тренировке десять разных вариантов, неполный ответ не засчитан',()=>{
  assert.equal(miniTopics.length,14)
  for(const {bank} of miniTopics){
    let memory={schedule:{}}
    for(let i=0;i<30;i++){
      const card=generate(memory,5,undefined,false,bank)
      assert.equal(new Set(card.items.map(x=>x.id)).size,10)
      assert.notEqual(memory.last,card.target)
      assert.ok(card.items.every(x=>x.word&&x.after!==undefined))
      card.picks=card.items.flatMap((x,i)=>x.group===card.target?[i]:[])
      assert.ok(card.picks.length>=1&&card.picks.length<=9)
      assert.ok(card.items.every((_,i)=>matches(card,i)))
      const missing=card.picks.pop()
      assert.equal(matches(card,missing),false)
      memory=grade(card,memory,5)
      assert.equal(memory.schedule[card.items[missing].id].level,-1)
    }
  }
})
test('Исправление, закрепление на новых карточках и возврат на следующий интервал',()=>{
  const h=[row('a',false),row('a'),row('a')]
  const get=()=>learning(h).get('root')
  assert.ok(get().fixed)
  assert.equal(get().wins.size,0)
  h.push(row('b'),row('c'))
  assert.equal(get().wins.size,2)
  assert.equal(get().interval.due,dayNumber(new Date(now))+1)
  h.push({...row('d'),date:now+86400000})
  assert.equal(get().interval.level,1)
  h.push(row('x',false))
  assert.equal(get().wins.size,0)
  assert.equal(get().interval,undefined)
})
test('Все подробные темы сохраняются в сжатой истории, выдача идентична',async()=>{
  const history=paperPool.map(q=>({...row(q.id,false),task:q.taskNumber,tags:q.ruleTags,
    mistakes:q.ruleTags.map(tag=>({tag,kind:'missing'})),...observations(q,'',true,q.taskNumber===9?noteRows(q).flat().map(f=>f.expected):[])}))
  validateProgress({history,saved:[]})
  assert.ok(history.find(x=>x.task===9).facets.some(t=>t.includes('«')))
  const restored=[]
  for(let i=0;i<history.length;i+=128)restored.push(...await unpack(await pack(history.slice(i,i+128))))
  assert.deepEqual(restored,history)
  assert.deepEqual(recommend(history,builtIn,now),recommend(restored,builtIn,now))
})
test('Активность разделяет исправления, проверки и первые ответы',()=>{
  const d=dayNumber(new Date(now))
  const a=activity([row('a',false),row('a'),row('b'),row('b',false)],d)
  assert.deepEqual([a.attempts(d),a.count(d),a.firstRight(d)],[4,2,1])
})
test('Путь до порога зависит от порядка вытеснения ошибок и частичных баллов',()=>{
  const h=Array.from({length:10},(_,i)=>row(String(i),i<7))
  assert.equal(outlook(h).gains[0].steps,8)
  assert.equal(outlook(h.reverse()).gains[0].steps,1)
  assert.deepEqual(outlook([{...row('a',false),task:22}]).gains,[{task:22,gain:2,steps:4}])
})
test('Сохранённые счётчики пропусков не штрафуют темы',()=>{
  const first=recommend([],builtIn,now).deck[0]
  assert.equal(recommend([],builtIn,now,[first],false,[],{[first.taskNumber]:8,[first.ruleTags[0]]:8}).deck[0],first)
})

import {nextMini,adverbLabel,pronounLabel,suffixFor,bankFor} from '../engine/mini.ts'
test('Авто чередует все 14 тем, отключённые темы не предлагает',()=>{
  const labels=miniTopics.map(t=>t.label)
  const recent=[]
  const empty=()=>({schedule:{}})
  assert.equal(nextMini([],empty,1,30,[]),undefined)
  assert.equal(nextMini(labels,empty,1,7,[]),undefined)
  for(let i=0;i<labels.length;i++){
    const q=nextMini(labels,empty,1,12,recent)
    assert.equal(q.items.length,10)
    assert.ok(!recent.includes(q.topic))
    recent.unshift(q.topic)
  }
  assert.equal(suffixFor(pronounLabel),'')
  assert.equal(new Set(bankFor(adverbLabel).map(w=>w.group)).size,6)
  assert.equal(nextMini([adverbLabel],empty,1,12,[]).topic,adverbLabel)
  assert.equal(nextMini([pronounLabel],empty,1,12,[]),undefined)
})
test('Авто возвращает ошибки, ждёт срока повторения и выдаёт полную карточку даже при одном слове на повтор',()=>{
  for(const {label,bank} of miniTopics){
    const schedule=Object.fromEntries(bank.map(w=>[w.id,{due:20,level:2}]))
    const get=()=>({schedule})
    assert.equal(nextMini([label],get,10,30,[]),undefined)
    schedule[bank[0].id]={due:10,level:-1}
    const q=nextMini([label],get,10,12,[])
    assert.equal(new Set(q.items.map(x=>x.id)).size,10)
    assert.ok(q.items.some(w=>w.id===bank[0].id))
    assert.equal(q.target,bank[0].group)
  }
})
