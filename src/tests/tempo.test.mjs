import { test } from 'node:test'
import assert from 'node:assert/strict'
import { tempo } from '../engine/tempo.ts'

const minute=60_000
function attempt(index,seconds=10,fields={}) {
  return {
    uid:'u'+index,id:'q'+index,date:index*minute,task:9,seconds,
    correct:true,tags:[],mistakes:[],...fields,
  }
}

test('Темп сравнивается с пятью предыдущими решениями своего номера, равенство относится к обычным',()=>{
  const history=Array.from({length:5},(_,i)=>attempt(i))
  history.push(...Array.from({length:5},(_,i)=>attempt(i+5,2,{task:4})))
  assert.deepEqual(tempo(history,new Set()).pace,{
    fast:{total:0,errors:0},usual:{total:0,errors:0},byTask:{},
  })
  history.push(attempt(10,5,{correct:false}),attempt(11,5,{task:4,correct:false}),
    attempt(12,10),attempt(13,1,{task:4}))
  assert.deepEqual(tempo(history.reverse(),new Set()).pace,{
    fast:{total:2,errors:1},usual:{total:2,errors:1},
    byTask:{
      4:{fast:{total:1,errors:0},usual:{total:1,errors:1}},
      9:{fast:{total:1,errors:1},usual:{total:1,errors:0}},
    },
  })
})

test('Таймер, подсказки, «Не знаю», неверное время и повторы исключены и из базы, и из сравнения',()=>{
  const history=[
    attempt(0,1,{paced:true}),attempt(1,1,{hintUsed:true}),attempt(2,1,{correct:false}),
    attempt(3,1,{id:'q0'}),attempt(4,-1),attempt(5,NaN),
    ...Array.from({length:5},(_,i)=>attempt(i+6)),
    attempt(11,1,{paced:true}),attempt(12,1,{hintUsed:true}),attempt(13,1,{correct:false}),
    attempt(14,1,{id:'q6'}),attempt(15,0,{correct:false}),
  ]
  const {pace}=tempo(history,new Set(['u2','u13']))
  assert.deepEqual(pace.fast,{total:1,errors:1})
  assert.deepEqual(pace.usual,{total:0,errors:0})
})

test('Медиана использует последние десять значений до ответа и усредняет два средних',()=>{
  const history=[2,2,2,2,2,2,2,12,12,12,12,12,6,9].map((s,i)=>attempt(i,s))
  const {pace}=tempo(history,new Set())
  // Для 6 секунд медиана (2+12)/2=7, для 9 секунд уже (6+12)/2=9.
  assert.deepEqual(pace.fast,{total:1,errors:0})
  assert.deepEqual(pace.usual,{total:8,errors:0})
})

test('Пауза от 15 минут разделяет занятия, учитываются только занятия от восьми новых задач',()=>{
  const history=[
    ...Array.from({length:7},(_,i)=>attempt(i)),
    attempt(7,10,{id:'q0'}),
    ...Array.from({length:8},(_,i)=>attempt(21+i)),
    ...Array.from({length:8},(_,i)=>attempt(43+i,10,{task:i<4?9:4,correct:i<4})),
  ]
  // Переход на незнакомый №4 сам по себе может объяснить падение точности.
  assert.deepEqual(tempo(history,new Set()).sessions,{eligible:2,drops:[]})
})

test('Начало спада привязано к первой ошибке второй четвёрки и отсчитывается от начала занятия',()=>{
  const session=[...'+++++---++++----'].map((sign,i)=>attempt(15+2*i,10,{correct:sign==='+'}))
  assert.deepEqual(tempo([attempt(0),...session].reverse(),new Set()).sessions,{
    eligible:1,drops:[{uid:'u29',onset:25*minute,detected:29*minute,minutes:11,afterTasks:5}],
  })
})
