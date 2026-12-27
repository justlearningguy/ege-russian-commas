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
  assert.deepEqual(grade(q,missed,12).schedule[id],{level:0,due:13,pace:-2})
  const retry=generate({...missed,last:undefined},12)
  assert.equal(retry.target,q.target)
})

import { pronounGap } from '../engine/pronouns.ts'
import { makeDeck } from '../engine/training.ts'

test('Авто — приоритет ошибок и наступивших повторов, пауза до срока',()=>{
  const schedule=Object.fromEntries(words.map(w=>[w.id,{level:1,due:13}]))
  const memory={schedule}
  assert.equal(pronounGap(memory,12),Infinity)
  assert.ok(Number.isFinite(pronounGap(memory,13)))
  const id=words[0].id
  delete schedule[id]
  const newGap=pronounGap(memory,12)
  assert.ok(newGap>pronounGap({schedule:{}},12))
  schedule[id]={level:1,due:12}
  const dueGap=pronounGap(memory,12)
  assert.ok(dueGap<newGap)
  schedule[id]={level:-1,due:12}
  assert.ok(pronounGap(memory,12)<dueGap)
  const q=generate(memory,12,words[0].group,true)
  assert.equal(q.target,words[0].group)
  q.picks=correct(q)
  assert.deepEqual(q.picks.map(i=>q.items[i].id),[id])
  assert.equal(pronounGap(grade(q,memory,12),12),Infinity)
})

test('Отдельный режим доступен при пустой очереди и не берёт задания ЕГЭ',()=>{
  const schedule=Object.fromEntries(words.map(w=>[w.id,{level:1,due:13}]))
  const q=generate({schedule},12)
  assert.equal(q.items.length,10)
  assert.ok(correct(q).length)
  assert.deepEqual(makeDeck([{taskNumber:4,id:'test'}],'pronouns','',{history:[],saved:[]}),[])
})

import { searchPronouns } from '../rules/pronouns.ts'
test('Справочник содержит девять разрядов и все формы из тренажёра',()=>{
  assert.equal(searchPronouns('').length,9)
  for(const w of words){
    const found=searchPronouns(w.word)
    assert.ok(found.some(g=>g.title.toLowerCase().slice(0,7)===w.group.slice(0,7)&&g.list.includes(w.word.toLowerCase())),w.word)
  }
  assert.deepEqual(searchPronouns('  ЕЕ ').map(g=>g.title),['Личные','Притяжательные'])
  assert.deepEqual(searchPronouns('Кто?').slice(0,2).map(g=>g.title),['Вопросительные','Относительные'])
})

test('Авто оставляет между местоимениями не меньше 12 карточек даже при ошибках',()=>{
  const scheduled=(level,due)=>({schedule:Object.fromEntries(words.map(w=>[w.id,{level,due}]))})
  assert.equal(pronounGap(scheduled(-1,1),1),12)
  assert.equal(pronounGap(scheduled(1,1),1),14)
  assert.equal(pronounGap(scheduled(1,2),1),Infinity)
  assert.ok(pronounGap({schedule:{}},1)>=20)
})
