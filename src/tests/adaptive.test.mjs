import test from 'node:test'
import assert from 'node:assert/strict'
import {retention,hintStage,established,distinguish,prerequisite,shortCard} from '../engine/adaptive.ts'
import {weeklyData,addDrill} from '../engine/weekly.ts'
import {recommend} from '../engine/recommendation.ts'
import {builtIn} from '../engine/storage.ts'
import {dayDate} from '../engine/activity.ts'
import {passageId} from '../engine/paper.ts'
import {nextMini} from '../engine/mini.ts'
const row=(id,d,correct=true,more={})=>({id,task:18,tags:['intro'],uid:'test-'+id+d,seconds:10,date:+dayDate(20000+d),correct,mistakes:correct?[]:[{tag:'intro',kind:'missing'}],...more})
test('Подсказка, сомнение и повтор не доказывают усвоение. Отложенный перенос убирает поддержку до ошибки',()=>{
 const h=[row('a',0,false),row('a',0),row('b',0,true,{hintUsed:true}),row('c',0,true,{confidence:'unsure'})]
 const state=()=>retention(h).get('intro')
 assert.equal(hintStage(state()),0)
 assert.equal(state().examples.size,0)
 h.push(row('d',1),row('e',2))
 assert.equal(hintStage(state()),1)
 h.push(row('f',3))
 assert.equal(established(state()),false)
 h.push(row('g',5))
 assert.equal(hintStage(state()),2)
 const q=(id,tag)=>({id,ruleTags:[tag],taskNumber:18})
 const pool=[q('one','intro'),q('two','false')]
 assert.equal(recommend(h,pool,+dayDate(20006)).deck[0],pool[1])
 h.push(row('g',7,false))
 assert.equal(hintStage(state()),0)
})
test('После двух разных ошибок проверяем базовый навык с учётом разрешённых мини-тем',()=>{
 const h=[row('a',0,false),row('a',1,false)]
 assert.equal(prerequisite(h),undefined)
 h.push(row('b',1,false))
 assert.equal(prerequisite(h),'Вводные слова')
 const choose=labels=>nextMini(labels,()=>({schedule:{}}),20001,15,[],prerequisite(h))
 assert.equal(choose(['Вводные слова','Союзы']).topic,'Вводные слова')
 assert.equal(choose(['Союзы']).topic,'Союзы')
 h.push(row('c',2))
 assert.equal(prerequisite(h),undefined)
})
test('Сходное правило выделяется после двух других попыток',()=>{
 const h=[row('a',0,false),row('b',1,true,{tags:['b']}),row('c',2,true,{tags:['c']})]
 assert.deepEqual([...distinguish(h)],['false'])
})
test('Вопросы №23–26 следуют по одному исходному тексту, в короткой ленте их нет',()=>{
 const pool=builtIn.filter(q=>q.taskNumber>=23)
 assert.ok(pool.length>0)
 assert.ok(!pool.some(shortCard))
 assert.ok(builtIn.some(q=>q.taskNumber===4&&shortCard(q)))
 assert.ok(!shortCard({taskNumber:17,sentence:'x'.repeat(301)}))
 for(const q of pool.filter(q=>q.taskNumber===23)){
   const a=row(q.id,1,true,{tags:q.ruleTags,task:23})
   const next=recommend([a],pool.filter(x=>x!==q),a.date,[],true,[],{},q).deck[0]
   assert.notEqual(passageId(q),undefined)
   assert.equal(passageId(q),passageId(next))
   assert.notEqual(next.taskNumber,q.taskNumber)
 }
})
test('Сводка Gemini не содержит идентификаторов и ответов, повтор не считается новым заданием',()=>{
 const data=weeklyData([row('secret',0),row('secret',7),row('other',13,false)],20013)
 assert.ok(!data.includes('secret'))
 const s=JSON.parse(data)
 assert.equal(s.проверок,2)
 assert.deepEqual(Object.entries(s).find(([k])=>k.startsWith('№'))[1][18],[0,1,1,1,2,1,0])
 assert.deepEqual(s['повторы без помощи через 3+ дня [верно,всего]'],[1,1])
 assert.equal(weeklyData([],20013),'')
})
test('Полночь не превращает немедленный повтор в отложенное воспроизведение',()=>{
 const date=+new Date(2026,9,10,23,58)
 const h=[row('a',1,true,{date}),row('a',1,true,{date:date+5*60000})]
 assert.equal(retention(h).get('intro').days.size,1)
})
test('Ответ с подсказкой не продвигает интервал и возвращает полную поддержку',()=>{
 const h=[row('a',0),row('b',1),row('c',4)]
 const scheduled=retention(h).get('intro').interval
 h.push(row('d',11,true,{hintUsed:true}))
 const t=retention(h).get('intro')
 assert.deepEqual(t.interval,scheduled)
 assert.equal(hintStage(t),0)
})
test('Несколько правильных ответов подряд в течение дня не завершают тему',()=>{
 const t=retention(Array.from({length:15},(_,i)=>row(String(i),0))).get('intro')
 assert.equal(established(t),false)
 assert.equal(t.interval.level,0)
})
test('Проверка базового навыка соблюдает интервал для мини-тренировок',()=>{
 assert.equal(nextMini(['Союзы'],()=>({schedule:{}}),20000,2,[],'Союзы'),undefined)
})
test('На третьем шаге близкое правило получает преимущество перед другой новой темой',()=>{
 const h=[row('a',0,false),row('b',1,true,{tags:['b'],task:5}),row('c',2,true,{tags:['c'],task:6})]
 const cards=['address','false'].map(tag=>({id:tag,ruleTags:[tag],taskNumber:18}))
 assert.equal(recommend(h,cards,+dayDate(20003)).deck[0],cards[1])
})
test('Связанный текст не отодвигает плановое повторение ударения',()=>{
 const word=builtIn.find(q=>q.stress)
 const q=builtIn.find(q=>q.taskNumber===23)
 const next=builtIn.find(x=>x.taskNumber===24&&passageId(x)===passageId(q))
 const h=[row(word.id,0,true,{task:4,tags:word.ruleTags}),row(q.id,4,true,{task:23,tags:q.ruleTags})]
 assert.equal(recommend(h,[next,word],+dayDate(20004),[],true,[],{},q).deck[0],word)
})
test('Короткая лента сохраняет ударения и включает только компактные варианты',()=>{
 const brief=builtIn.filter(shortCard)
 assert.ok(brief.length>0)
 assert.ok(brief.some(x=>x.taskNumber===17))
 assert.ok(brief.every(x=>!x.paper?.left&&x.taskNumber<21))
 assert.ok(!shortCard({taskNumber:10,paper:{opts:['я'.repeat(155),'а'.repeat(155)]}}))
})

import {pairs,stressPair} from '../engine/contrast.ts'
import {byTag} from '../rules/index.ts'
import {stressPool} from '../engine/stress.ts'
test('Для каждого правила и каждой словарной формы есть два разных примера с вопросом и разбором',()=>{
 for(const [tag,r] of byTag){
   const all=r.task===4?stressPool.filter(q=>q.ruleTags.includes(tag)).map(stressPair):[pairs[tag]]
   assert.ok(all.length,tag)
   for(const p of all){
     assert.ok(p?.length===4&&p.every(v=>v?.trim()),tag)
     assert.notEqual(p[0],p[1],tag)
   }
 }
})
test('Сводка ограничивает темы, выделяет уверенные ошибки и отделяет мини от ЕГЭ',()=>{
 const log=addDrill({},20000,'Союзы',true)
 addDrill(log,20007,'Союзы',false)
 assert.equal(log[20000],undefined)
 const h=[...byTag.keys()].slice(0,14).map((tag,i)=>row(String(i),7,false,{confidence:'sure',mistakes:[{tag,kind:'missing'}]}))
 const data=JSON.parse(weeklyData(h,20007,log))
 assert.equal(Object.keys(data['темы ошибочных ответов']).length,10)
 assert.equal(data.уверенныхОшибок,14)
 assert.equal(data.проверок,14)
 assert.deepEqual(data['мини на устройстве [верно,всего]'].Союзы,[0,1])
 assert.ok(data['возможный рост [№,нужно новых верных подряд,+первичных]'].length)
})
