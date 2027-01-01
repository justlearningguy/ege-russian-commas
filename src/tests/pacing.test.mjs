import test from 'node:test'
import assert from 'node:assert/strict'
import {weakNumber,pacing,remaining,checkAction} from '../engine/pacing.ts'
import {builtIn} from '../engine/storage.ts'

const now=Date.UTC(2026,5,1,12),cards=task=>builtIn.filter(q=>q.taskNumber===task&&q.key!=='pending')
const q=cards(12).at(-1)
const history=(right,task=12,n=10)=>cards(task).slice(0,n).map(({id},i)=>({
  id,uid:id,date:now-n+i,task,seconds:30,correct:i<right
}))

test('Для обязательной помощи нужны данные по номеру, единичная ошибка не включает её',()=>{
 const h=history(5)
 assert.equal(weakNumber(h.slice(1),12,now),false)
 assert.equal(weakNumber([...h,...h.map(a=>({...a,uid:a.uid+'again',date:now,correct:true}))].reverse(),12,now),true)
 assert.equal(weakNumber(history(9),12,now),false)
 assert.equal(weakNumber(history(7),12,now),false)
 assert.equal(weakNumber(h,12,now+91*86400000),false)
 assert.equal(weakNumber(h,12,now,new Map([[h[0].id,now-20]])),false)
})
test('масштабируется медиана личного времени без разгона из-за уже назначенного минимума',()=>{
 const grade=right=>{
   const h=history(right)
   h[3].seconds=0;h[5].seconds=1800
   return pacing(h,q,{now}).minimum
 }
 assert.equal(grade(10),0)
 assert.ok(grade(5)>0&&grade(5)<grade(4)&&grade(4)<grade(0))
 assert.ok(grade(0)<=45)
 const paced=history(0,12,20).map((a,i)=>i>=10?{...a,seconds:60,paced:true}:a)
 assert.ok(pacing(paced,q,{now}).minimum<=45)
 assert.equal(pacing(history(1).map(a=>({...a,seconds:700})),q,{now}).minimum,90)
 assert.equal(pacing(history(1,4),cards(4).at(-1),{now}).minimum,3)
 assert.ok(pacing(history(1).map(a=>({...a,seconds:0})),q,{now}).minimum>0)
})
test('повтор, исправление, неподтверждённый ключ и выключенный таймер позволяют отвечать сразу',()=>{
 const h=history(1)
 assert.equal(checkAction(pacing(h,{...q,id:h[5].id},{now}),0),'submit')
 assert.equal(checkAction(pacing(h,{...q,key:'pending'},{now}),0),'submit')
 assert.equal(checkAction(pacing(h,q,{retry:true,now}),0),'submit')
 assert.equal(checkAction(pacing(h,q,{minEnabled:false,now}),0),'submit')
})
test('После минимального активного времени ответ отправляется без подтверждения',()=>{
 assert.equal(remaining(24,23999),1)
 assert.equal(remaining(24,24000),0)
 assert.equal(remaining(24,25000),0)
 const settings=pacing(history(5),q,{now})
 const ready=settings.minimum*1000
 assert.ok(ready>0)
 assert.equal(checkAction(settings,ready-1),'block')
 assert.equal(checkAction(settings,ready),'submit')
})
