import test from 'node:test'
import assert from 'node:assert/strict'
import { activity,dayNumber } from '../engine/activity.ts'
import { forecast } from '../engine/forecast.ts'
import { ALL_TASKS } from '../engine/model.ts'
import { paperPool,comparePaper } from '../engine/paper.ts'
import { pack,unpack } from '../sync/codec.ts'

const date = new Date(2026,2,29).getTime()
const row=(task,i,correct=true)=>({task,date:date+i,id:task+'-'+i,uid:crypto.randomUUID(),correct,seconds:10,tags:[],mistakes:[]})

test('№22 — пять ответов, одна карточка в день, повтор после полуночи учитывается снова',async()=>{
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
  const history=Array.from({length:10},(_,i)=>row(8,i,i>0))
  history.push({...row(8,0),date:date+500},row(1,11))
  const before=forecast(history)
  assert.equal(before[0].primary,1.9)
  const next=forecast([{...row(8,11),date:new Date(2026,2,30).getTime()},...history])
  assert.deepEqual(next[0],before[0])
  assert.equal(next[1].primary,2.1)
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
