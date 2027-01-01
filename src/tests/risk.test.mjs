import test from 'node:test'
import assert from 'node:assert/strict'
import {builtIn} from '../engine/storage.ts'
import {taskRisks} from '../engine/risk.ts'

const now=Date.UTC(2026,5,1,12),day=86400000
const cards=n=>builtIn.filter(q=>q.taskNumber===n&&q.key!=='pending')
const answer=(q,i,correct=true)=>({id:q.id,uid:'u'+q.id,task:q.taskNumber,tags:q.ruleTags,
  correct,date:now-1000+i,seconds:20,mistakes:correct?[]:[{kind:'missing',tag:q.ruleTags[0]}]})
const series=(n,outcomes)=>cards(n).slice(0,outcomes.length).map((q,i)=>answer(q,i,outcomes[i]))
const risk=(h,...options)=>taskRisks(h,now,...options).get(12)

test('Пустой профиль нейтрален, общий уровень берётся из других номеров одного профиля',()=>{
 const empty=taskRisks([],now)
 assert.equal(empty.size,26)
 assert.ok([...empty.values()].every(x=>x.risk===.5&&!x.support&&!x.count&&x.seconds>0))
 const first=series(12,[false])
 assert.equal(risk(first).risk,2/3)
 const strong=series(11,Array(16).fill(true)),weak=series(11,Array(16).fill(false))
 assert.ok(risk([...strong,...first]).risk<risk([...weak,...first]).risk)
 assert.deepEqual(risk([...first,...series(4,Array(20).fill(false))]),risk(first))
 assert.deepEqual(risk([]),empty.get(12))
})

test('Первые попытки выбираются до отсечения истории, помощи, показа и смены ключа',()=>{
 const [a,b,c,d,e,f,g]=series(12,[false,false,false,false,false,false,false])
 const repeat=x=>({...x,uid:'retry-'+x.uid,correct:true,mistakes:[],date:now})
 const h=[a,{...b,date:now-90*day},{...c,hintUsed:true},d,e,f,{...g,date:now+1},
   repeat(b),repeat(c),repeat(d),repeat(e),repeat(f),{...b,uid:a.uid,id:g.id,date:now}]
 const logs=[{date:e.date,detail:{kind:'exam',attempt:e,correct:false,keyVersion:'old'}},
   {date:f.date,detail:{kind:'exam',attempt:f,correct:false,assisted:true}}]
 const x=risk(h.reverse(),new Map([[a.id,now],[d.id,d.date-1]]),logs)
 assert.deepEqual(x,risk([a]))
 const pending=builtIn.find(q=>q.key==='pending')
 assert.equal(taskRisks([answer(pending,2)],now).get(pending.taskNumber).count,0)
 assert.equal(risk([{...a,id:'unknown'}]).count,0)
 assert.equal(risk([d],undefined,[{date:d.date-1,detail:{kind:'exposure',id:d.id}}]).count,0)
})

test('Свежие ответы постепенно меняют риск при одинаковом числе ошибок и одинаковых последних десяти',()=>{
 const yes=Array(12).fill(true),no=Array(12).fill(false)
 const up=risk(series(12,[...no,...yes])),down=risk(series(12,[...yes,...no]))
 assert.ok(up.risk<down.risk)
 assert.ok(risk(series(12,[...no,...yes])).risk>risk(series(12,[...yes,...yes])).risk)
 assert.ok(risk(series(12,no).map(a=>({...a,date:a.date-50*day}))).risk<risk(series(12,no)).risk)
 assert.equal(risk(series(12,no).map(a=>({...a,date:a.date-80*day}))).support,false)
 assert.equal(risk(series(12,no)).support,true)
})

test('При пяти допустимых замерах используется медиана, паузы, нули и принудительные ожидания не разгоняют оценку',()=>{
 const h=series(12,Array(8).fill(false))
 const seconds=[15,15,20,25,3000,0,3000,3000]
 const rows=h.map((a,i)=>({...a,seconds:seconds[i],paced:i>=6}))
 assert.equal(risk(rows).seconds,20)
 assert.equal(risk(rows).timed,5)
 assert.equal(risk(rows).support,false)
})

test('Знакомый общий текст не даёт повторной независимой оценки',()=>{
 const a=cards(23)[0],b=cards(24).find(q=>q.paper.body===a.paper.body)
 assert.ok(b)
 assert.equal(taskRisks([answer(a,1),answer(b,2)],now).get(24).count,0)
 assert.equal(taskRisks([answer(b,2)],now,new Map([[a.id,now-1000]])).get(24).count,0)
})

test('Старый ID из журнала сопоставляется с общим ID карточки при смене ключа',()=>{
 const q=builtIn.find(q=>q.id==='sh-61101')
 assert.ok(q&&q.key!=='pending')
 const a=answer(q,1)
 const checks=[{date:a.date,detail:{kind:'exam',attempt:{...a,id:'B8B145-1'},keyVersion:'old'}}]
 assert.equal(taskRisks([a],now,undefined,checks).get(q.taskNumber).count,0)
})

test('Проверка риска сравнивает прогнозы до ответа на общей выборке без повторов и будущих данных',async()=>{
 const {replayRisk}=await import('../../scripts/replay-risk.mjs')
 const h=series(12,Array(11).fill(false))
 const again={...h[0],uid:'again',date:now}
 const result=replayRisk([...h,again])
 assert.equal(result.all.n,11)
 assert.equal(result.established.n,1)
 assert.equal(result.start.n,10)
 assert.equal(result.established.local,0)
 assert.equal(result.established.pooled,0)
 assert.ok(result.established.risk>0)
 assert.equal(result.established.support,1)
 assert.deepEqual(replayRisk(h.slice().reverse()),result)
 assert.equal(replayRisk([h[0]]).all.risk,.25)
 assert.equal(replayRisk([h[0],{...h[1],date:h[0].date}]).all.risk,.25)
 assert.equal(replayRisk([h[0],again],[{date:now,detail:{kind:'exam',attempt:h[0],correct:false,assisted:true}}]).all.risk,null)
})
