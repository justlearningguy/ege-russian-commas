import test from 'node:test'
import assert from 'node:assert/strict'
import {weakNumber,pacing,remaining,reviewAnswer,checkAction} from '../engine/pacing.ts'

const q={id:'new',taskNumber:12,key:'reshu'}
const history=(right,task=12)=>Array.from({length:10},(_,i)=>({
  id:'q'+i,date:i,task,seconds:30,correct:i<right
}))

test('слабый номер — последние десять первых попыток номера, независимо от порядка и повторов',()=>{
  const h=history(7)
  assert.equal(weakNumber(h.slice(1),12),false)
  assert.equal(weakNumber([...h,...history(10,11),...h.map(a=>({...a,date:a.date+20,correct:true}))].reverse(),12),true)
  assert.equal(weakNumber(history(8),12),false)
  assert.equal(weakNumber([{...h[9],id:'old',date:-1},...history(8)],12),false)
})
test('масштабируется медиана личного времени без разгона из-за уже назначенного минимума',()=>{
  for(const [right,minimum] of [[10,0],[8,0],[7,24],[6,30],[5,36],[4,45],[0,45]]){
    const h=history(right)
    h[3].seconds=0;h[5].seconds=1800
    assert.deepEqual(pacing(h,q),{minimum,recheck:right<8})
  }
  const paced=history(1).map(a=>({...a,id:'after'+a.id,date:a.date+20,seconds:60,paced:true}))
  assert.equal(pacing([...history(1),...paced],q).minimum,45)
  assert.equal(pacing(history(1).map(a=>({...a,seconds:700})),q).minimum,90)
  assert.equal(pacing(history(1,4),{...q,taskNumber:4}).minimum,3)
  assert.ok(pacing(history(7).map(a=>({...a,seconds:0})),q).minimum>0)
})
test('повтор, исправление, неподтверждённый ключ и отдельные переключатели',()=>{
  const h=history(7)
  const off={minimum:0,recheck:false}
  assert.deepEqual(pacing(h,{...q,id:h[5].id}),off)
  assert.deepEqual(pacing(h,{...q,key:'pending'}),off)
  assert.deepEqual(pacing(h,q,{retry:true}),off)
  assert.deepEqual(pacing(h,q,{minEnabled:false}),{minimum:0,recheck:true})
  assert.deepEqual(pacing(h,q,{recheckEnabled:false}),{minimum:24,recheck:false})
})
test('используется только активное время, отправка «Не знаю» тоже ждёт, без автопроверки',()=>{
  assert.equal(remaining(24,23999),1)
  assert.equal(remaining(24,24000),0)
  assert.equal(remaining(24,25000),0)
  const settings=pacing(history(7),q)
  for(const unknown of [true,false])assert.equal(checkAction(settings,23999,unknown,false,false),'block')
  assert.equal(checkAction(settings,24000,true,false,false),'submit')
  assert.equal(checkAction(settings,24000,false,false,false),'review')
  assert.equal(checkAction(settings,24000,false,true,false),'block')
  assert.equal(checkAction(settings,24000,false,false,true),'block')
  assert.equal(checkAction(settings,24000,false,true,true),'submit')
})
test('на перепроверке только свой ответ, без подсказок и подмены ключом',()=>{
  const wrong={answers:[1]}
  assert.equal(reviewAnswer({...wrong,paper:{}},[],'345'),'345')
  assert.equal(reviewAnswer({...wrong,grammar:{}},[],'лучше'),'лучше')
  assert.equal(reviewAnswer({...wrong,stress:{},sentence:'торты'},[4]),'тортЫ')
  assert.equal(reviewAnswer({...wrong,choices:['а','б','в']},[3,2]),'2, 3')
  assert.equal(reviewAnswer({...wrong,sentence:'я знаю что'},[2]),'я знаю, что')
  assert.equal(reviewAnswer({...wrong,sentence:'я знаю что'},[]),'я знаю что')
})
