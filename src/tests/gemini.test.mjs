import test from 'node:test'
import assert from 'node:assert/strict'
import {builtIn} from '../engine/storage.ts'
import {contextFor,GeminiSession,payload} from '../engine/gemini.ts'

test('Gemini получает текущую карточку и максимум пять реплик',()=>{
  for(const q of builtIn){
    const data=JSON.parse(contextFor(q,'Условие','',[],''))
    assert.equal(data.номер,q.taskNumber)
    assert.ok(data.ключ&&data.разбор.trim(),q.id)
    assert.equal(data.history,undefined)
    assert.equal(data.reference,undefined)
  }
  const body=payload('Задание',Array.from({length:11},(_,i)=>({role:i%2?'model':'user',text:String(i)})))
  assert.equal(body.contents.length,5)
  assert.equal(body.contents[0].parts.at(-1).text,'6')
  assert.equal(body.contents.at(-1).parts[0].text,'10')
})
test('Самостоятельный вопрос без задания получает полный ответ репетитора',async t=>{
  const session=new GeminiSession()
  const calls=[]
  t.mock.method(globalThis,'fetch',async(_url,opts)=>{
    calls.push(JSON.parse(opts.body))
    return Response.json({candidates:[{content:{parts:[{text:'OK'}]}}]})
  })
  await session.connect(crypto.randomUUID(),new AbortController())
  const question='Когда перед «как» нужна запятая?'
  await session.send('',[{role:'user',text:question}],new AbortController())
  const [check,body]=calls
  assert.equal(check.generationConfig.maxOutputTokens,24)
  assert.equal(check.systemInstruction,undefined)
  assert.ok(body.generationConfig.maxOutputTokens>24)
  assert.match(body.systemInstruction.parts[0].text,/русскому языку/)
  assert.deepEqual(body.contents,[{role:'user',parts:[{text:question}]}])
})
test('Прикреплённое задание допускает отдельный вопрос и возврат к той же попытке',()=>{
  const context='{"номер":17,"верно":true}'
  const messages=[
    {role:'user',text:'Не по заданию. Что такое омонимы?'},
    {role:'model',text:'Слова с одинаковым написанием и звучанием, но разными значениями.'},
    {role:'user',text:'А в задании почему я ответил верно?'}
  ]
  const body=payload(context,messages)
  assert.match(body.systemInstruction.parts[0].text,/не по заданию/i)
  assert.match(body.contents[0].parts[0].text,/"номер":17,"верно":true/)
  assert.deepEqual(body.contents.map(m=>m.parts.at(-1).text),messages.map(m=>m.text))
})
test('Проверка и замена ключа, отказ API, удаление и отсутствие секрета в URL и теле',async t=>{
  const session=new GeminiSession()
  const key=crypto.randomUUID()
  let status=200
  const calls=[]
  t.mock.method(globalThis,'fetch',async(url,opts)=>{
    calls.push({url,...opts})
    return Response.json({candidates:[{content:{parts:[{text:'OK'}]}}]},{status})
  })
  assert.equal(session.connected,false)
  assert.equal(calls.length,0)
  await session.connect(key,new AbortController())
  assert.equal(session.connected,true)
  assert.ok(!JSON.stringify(session).includes(key))
  status=403
  assert.ok(await session.connect(crypto.randomUUID(),new AbortController()))
  status=429
  const response=await session.send('Данные',[{role:'user',text:'Вопрос'}],new AbortController())
  assert.match(response.error,/Лимит/)
  assert.equal(calls.at(-1).headers['x-goog-api-key'],key)
  assert.ok(calls.every(c=>!c.url.includes(key)&&!c.body.includes(key)))
  session.clear()
  assert.equal(session.connected,false)
})
test('Хранилище отличает новый вход от обновления токена',async()=>{
  const {loginScope}=await import('../engine/geminiVault.ts')
  const token=(id,n)=>'x.'+Buffer.from(JSON.stringify({session_id:id,exp:n})).toString('base64url')+'.x'
  assert.equal(loginScope('A',token('one',1)),loginScope('A',token('one',2)))
  assert.notEqual(loginScope('A',token('one',1)),loginScope('A',token('two',1)))
  assert.notEqual(loginScope('A',token('one',1)),loginScope('B',token('one',1)))
  assert.equal(loginScope('A','bad'),undefined)
})

test('Чат отличает верное решение от ошибки',()=>{
  for(const correct of [true,false])
    assert.equal(JSON.parse(contextFor(builtIn[0],'Условие','',[],'',correct)).верно,correct)
})
