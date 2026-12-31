import test from 'node:test'
import assert from 'node:assert/strict'
import { activity,dayNumber,firstAttempts,variantTime } from '../engine/activity.ts'
import { forecast, outlook } from '../engine/forecast.ts'
import { ALL_TASKS } from '../engine/model.ts'
import { paperPool,comparePaper } from '../engine/paper.ts'
import { pack,unpack } from '../sync/codec.ts'

const date = new Date(2026,2,29).getTime()
const row=(task,i,correct=true)=>({task,date:date+i,id:task+'-'+i,uid:crypto.randomUUID(),correct,seconds:10,tags:[],mistakes:[]})

test('№22 — пять ответов, одна карточка в день, повтор после полуночи продлевает серию без дубля',async()=>{
  const q=paperPool.find(q=>q.taskNumber===22)
  const a={...row(22,0),id:q.id,tags:q.ruleTags,...comparePaper(q,'00000')}
  assert.equal(a.mistakes.length,5)
  const b={...a,...comparePaper(q,q.paper.keys[0]),uid:crypto.randomUUID(),date:date+1}
  const history=[{...b,date:date-1,uid:crypto.randomUUID()},a,b,row(22,2)]
  const day=dayNumber(new Date(date))
  const restored=await unpack(await pack(history))
  for(const rows of [history,restored]){
    const daily=activity(rows,day)
    assert.equal(daily.count(day-1),1)
    assert.equal(daily.count(day),2)
    assert.equal(daily.current,2)
  }
  assert.deepEqual(forecast(restored),forecast(history))
})

test('Окна независимы, повтор ошибки не улучшает прогноз, сохраняются прошлые дни',()=>{
  const history=Array.from({length:10},(_,i)=>row(8,i,i>2))
  history.push({...row(8,0),date:date+500},row(1,11))
  const before=forecast(history)
  assert.equal(before[0].primary,0)
  const next=forecast([{...row(8,11),date:new Date(2026,2,30).getTime()},...history])
  assert.deepEqual(next[0],before[0])
  assert.equal(next[1].primary,2)
  assert.equal(next[1].filled,11)
  assert.equal(next[1].secondary,5)
})

test('Шкала первой части, неполная выборка и максимум',()=>{
  assert.deepEqual(forecast([]),[])
  const all=ALL_TASKS.flatMap(n=>Array.from({length:10},(_,i)=>row(n,i)))
  assert.equal(forecast(all.slice(0,5))[0].secondary,3)
  assert.equal(forecast(all.filter(a=>a.task!==22))[0].secondary,52)
  assert.deepEqual(forecast(all)[0],{day:dayNumber(new Date(date)),primary:28,secondary:55,filled:260})
})

test('Порог 80% для каждого номера с учётом фактического числа карточек',()=>{
  const answers=Array.from({length:10},(_,i)=>row(16,i,i!==0&&i<8))
  assert.equal(forecast(answers.slice(0,5))[0].primary,1)
  assert.equal(forecast(answers)[0].primary,0)
  assert.equal(forecast([...answers,row(16,10)])[0].primary,1)
  assert.equal(forecast([...answers,...answers.map(a=>({...a,task:17,id:'17'+a.id}))])[0].secondary,0)
})

for(const task of [8,22]) test('№'+task+' — частичный балл за одну или две ошибки в первом ответе',async()=>{
  const q=paperPool.find(q=>q.taskNumber===task)
  const key=q.paper.keys[0]
  const history=[2,1,1,0,0,0].map((points,i)=>{
    const draft=key.split('').map((d,j)=>j<i?String(Number(d)%9+1):d).join('')
    const a={...row(task,i),tags:q.ruleTags,...comparePaper(q,draft)}
    const others=[row(task,10),row(task,11),row(task,12),row(task,13,false)]
    assert.equal(forecast([...others,a])[0].primary,points===2?2:0)
    return a
  })
  history.push({...row(task,1),date:date+100})
  assert.equal(forecast(history)[0].primary,0)
  const full=[row(task,10),row(task,11),row(task,12)]
  assert.equal(forecast([...full,history[1],history[2]])[0].primary,2)
  assert.equal(forecast([...full,history[1],history[3]])[0].primary,0)
  assert.deepEqual(forecast(await unpack(await pack(history))),forecast(history))
})

for(const task of ALL_TASKS)test('№'+task+' — зачёт с пятой карточки, полная выборка с десятой',()=>{
  const rows=Array.from({length:10},(_,i)=>row(task,i,i!==4))
  const max=task===8||task===22?2:1
  for(let n=1;n<=10;n++){
    const h=rows.slice(0,n)
    h.push(row(task,0))
    assert.equal(forecast(h)[0].primary,n<5?0:max)
    assert.equal(outlook(h).incomplete.includes(task),n<10)
  }
})

test('Профиль и прогноз сохраняют первый ответ при синхронизации вне порядка',()=>{
  const rows=Array.from({length:50},(_,i)=>row(9,i,i!==1))
  const retry={...row(9,55),id:rows[1].id}
  const mixed=[retry,...rows.slice().reverse()]
  assert.deepEqual(firstAttempts(mixed,50),rows)
  assert.deepEqual(forecast(mixed),forecast(rows))
  assert.deepEqual(outlook(mixed),outlook(rows))
  const hits=()=>firstAttempts(mixed,50).filter(a=>a.correct).length
  mixed.push(row(9,60))
  assert.equal(hits(),49)
  mixed.push(row(9,61))
  assert.equal(hits(),50)
  assert.equal(mixed[0],retry)
})

test('Время варианта складывает средние первых попыток по 10 последним разным заданиям каждого номера',()=>{
  const rows=Array.from({length:26},(_,i)=>({id:String(i+1),task:i+1,date:i,seconds:60}))
  rows[3].seconds=999
  for(let i=0;i<10;i++)rows.push({...rows[3],id:"новое-"+i,date:30+i,seconds:i===9?120:60,correct:i!==9})
  rows.push({...rows[1],id:"другое",date:50,seconds:120})
  rows.push({...rows[3],date:52,seconds:1},{...rows[35],date:53,seconds:2,correct:true})
  assert.deepEqual(variantTime(rows.reverse()),{covered:26,seconds:1860})
})
test('Ноль секунд учитывается, без данных по всем номерам итог не показывается',()=>{
  assert.deepEqual(variantTime([]),{covered:0})
  assert.deepEqual(variantTime([{id:"a",task:1,seconds:60},{id:"a",task:1,seconds:15},{id:"b",task:2,seconds:0},
    {id:"c",task:3,seconds:NaN},{id:"d",task:27,seconds:100}]),{covered:2})
})
test('Только для №4 среднее время одного слова умножается на пять',()=>{
  const rows=Array.from({length:26},(_,i)=>({id:String(i+1),task:i+1,date:i,seconds:10}))
  rows[3].seconds=4
  rows.push({id:'второе слово',task:4,date:27,seconds:8})
  assert.deepEqual(variantTime(rows),{covered:26,seconds:280})
})
