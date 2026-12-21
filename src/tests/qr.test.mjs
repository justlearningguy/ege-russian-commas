import test from 'node:test'
import assert from 'node:assert/strict'
import {setImmediate as flush} from 'node:timers/promises'
import {qrLogin,pairLink,scanCode} from '../auth/qrLogin.ts'

const code='ABCD1234ABCD1234'
function fixture(t, respond, exchange=async()=>{}) {
  t.mock.timers.enable({apis:['setTimeout','Date']})
  const calls=[], states=[]
  const flow=qrLogin(state=>states.push(state),async (body,signal)=>{
    calls.push(body)
    return body.action==='start' ? {code,status:'waiting'} :
      body.action==='cancel' ? {status:'ok'} : respond(signal)
  }, exchange)
  t.after(flow.stop)
  return {...flow,calls,last:()=>states.at(-1),async advance(ms){t.mock.timers.tick(ms);await flush()}}
}
test('QR содержит только номер запроса, секрет остаётся у инициатора',async t=>{
  const f=fixture(t,()=>({status:'pending'}))
  await f.start()
  assert.match(f.calls[0].secret,/^[a-f0-9]{64}$/)
  const link=pairLink('https://example.org/app/?other=123#stats',f.last().code)
  assert.equal(link,'https://example.org/app/#qr='+code)
  assert.equal(scanCode(new URL(link).hash),code)
  assert.equal(scanCode('#qr='+code+'&next=bad'),undefined)
  await f.advance(2000)
  assert.deepEqual(f.calls[1],{action:'verify',code,secret:f.calls[0].secret})
  await f.advance(118000)
  assert.equal(f.last().step,'failed')
  assert.equal(f.calls.at(-1).action,'cancel')
})
test('QR — подтверждение проходит один раз, опрос завершается',async t=>{
  let count=0
  const tokens=[]
  const f=fixture(t,()=>++count===1?{status:'pending'}:{status:'ok',token_hash:'sample'},async h=>tokens.push(h))
  await f.start()
  await f.advance(2000)
  await f.advance(2000)
  await f.advance(120000)
  assert.equal(count,2)
  assert.deepEqual(tokens,['sample'])
  assert.equal(f.last().step,'confirming')
})
test('QR — после отмены и перезапуска старый ответ игнорируется',async t=>{
  let resolve
  const tokens=[]
  const f=fixture(t,()=>new Promise(r=>{resolve=r}),async h=>tokens.push(h))
  await f.start()
  await f.advance(2000)
  await f.start()
  assert.equal(f.calls[2].action,'cancel')
  assert.notEqual(f.calls[0].secret,f.calls[3].secret)
  resolve({status:'ok',token_hash:'late'})
  await flush()
  assert.deepEqual(tokens,[])
  assert.equal(f.last().step,'waiting')
})
for (const status of ['expired','error','invalid','ok']) {
  test('QR — отказ, неверный ответ или сбой проверки / '+status,async t=>{
    const f=fixture(t,()=>({status,token_hash:status==='ok'?'sample':undefined}),async()=>{throw Error()})
    await f.start()
    await f.advance(2000)
    assert.equal(f.last().step,'failed')
  })
}
