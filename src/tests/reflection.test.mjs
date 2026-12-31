import test from 'node:test'
import assert from 'node:assert/strict'
import {paperPool} from '../engine/paper.ts'
import {classifications,diagnosis,summaryOfCauses,toggleCause} from '../engine/reflection.ts'
import {payload} from '../engine/gemini.ts'
import {question,chatRequest} from '../engine/chat.ts'
const q=paperPool.find(q=>q.taskNumber===9)
test('В отчёт попадают только личные метки известных ошибок, повторный импорт не затирает выбор',()=>{
  const history=[{uid:'a',correct:false},{uid:'b',correct:true},{uid:'c',correct:false},{uid:'d',correct:false}]
  const labels=classifications(history,{a:'transfer',b:'rule',c:'invalid',other:'rule',d:'transfer'},{a:'rule'})
  assert.deepEqual(labels,{a:'rule',d:'transfer'})
  assert.deepEqual(summaryOfCauses(history,labels),{rule:1,transfer:1})
  assert.deepEqual(classifications(history,null),{})
})
test('Повторное нажатие снимает только выбранную причину, последнюю можно убрать',()=>{
  const both=toggleCause({a:'rule',b:'other'},'a','rush')
  assert.deepEqual(both,{a:['rule','rush'],b:'other'})
  const one=toggleCause(both,'a','rule')
  assert.deepEqual(one,{a:'rush',b:'other'})
  assert.deepEqual(toggleCause(one,'a','rush'),{b:'other'})
})
test('При переносе JSON сохраняются все причины ошибки, каждая считается один раз, местные метки приоритетны',()=>{
  const history=[{uid:'a',correct:false},{uid:'b',correct:false},{uid:'c',correct:true},{uid:'d',correct:false}]
  const exported=classifications(history,{
    a:['transfer','rush','transfer','invalid',null],b:'rush',c:['rule','guess'],d:['invalid'],e:['transfer']
  })
  const imported=classifications(history,JSON.parse(JSON.stringify(exported)))
  assert.deepEqual(imported,{a:['transfer','rush'],b:'rush'})
  assert.deepEqual(summaryOfCauses(history,imported),{transfer:1,rush:2})
  assert.deepEqual(classifications(history,{a:'guess',b:['guess','rule']},imported),imported)
})
test('В чат с разбором передаются все отмеченные учеником причины',()=>{
  const {context}=diagnosis(q,'Условие','123',[],'правило',['transfer','rush'],[])
  const data=JSON.parse(context)
  assert.match(data.метка,/Ошибка переноса/)
  assert.match(data.метка,/Поторопился/)
})
test('ИИ разбирает первую ошибку с черновиком, даже если исправление верное. Пояснение ученика отправляется только через чат',()=>{
  const attachment=diagnosis(q,'Условие','123',[],'правило','transfer',[{word:'винегрет',entered:'и',expected:'е',correct:false}])
  const pending={messages:[{role:'user',text:'прошлое'}],pending:attachment}
  const {context,messages}=chatRequest(question(pending,'Я сверял только первые два слова'))
  assert.deepEqual(messages,[{role:'user',text:'Я сверял только первые два слова'}])
  const data=JSON.parse(context)
  assert.equal(data.верно,false)
  assert.equal(data.ответ,'123')
  assert.match(data.метка,/перенос/i)
  assert.equal(data.черновик[0].слово,'винегрет')
  const prompt=payload(context,messages).systemInstruction.parts[0].text
  assert.match(prompt,/гипотез/i)
  assert.match(prompt,/уточняющий вопрос/i)
  assert.doesNotMatch(payload('',messages).systemInstruction.parts[0].text,/гипотез/i)
})

test('Верный полный черновик с неверными цифрами позволяет заметить расхождение без автоматического назначения причины',async()=>{
  const {transferMismatch}=await import('../engine/reflection.ts')
  const {noteRows}=await import('../engine/wordMemory.ts')
  const notes=noteRows(q).flat().map(x=>x.expected)
  const wrong=q.paper.keys[0]==='1'?'2':'1'
  assert.equal(transferMismatch(q,notes,wrong),true)
  assert.equal(transferMismatch(q,notes,''),false)
  assert.equal(transferMismatch(q,notes,q.paper.keys[0]),false)
  assert.equal(transferMismatch(q,notes.slice(1),wrong),false)
  assert.equal(transferMismatch(q,['ю',...notes.slice(1)],wrong),false)
})
