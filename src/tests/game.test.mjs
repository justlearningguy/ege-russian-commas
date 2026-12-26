import test from 'node:test'
import assert from 'node:assert/strict'
import {retention} from '../engine/adaptive.ts'
import {builtIn,validateProgress} from '../engine/storage.ts'
import {dayDate} from '../engine/activity.ts'
import {pack,unpack} from '../sync/codec.ts'
import {fragment,fragments,quickPick,quickGap,quickTurn} from '../engine/micro.ts'
import {moveCard} from '../engine/feed.ts'
import {recommend} from '../engine/recommendation.ts'
const day=20000
function answer(id,d=0,correct=true,extra={}){
  return {task:9,uid:crypto.randomUUID(),tags:['p9-root'],id:'test'+id,date:+dayDate(day+d),
    seconds:30,correct,mistakes:correct?[]:[{tag:'p9-root',kind:'missing'}],...extra}
}
test('Блиц — все фрагменты имеют единственный ответ, варианты и разбор',()=>{
  for(const {q,i} of fragments){
    const card=fragment(q,i)
    assert.equal(new Set(card.options).size,card.options.length)
    assert.equal(card.options.filter(o=>o===card.answer).length,1,q.id)
    assert.ok(card.quote&&card.answer&&card.reason&&!card.reason.includes('undefined'),q.id)
    if(q.taskNumber===13)assert.equal(card.answer==='Слитно',q.paper.ask.includes('СЛИТНО')===q.paper.keys[0].includes(String(i+1)),q.id)
  }
  const h=Array.from({length:20},(_,i)=>answer(i))
  assert.ok(quickGap(h)>quickGap([]))
  const pool=builtIn.filter(q=>q.taskNumber===22)
  const memory={schedule:{}}
  assert.equal(quickPick(memory,day,pool,h).task,22)
  assert.equal(quickPick(memory,day,builtIn.filter(q=>q.taskNumber===4),h),undefined)
  assert.deepEqual(memory,{schedule:{}})
})
test('Подсказка и уверенность сохраняются при прокрутке отдельно для каждой карточки',()=>{
  const s={deck:builtIn.slice(0,2),frames:{},serial:0,index:0,result:answer(0),selected:[],hintUsed:true,confidence:'unsure'}
  const next=moveCard(s,1,100)
  assert.equal(next.confidence,undefined)
  const old=moveCard(next,-1,200)
  assert.equal(old.hintUsed,true)
  assert.equal(old.confidence,'unsure')
})
test('Сжатие для Supabase сохраняет оценку уверенности, подсказки, испытание и рекомендации',async()=>{
  const h=builtIn.filter(q=>q.taskNumber===9).slice(0,8).map((q,i)=>answer(i,0,true,{task:q.taskNumber,id:q.id,tags:q.ruleTags,...(i%2?{hintUsed:true}:{confidence:'sure'}),trial:{id:'example',block:1}}))
  const restored=await unpack(await pack(h))
  assert.deepEqual(restored,h)
  validateProgress({history:restored,saved:[]})
  assert.deepEqual(retention(h),retention(restored))
  const choose=list=>recommend(list,builtIn,+dayDate(day)).deck[0].id
  assert.equal(choose(h),choose(restored))
})
test('Блиц оставляет место новым мини-тренировкам и не вытесняет местоимения',()=>{
  const recent=['Быстрые задания']
  assert.equal(quickTurn([],8,[],true,false),true)
  for(let distance=8;distance<30;distance++){
    assert.equal(quickTurn([],distance,recent,true,false),false)
    assert.equal(quickTurn([],distance,recent,true,true),false)
  }
  assert.equal(quickTurn([],8,recent,false,false),true)
  assert.equal(quickTurn([],30,recent,true,false),true)
  assert.equal(quickTurn([],12,['Наречия',...recent],true,true),true)
  const skilled=Array.from({length:20},(_,i)=>answer(i))
  assert.equal(quickTurn(skilled,12,['Наречия',...recent],true,true),false)
})
test('Исторические отметки целей остаются в файлах прогресса и сжатых данных',async()=>{
  const h=[answer(1,0,true,{goalsWon:true})]
  const synced=await unpack(await pack(h))
  validateProgress({history:synced,saved:[]})
  assert.deepEqual(synced,h)
})
test('Для всех заданий доступно краткое объяснение',async()=>{
  const {briefExplanation}=await import('../engine/brief.ts')
  for(const q of builtIn){
    for(const correct of [false,true]){
      const note=briefExplanation(q,correct?q.answers:[],correct?q.paper?.keys[0]??'':'',correct)
      assert.ok(note&&!note.includes('undefined')&&!note.includes('§'),q.id)
    }
  }
})
