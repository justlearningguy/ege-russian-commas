import { test } from 'node:test'
import assert from 'node:assert/strict'
import { setImmediate as flush } from 'node:timers/promises'
import { telegramLogin, subscribe, identity, signOut } from '../auth/telegramAuth.ts'

function scenario(t, request, exchange) {
  t.mock.timers.enable({apis:['setTimeout','Date']})
  const phases = [], links = []
  const flow = telegramLogin(p => phases.push(p), request, exchange, url => {
    links.push(url)
    throw new Error('popup blocked')
  })
  t.after(flow.stop)
  return { ...flow, links, last:() => phases.at(-1), tick:async ms => {t.mock.timers.tick(ms); await flush()} }
}

test('Telegram — запасная ссылка, цикл 2 с и один обмен ключа', async t => {
  const requests = [], verified = []
  const f = scenario(t, async body => {
    requests.push(body)
    if (body.action === 'start') return {token:'q_1'}
    return requests.length === 2 ? {status:'pending'} : {status:'ok', token_hash:'example'}
  }, async key => verified.push(key))
  await f.start()
  assert.deepEqual(f.last(), {step:'waiting',link:'https://t.me/egerussiantrain_bot?start=q_1'})
  assert.equal(f.links[0], f.last().link)
  await f.tick(1999)
  assert.equal(requests.length,1)
  await f.tick(1)
  assert.deepEqual(requests[1], {action:'verify',token:'q_1'})
  await f.tick(2000)
  await f.tick(120000)
  assert.deepEqual(verified,['example'])
  assert.equal(requests.length,3)
  assert.equal(f.last().step,'confirming')
})

test('Telegram — отмена, повторный вход и таймаут прерывают запросы', async t => {
  const signals = []
  let finish
  const f = scenario(t, async (body,signal) => {
    signals.push(signal)
    if (body.action === 'start') return {token:'abc'}
    return new Promise(resolve => { finish = resolve })
  },async () => assert.fail())
  await f.start()
  await f.tick(2000)
  await f.start()
  assert.ok(signals[1].aborted)
  finish({status:'ok',token_hash:'stale'})
  await f.tick(119999)
  assert.equal(f.last().step,'waiting')
  await f.tick(1)
  assert.equal(f.last().step,'failed')
  assert.ok(signals.at(-1).aborted)
  await f.start()
  f.stop()
  await f.tick(4000)
  assert.equal(signals.length,5)
  assert.ok(signals.at(-1).aborted)
})

for (const status of ['used','not_found','unknown','network','missing_hash','otp_error']) {
  test('Telegram — остановка при ошибке ' + status,async t => {
    let checks = 0
    const f = scenario(t, async body => {
      if(body.action==='start') return {token:'example'}
      checks++
      if(status==='network') throw new Error()
      if(status==='otp_error') return {status:'ok',token_hash:'invalid'}
      return {status:status==='missing_hash'?'ok':status}
    },async () => {throw new Error()})
    await f.start()
    await f.tick(2000)
    await f.tick(4000)
    assert.equal(checks,1)
    assert.equal(f.last().step,'failed')
  })
}

test('Supabase — обмен magiclink, проверка пользователя, выход без запросов к таблицам',async t => {
  const user = {id:'test',email:'tg_123@telegram.local'}
  const calls = []
  t.mock.method(globalThis,'fetch',async (url, init) => {
    const path = new URL(url).pathname
    const body = init.body ? JSON.parse(init.body) : {}
    calls.push([path,body])
    const json = path.endsWith('tg-auth') ? (body.action==='start' ? {token:'test'} : {status:'ok',token_hash:'example'})
      : path.endsWith('/verify') ? {access_token:'test',refresh_token:'example',expires_in:3600,user}
      : path.endsWith('/user') ? user : {}
    return Response.json(json)
  })
  let session
  const unsubscribe = subscribe(s => {session=s})
  t.after(unsubscribe)
  await flush()
  const f = scenario(t)
  await f.start()
  await f.tick(2000)
  assert.equal(session?.user.email,user.email)
  assert.equal(await identity(session),user.email)
  await signOut()
  assert.equal(session,null)
  assert.deepEqual(calls.map(([path]) => path),['/functions/v1/tg-auth','/functions/v1/tg-auth','/auth/v1/verify','/auth/v1/user','/auth/v1/logout'])
  assert.equal(calls[2][1].type,'magiclink')
  assert.equal(calls[2][1].token_hash,'example')
})
