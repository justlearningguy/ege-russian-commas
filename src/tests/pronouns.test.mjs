import test from 'node:test'
import assert from 'node:assert/strict'
import { generate,grade,matches,words } from '../engine/pronouns.ts'

const correct=q=>q.items.flatMap((w,i)=>w.group===q.target?[i]:[])
test('Девять разрядов, десять вариантов, меняющаяся цель и точное совпадение',()=>{
  assert.equal(new Set(words.map(w=>w.group)).size,9)
  let memory={schedule:{}}
  const sizes=new Set()
  const groups=new Set()
  for(let i=0;i<250;i++){
    const q=generate(memory,1)
    assert.notEqual(q.target,memory.last)
    groups.add(q.target)
    assert.equal(q.items.length,10)
    assert.equal(new Set(q.items.map(w=>w.id)).size,10)
    q.picks=correct(q)
    assert.ok(q.picks.length>0 && q.picks.length<10)
    sizes.add(q.picks.length)
    assert.ok(q.items.every((_,j)=>matches(q,j)))
    const extra=q.items.findIndex(w=>w.group!==q.target)
    assert.equal(matches({...q,picks:[...q.picks,extra]},extra),false)
    assert.equal(matches({...q,picks:[]},q.picks[0]),false)
    memory=grade(q,memory,1)
  }
  assert.equal(groups.size,9)
  assert.ok(sizes.size>1)
})

test('Интервалы слова, досрочное повторение, сброс после ошибки и отдельный прогресс',()=>{
  const empty={schedule:{}}
  const q=generate(empty,10)
  q.picks=correct(q)
  const id=q.items[q.picks[0]].id
  const first=grade(q,empty,10)
  assert.deepEqual(empty,{schedule:{}})
  assert.deepEqual(first.schedule[id],{level:0,due:11})
  assert.equal(Object.keys(first.schedule).length,q.picks.length)
  assert.deepEqual(grade(q,first,10),first)
  const second=grade(q,first,11)
  assert.deepEqual(second.schedule[id],{level:1,due:14})
  const missed=grade({...q,picks:[]},second,12)
  assert.equal(missed.schedule[id].level,-1)
  assert.deepEqual(grade(q,missed,12).schedule[id],{level:0,due:13})
  const retry=generate({...missed,last:undefined},12)
  assert.equal(retry.target,q.target)
})
