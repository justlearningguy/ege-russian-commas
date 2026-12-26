import test from 'node:test'
import assert from 'node:assert/strict'
import {blocks,challengeDeck,journey,rating,report,target} from '../engine/game.ts'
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
test('Одна карточка не даёт опыт за повтор сразу после проверки',()=>{
  const h=[answer(1)]
  const g=journey(h,day)
  assert.equal(g.xp,10)
  assert.equal(journey([...h,answer(1)],day).xp,g.xp)
  assert.equal(journey([...h,answer(1)],day).combo,1)
  assert.equal(journey([...h,answer(2,0,false)],day).combo,0)
  assert.equal(journey([answer(1,0,false),answer(1)],day).reward.amount,1)
  assert.equal(journey([answer(1,0,false),answer(1,1)],day+1).reward.amount,45)
  const chain=Array.from({length:20},(_,i)=>answer(i))
  assert.equal(journey(chain,day).best,20)
  assert.ok(journey(chain,day).level>1)
})
test('Цели опираются на вчерашние ошибки и сохраняются до смены дня',()=>{
  const h=[answer(1,0,false)]
  const start=journey(h,day+1)
  const final=journey([...h,answer(1,1),answer(2,1)],day+1)
  assert.equal(start.quests[1].task,9)
  assert.deepEqual(start.quests.map(q=>q.text),final.quests.map(q=>q.text))
  assert.equal(final.quests[2].count,1)
  assert.ok(journey(h,day+2).quests.every(q=>!q.count))
  assert.equal(final.fixes,1)
})
test('Мастерство требует разных примеров и интервальных повторений. Подсказки и сомнения тормозят рост',()=>{
  const h=Array.from({length:10},(_,i)=>answer(i))
  const rank=(history,d)=>rating(journey(history,day+d).tasks.get(9),day+d)
  assert.equal(rank(h,0).rank,4)
  assert.equal(rank(h,5).rank,3)
  const reviews=[...h,answer(0,1),answer(1,3)]
  assert.equal(rank(reviews,3).rank,5)
  for(const extra of [{hintUsed:true},{confidence:'unsure'}]){
    const next=[...h,answer(0,1,true,extra),answer(1,3)]
    assert.equal(rank(next,3).rank,4)
    assert.ok(rank(next,3).due<rank(reviews,3).due)
  }
  const short=[0,1,3,8,20].map(d=>answer(0,d,true,{task:17,tags:['clarify']}))
  assert.equal(journey(short,day+20).rules.get('clarify').high,5)
})
test('Недельная сводка сравнивает соседние периоды без двойного счёта',()=>{
  const h=[answer(1,0,false),answer(1),answer(2),answer(3,7),answer(4,7)]
  const g=journey(h,day+7)
  assert.deepEqual(g.weekly.map(w=>w.checks),[2,2])
  assert.deepEqual(report(h,g).gain,{task:9,delta:50})
})
test('Боссы используют все номера блока, разные карточки и не подмешивают решённые при наличии новых',()=>{
  for(const [i,b] of blocks.entries()){
    const deck=challengeDeck(builtIn,[],i)
    assert.deepEqual([...new Set(deck.map(q=>q.taskNumber))],b.tasks)
    assert.equal(deck.length,i===4?26:b.tasks.length*2)
    const h=deck.map((q,j)=>answer(j,0,j<target(i),{id:q.id,task:q.taskNumber,tags:q.ruleTags,trial:{block:i,id:'demo'}}))
    assert.equal(journey(h.slice(0,-1),day).passed.size,0)
    assert.ok(journey(h,day).passed.has(i))
    assert.equal(new Set([...deck,...challengeDeck(builtIn,h,i)].map(q=>q.id)).size,deck.length*2)
  }
  assert.equal(target(1),12)
})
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
  const s={deck:builtIn.slice(0,2),frames:{},serial:0,index:0,result:null,selected:[],hintUsed:true,confidence:'unsure'}
  const next=moveCard(s,1,100)
  assert.equal(next.confidence,undefined)
  const old=moveCard(next,-1,200)
  assert.equal(old.hintUsed,true)
  assert.equal(old.confidence,'unsure')
})
test('Сжатие для Supabase сохраняет оценку уверенности, подсказки, испытание и рекомендации',async()=>{
  const h=challengeDeck(builtIn,[],1).map((q,i)=>answer(i,0,true,{task:q.taskNumber,id:q.id,tags:q.ruleTags,...(i%2?{hintUsed:true}:{confidence:'sure'}),trial:{id:'example',block:1}}))
  const restored=await unpack(await pack(h))
  assert.deepEqual(restored,h)
  validateProgress({history:restored,saved:[]})
  assert.deepEqual(journey(h,day),journey(restored,day))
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
