import {test} from 'node:test'
import assert from 'node:assert/strict'
import {builtIn} from '../engine/storage.ts'
import {evidence} from '../engine/evidence.ts'
import {quietPlan} from '../engine/quiet.ts'
import {noteRows} from '../engine/wordMemory.ts'
import {positionTopics} from '../engine/learning.ts'

const day=86400000,base=Date.UTC(2026,0,1)
const bank=new Map(builtIn.map(q=>[q.id,q]))
const task=builtIn.filter(q=>q.taskNumber===5)
const tag=task[0].ruleTags[0],cards=task.filter(q=>q.ruleTags.includes(tag))
const answer=(q,i,correct=true)=>({uid:q.id+i,date:base+i*day,task:q.taskNumber,id:q.id,
  correct,mistakes:correct?[]:[{tag:q.ruleTags[0],kind:'missing'}],tags:q.ruleTags,seconds:60})
const exam=(a,i)=>({uid:'log'+i,date:a.date,detail:{kind:'exam',attempt:a,pending:false,
  correct:a.correct,unknown:false,assisted:false,choice:{algorithm:'balanced-v4',kind:'new'}}})
const selection=log=>Object.assign(log.detail.choice,{kind:'delayed',target:tag})
const h=[answer(cards[0],0,false),answer(cards[1],1)]
const plan=(history,i,checks=[],exposures)=>quietPlan(history,checks,bank,base+i*day,exposures)

test('Без журнала лента защищает паузу, учитывает обе границы и не создаёт повторного назначения',()=>{
  assert.equal(plan(h,7.99).protected.has(tag),true)
  assert.equal(plan(h,7.99).due.size,0)
  for(const i of [8,15])assert.equal(plan(h,i).due.get(tag),h[1].date)
  assert.equal(plan(h,15.01).protected.has(tag),false)
  assert.equal(plan(h,15.01).waiting.has(tag),true)
  const done=plan([...h,answer(cards[2],8)],9)
  assert.equal(done.waiting.has(tag)||done.protected.has(tag),false)
  assert.equal(plan([...h,answer(cards[2],16)],23).due.get(tag),base+16*day)
})
test('Контакт во время паузы прерывает её, даже когда тот же фрагмент уже видели до отработки',()=>{
  const expose=i=>({date:base+i*day,detail:{kind:'exposure',id:cards[3].id}})
  for(const event of [expose(5),{date:base+day*3,detail:{kind:'review',attemptUid:h[0].uid}},
    {date:base+day*3,detail:{kind:'correction',attempt:h[0]}}]){
    const broken=plan(h,8,[expose(-1),event])
    assert.ok(broken.waiting.has(tag))
    assert.equal(broken.protected.has(tag),false)
    assert.equal(broken.due.size,0)
  }
  assert.equal(plan(h,8,[expose(9)]).due.get(tag),h[1].date)
  assert.ok(plan(h,8,[],new Map([[cards[3].id,base+day*3]])).waiting.has(tag))
})
test('Успех на новом материале начинает новый срок, а повтор, подсказка и сомнение его не начинают',()=>{
  const early=answer(cards[2],5)
  assert.equal(plan([...h,early],8).due.size,0)
  assert.equal(plan([...h,early],12).due.get(tag),early.date)
  for(const contact of [answer(cards[0],5),{...early,hintUsed:true},{...early,confidence:'unsure'}])
    assert.ok(plan([...h,contact],12).waiting.has(tag))
  const assisted=exam(early,3)
  assisted.detail.assisted=true
  assert.ok(plan([...h,early],12,[assisted]).waiting.has(tag))
  assert.equal(plan([...h,answer(cards[2],6,false)],12).protected.has(tag),false)
})
test('Слово в незаполненной позиции прерывает паузу, но не подтверждает знание буквы',()=>{
  const q=builtIn.find(q=>q.taskNumber===9),first=noteRows(q).flat()[0]
  const twins=[0,1,2].map(i=>({...q,id:'twin'+i}))
  const attempts=twins.map((q,i)=>({...answer(q,i),notes:[i?first.expected:first.expected==='а'?'о':'а']}))
  const t=positionTopics(q)[0]
  const plan=rows=>quietPlan(rows,[],new Map(twins.map(q=>[q.id,q])),base+day*8)
  assert.ok(plan(attempts.slice(0,2)).due.has(t))
  attempts[2].notes=[]
  assert.ok(plan(attempts).waiting.has(t))
})
test('Одна метка засчитывается один раз за всё учтённое время, повтор журнала не удваивает секунды',()=>{
  const attempts=[...h,answer(cards[2],8), answer(cards[3],9,false),answer(cards[4],10),answer(cards[5],17)]
  const logs=attempts.map(exam)
  selection(logs[2]); selection(logs[5])
  const quiz={date:base+day*2,uid:'mini',detail:{kind:'quiz',seconds:240}}
  const result=evidence(attempts,[...logs,quiz,quiz],base+day*18).delayed
  assert.equal(result.total,2)
  assert.equal(result.distinct,1)
  assert.equal(result.activeSeconds,600)
  assert.equal(result.perHour,6)
  assert.equal(result.coverage,1)
  assert.equal(evidence(attempts,logs.slice(0,3),base+day*18).delayed.perHour,null)
})
test('Неполный журнал и ранний повтор не становятся подтверждением, новая отработка начинает цикл',()=>{
  const attempts=[...h,answer(cards[2],5),answer(cards[3],9)]
  const logs=attempts.map(exam)
  selection(logs[3])
  const early=evidence(attempts,logs,base+day*20).delayed
  assert.equal(early.total,0)
  assert.equal(early.perHour,null)
  const end=answer(cards[4],16),last=exam(end,4)
  selection(last)
  const valid=evidence([...attempts,end],[...logs,last],base+day*20).delayed
  assert.equal(valid.total,1)
  assert.equal(valid.correct,1)
  const missing=evidence([...attempts,end],[...logs.slice(0,3),last],base+day*20).delayed
  assert.equal(missing.total,0)
  assert.equal(missing.unverified,1)
  assert.equal(missing.perHour,null)
})
test('Сам показ мини-темы и добровольная словарная проверка прерывают паузу',()=>{
 for(const kind of ['skillShown','quiz']){
   const log={date:base+day*3,detail:{kind,topic:'Паронимы'}}
   assert.ok(plan(h,8,[log]).waiting.has(tag))
 }
 const q=builtIn.find(q=>q.taskNumber===9),first=noteRows(q).flat()[0]
 const twins=[0,1].map(i=>({...q,id:'twin'+i}))
 const attempts=twins.map((q,i)=>({...answer(q,i),notes:[i?first.expected:first.expected==='а'?'о':'а']}))
 for(const detail of [{kind:'skillShown',word:first.word,pos:first.pos},{kind:'vocabulary',card:first}]){
  const r=quietPlan(attempts,[{date:base+day*5,detail}],new Map(twins.map(q=>[q.id,q])),base+day*8)
  assert.ok(r.waiting.has(positionTopics(q)[0]))
 }
})
test('Старое назначение проверки не зачисляет новую отработку при смене времени',()=>{
 const attempts=[...h,answer(cards[2],4),answer(cards[3],12)]
 const logs=attempts.map(exam)
 selection(logs[3])
 logs[3].detail.choice.trainingAt=h[1].date
 assert.equal(evidence(attempts,logs,base+day*15).delayed.total,0)
})
test('Отработка до включения v4 не превращается в успех за одну минуту нового режима',()=>{
 const attempts=[...h,answer(cards[2],8)]
 const logs=attempts.map(exam)
 for(const log of logs.slice(0,2))log.detail.choice.algorithm='transfer-v3'
 selection(logs[2])
 const result=evidence(attempts,logs,base+day*10).delayed
 assert.equal(result.total,1)
 assert.equal(result.correct,1)
 assert.equal(result.verified,0)
 assert.equal(result.perHour,null)
})
