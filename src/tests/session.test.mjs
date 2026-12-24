import test from 'node:test'
import assert from 'node:assert/strict'
import {setImmediate as flush} from 'node:timers/promises'
import {watchSession} from '../auth/session.ts'

const old={access_token:'old',expires_in:3600,expires_at:1000}
const fresh={...old,access_token:'fresh',expires_at:4600}
function setup(t,recover,verify=async()=> 'email',now=1001000){
  t.mock.timers.enable({apis:['setTimeout','Date'],now})
  globalThis.window=new EventTarget()
  globalThis.document=new EventTarget()
  const changes=[],checks=[],errors=[]
  const stop=watchSession(old,{recover,verify,changed:s=>changes.push(s),verified:e=>checks.push(e),status:e=>errors.push(e)})
  t.after(()=>{stop();delete globalThis.window;delete globalThis.document})
  return {stop,changes,checks,errors}
}
test('Просроченный токен заменяется до проверки Telegram',async t=>{
  const f=setup(t,async()=>fresh)
  await flush()
  assert.deepEqual(f.changes,[fresh])
  assert.deepEqual(f.checks,[])
})
test('Плановое обновление не запускает параллельные запросы после сна',async t=>{
  let finish,count=0
  const f=setup(t,()=>{count++;return new Promise(resolve=>finish=resolve)},undefined,950000)
  await flush()
  assert.deepEqual(f.checks,['email'])
  t.mock.timers.tick(5000)
  window.dispatchEvent(new Event('pageshow'))
  document.dispatchEvent(new Event('visibilitychange'))
  assert.equal(count,1)
  finish(fresh)
  await flush()
  assert.deepEqual(f.changes,[fresh])
})
test('После сбоя сети проверка проходит без кнопки повтора',async t=>{
  let n=0
  const f=setup(t,async()=>old,async()=>{if(!n++)throw Error('offline');return 'email'},1000)
  await flush()
  t.mock.timers.tick(1000)
  await flush()
  assert.deepEqual(f.checks,['email'])
  assert.equal(f.errors.at(-1),'')
})
test('Возврат сети немедленно возобновляет проверку, выход отменяет старый запрос',async t=>{
  let finish,n=0
  const f=setup(t,async()=>{if(!n++)throw Error('offline');return new Promise(r=>finish=r)})
  await flush()
  window.dispatchEvent(new Event('online'))
  f.stop()
  finish(fresh)
  await flush()
  assert.deepEqual(f.changes,[])
  assert.equal(n,2)
})
test('Если Supabase больше не хранит сессию, требуется авторизация',async t=>{
  const f=setup(t,async()=>null)
  await flush()
  assert.deepEqual(f.changes,[null])
  assert.deepEqual(f.checks,[])
})
