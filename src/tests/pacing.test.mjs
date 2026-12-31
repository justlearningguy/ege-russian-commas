import test from 'node:test'
import assert from 'node:assert/strict'
import {weakNumber,pacing,remaining,checkAction} from '../engine/pacing.ts'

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
    assert.equal(pacing(h,q).minimum,minimum)
  }
  const paced=history(1).map(a=>({...a,id:'after'+a.id,date:a.date+20,seconds:60,paced:true}))
  assert.equal(pacing([...history(1),...paced],q).minimum,45)
  assert.equal(pacing(history(1).map(a=>({...a,seconds:700})),q).minimum,90)
  assert.equal(pacing(history(1,4),{...q,taskNumber:4}).minimum,3)
  assert.ok(pacing(history(7).map(a=>({...a,seconds:0})),q).minimum>0)
})
test('повтор, исправление, неподтверждённый ключ и выключенный таймер позволяют отвечать сразу',()=>{
  const h=history(7)
  assert.equal(checkAction(pacing(h,{...q,id:h[5].id}),0),'submit')
  assert.equal(checkAction(pacing(h,{...q,key:'pending'}),0),'submit')
  assert.equal(checkAction(pacing(h,q,{retry:true}),0),'submit')
  assert.equal(checkAction(pacing(h,q,{minEnabled:false}),0),'submit')
})
test('при 7 верных из 10 нажатие после 24 секунд активного времени отправляет ответ без подтверждения',()=>{
  assert.equal(remaining(24,23999),1)
  assert.equal(remaining(24,24000),0)
  assert.equal(remaining(24,25000),0)
  const settings=pacing(history(7),q)
  assert.equal(checkAction(settings,23999),'block')
  assert.equal(checkAction(settings,24000),'submit')
})
