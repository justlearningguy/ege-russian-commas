import test from 'node:test'
import assert from 'node:assert/strict'
import {answer,chatRequest,question,readChat,saveChat} from '../engine/chat.ts'

const first={label:'Задание №17',context:'Причастный оборот, верно'}
const second={label:'Задание №17',context:'Деепричастный оборот, ошибка'}

function storage(t) {
  const data=new Map()
  const original=Object.getOwnPropertyDescriptor(globalThis,'localStorage')
  globalThis.localStorage={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)}
  t.after(()=>{
    if(original) Object.defineProperty(globalThis,'localStorage',original)
    else delete globalThis.localStorage
  })
}

test('Без задания можно начать разговор с общего вопроса',()=>{
  assert.deepEqual(chatRequest(question({messages:[]},'Что такое омонимы?')),{
    context:'',messages:[{role:'user',text:'Что такое омонимы?'}]
  })
})

test('Две попытки №17 разделены в запросе, но обе видны в переписке',()=>{
  let state=question({messages:[],pending:first},'У меня верно?')
  state=answer({...state,pending:second},'Верно')
  assert.deepEqual(state.pending,second)
  assert.deepEqual(state.active,first)
  state=question(state,'Где ошибка?')
  assert.equal(state.pending,undefined)
  assert.deepEqual(state.active,second)
  state=question(answer(state,'В конце оборота'),'Почему?')
  assert.deepEqual(state.messages.map(m=>m.label),[first.label,undefined,second.label,undefined,undefined])
  assert.deepEqual(chatRequest(state),{context:second.context,messages:[
    {role:'user',text:'Где ошибка?'},{role:'model',text:'В конце оборота'},{role:'user',text:'Почему?'}
  ]})
})

test('Повтор после перезагрузки не дублирует вопрос и не отправляет новое вложение',t=>{
  storage(t)
  const state={...question({messages:[],pending:first},'Почему?'),pending:second}
  assert.equal(saveChat(state,'student'),true)
  const restored=readChat('student')
  assert.deepEqual(restored,state)
  assert.deepEqual(chatRequest(restored),{context:first.context,messages:[{role:'user',text:'Почему?'}]})
  assert.deepEqual(chatRequest(restored),chatRequest(state))
  assert.equal(restored.messages.length,1)
})

test('После 100 сообщений контекст остаётся, в запрос попадают последние пять реплик',t=>{
  storage(t)
  let state={messages:[],pending:first}
  for(let i=1;i<=51;i++) state=answer(question(state,'В'+i),'О'+i)
  assert.equal(state.messages.length,100)
  saveChat(state)
  const restored=readChat()
  assert.equal(restored.messages.length,100)
  assert.equal(restored.messages[0].text,'В2')
  assert.deepEqual(chatRequest(question(restored,'В52')),{context:first.context,messages:[
    {role:'user',text:'В50'},{role:'model',text:'О50'},
    {role:'user',text:'В51'},{role:'model',text:'О51'},{role:'user',text:'В52'}
  ]})
})

test('Локальный профиль и разные аккаунты хранят переписку раздельно',t=>{
  storage(t)
  saveChat({messages:[],pending:first})
  saveChat({messages:[],pending:second},'local')
  assert.deepEqual(readChat().pending,first)
  assert.deepEqual(readChat('local').pending,second)
  assert.deepEqual(readChat('other'),{messages:[]})
})

test('Повреждённый диалог не попадает в запрос, сбой записи возвращает false',t=>{
  storage(t)
  for(const value of ['{','{"messages":{}}','{"messages":[null]}','{"messages":[{"role":"system","text":"!"}]}',
    '{"messages":[],"pending":{},"active":{"context":42}}']){
    localStorage.getItem=()=>value
    const restored=readChat()
    assert.equal(restored.pending,undefined)
    assert.deepEqual(chatRequest(restored),{context:'',messages:[]})
  }
  localStorage.setItem=()=>{throw Error('QuotaExceededError')}
  assert.equal(saveChat({messages:[]}),false)
})

test('Повторный переход из того же разбора сохраняет предыдущий вопрос и ответ',()=>{
  let chat=question({messages:[],pending:first},'Почему верно?')
  chat=answer(chat,'Оборот стоит после существительного.')
  const next=question({...chat,pending:{...first}},'Покажи ещё пример')
  assert.equal(next.pending,undefined)
  assert.deepEqual(chatRequest(next),{context:first.context,messages:[
    {role:'user',text:'Почему верно?'},
    {role:'model',text:'Оборот стоит после существительного.'},
    {role:'user',text:'Покажи ещё пример'}
  ]})
})

test('Новый вопрос после сбоя не отправляет неотвеченный вопрос или ответ без вопроса',()=>{
  let chat=question({messages:[],pending:first},'Первый вопрос')
  chat=answer(chat,'Первый ответ')
  chat=answer(question(chat,'Второй вопрос'),'Второй ответ')
  chat=question(chat,'Сбой сети')
  const next=question(chat,'Новый вопрос')
  assert.deepEqual(chatRequest(next),{context:first.context,messages:[
    {role:'user',text:'Второй вопрос'}, {role:'model',text:'Второй ответ'},
    {role:'user',text:'Новый вопрос'}
  ]})
  assert.equal(next.messages.length,6)
})

test('Поздний ответ из другой вкладки не попадает к новому заданию',()=>{
  const old=question({messages:[],pending:first},'Почему?')
  const next=question({...old,pending:second},'Почему?')
  assert.deepEqual(answer(next,'Ответ про первое задание',old.requestId),next)
})
