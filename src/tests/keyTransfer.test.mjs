import test from 'node:test'
import assert from 'node:assert/strict'
import {requestKey,sendKey} from '../engine/keyTransfer.ts'
import {GeminiSession} from '../engine/gemini.ts'

const source='user-a/phone',target='user-a/notebook'
const secret='fake-test-'+crypto.randomUUID()
const signal=()=>new AbortController().signal

function mailbox(){
  let row=null
  const writes=[]
  const write=details=>{
    writes.push(JSON.stringify(details))
    row=structuredClone(details)
  }
  return {
    writes,write,
    async read(){return structuredClone(row)},
    async offer(offer){write(offer)},
    async send(reply){
      if(row?.code!==reply.code||row.state!=='open')return false
      write(reply)
      return true
    },
    async clear(code,consume){
      if(row?.code!==code||consume&&row.state!=='sent')return false
      write(null)
      return true
    },
  }
}
function start(box,controller=new AbortController()){
  const ready=Promise.withResolvers()
  const wait=Promise.withResolvers()
  const pending=requestKey(target,box,controller.signal,(code,until)=>ready.resolve({code,until}),()=>wait.promise)
  return {ready:ready.promise,pending,check:()=>wait.resolve(),controller}
}

test('Подтверждённый перенос шифрует ключ, очищает запрос и не требует Google',async t=>{
  const fetch=t.mock.method(globalThis,'fetch',()=>assert.fail('network not expected'))
  const box=mailbox()
  const receiver=start(box)
  const {code,until}=await receiver.ready
  assert.match(code,/^[A-F0-9]{16}$/)
  assert.ok(until>Date.now()+110000&&until<=Date.now()+120000)
  const offer=await box.read()
  await assert.rejects(sendKey(source,box,signal(),'BAD',secret))
  await assert.rejects(sendKey(source,box,signal(),'A'.repeat(16),secret))
  await assert.rejects(sendKey('user-b/phone',box,signal(),code,secret))
  await assert.rejects(sendKey(target,box,signal(),code,secret))
  assert.deepEqual(await box.read(),offer)
  const sent=await Promise.allSettled([sendKey(source,box,signal(),code,secret),sendKey(source,box,signal(),code,secret)])
  assert.equal(sent.filter(r=>r.status==='fulfilled').length,1)
  await assert.rejects(sendKey(source,box,signal(),code,secret))
  receiver.check()
  assert.equal(await receiver.pending,secret)
  assert.equal(await box.read(),null)
  assert.ok(box.writes.every(v=>!v.includes(secret)&&!v.includes(target)&&!v.includes(source)&&v.length<2048))
  assert.equal(fetch.mock.callCount(),0)
})
test('Отмена не удаляет более новый запрос. Подмена открытого ключа или срока блокирует отправку',async()=>{
  const box=mailbox()
  const old=start(box)
  const {code}=await old.ready
  const oldRow=await box.read()
  const current=start(box)
  const next=await current.ready
  assert.notEqual(code,next.code)
  const row=await box.read()
  old.controller.abort()
  old.check()
  await assert.rejects(old.pending)
  assert.deepEqual(await box.read(),row)
  box.write({...row,publicKey:oldRow.publicKey})
  await assert.rejects(sendKey(source,box,signal(),next.code,secret))
  box.write({...row,until:row.until-1})
  await assert.rejects(sendKey(source,box,signal(),next.code,secret))
  current.controller.abort()
  current.check()
  await assert.rejects(current.pending)
  assert.equal(await box.read(),null)
})
test('Истёкший запрос не отправляется и не принимается',async t=>{
  const box=mailbox(),receiver=start(box)
  const {code,until}=await receiver.ready
  t.mock.method(Date,'now',()=>until)
  await assert.rejects(sendKey(source,box,signal(),code,secret))
  receiver.check()
  await assert.rejects(receiver.pending)
  assert.equal(await box.read(),null)
})
test('Повреждённый ответ отклоняется, исходная строка очищается',async()=>{
  const box=mailbox(),receiver=start(box)
  const {code}=await receiver.ready
  await sendKey(source,box,signal(),code,secret)
  box.write({...await box.read(),payload:'A'.repeat(512)})
  receiver.check()
  await assert.rejects(receiver.pending)
  assert.equal(await box.read(),null)
})
test('В локальном режиме и без ключа перенос не запускается',async()=>{
  for(const mode of [undefined,'local']){
    const session=new GeminiSession(mode)
    assert.equal(session.canTransfer,false)
    await assert.rejects(session.requestTransfer(signal(),()=>assert.fail()))
    await assert.rejects(session.sendTransfer('0'.repeat(16),signal()))
  }
  const session=new GeminiSession(target)
  assert.equal(session.canTransfer,true)
  await assert.rejects(session.sendTransfer('0'.repeat(16),signal()))
})

test('Транспорт проверяет текущую сессию и ограничивает смену статуса одним запросом и владельцем',async t=>{
  const calls=[]
  t.mock.method(globalThis,'fetch',async(url,init)=>{
    calls.push({url:new URL(url),method:init.method,body:init.body&&JSON.parse(init.body)})
    return Response.json(init.method==='GET'?[{details:{state:'open'}}]:[{item:'gemini-transfer-v1'}])
  })
  const {client}=await import('../auth/telegramAuth.ts')
  const {transferRemote}=await import('../auth/transferRemote.ts')
  let current='phone'
  const token=()=>'.'+Buffer.from(JSON.stringify({session_id:current})).toString('base64url')+'.'
  t.mock.method(client.auth,'getSession',async()=>({data:{session:{user:{id:'user-a'},access_token:token()}}}))
  const remote=transferRemote(source,signal())
  const code='ABCD0123ABCD0123'
  const until=Date.now()+120000
  await remote.offer({state:'open',code,until,recipient:'digest',publicKey:'public'})
  assert.equal((await remote.read()).state,'open')
  assert.ok(await remote.send({state:'sent',code,until,payload:'encrypted'}))
  assert.ok(await remote.clear(code,true))
  assert.ok(await remote.clear(code,false))
  assert.deepEqual(calls.map(c=>c.method),['POST','GET','PATCH','PATCH','PATCH'])
  assert.equal(calls[0].body.owner_id,'user-a')
  assert.equal(calls[0].body.item,'gemini-transfer-v1')
  for(const {url,method} of calls.slice(1)){
    assert.equal(url.searchParams.get('owner_id'),'eq.user-a')
    assert.equal(url.searchParams.get('item'),'eq.gemini-transfer-v1')
    if(method==='PATCH')assert.equal(url.searchParams.get('details->>code'),'eq.'+code)
  }
  assert.equal(calls[2].url.searchParams.get('details->>state'),'eq.open')
  assert.equal(calls[3].url.searchParams.get('details->>state'),'eq.sent')
  assert.equal(calls[3].body.details,null)
  current='new'
  await assert.rejects(remote.read())
  assert.equal(calls.length,5)
})
