import test from 'node:test'
import assert from 'node:assert/strict'
import { builtIn, keys } from '../engine/storage.ts'
import { makeDeck, coverage, compare } from '../engine/training.ts'
import { dueWords } from '../engine/repetition.ts'
import { recommend, streak } from '../engine/recommendation.ts'
import { activity,firstAttempts } from '../engine/activity.ts'
import { initial,synchronize,dirty,rebase } from '../sync/replica.ts'
import { loadReplica,storeReplica } from '../sync/local.ts'
import { blockSize } from '../sync/codec.ts'

const now = Date.UTC(2026,6,1,12)
function history(n,seed=101) {
  const random=()=> (seed=Math.imul(seed,1664525)+1013904223>>>0)/2**32
  return Array.from({length:n},(_,i)=>{
    const q = builtIn[Math.floor(random()*builtIn.length)]
    const mistakes=random()<0.68 ? [] : compare(q,random()<.3?[999]:[]).mistakes
    return {id:q.id,uid:crypto.randomUUID(),task:q.taskNumber,correct:!mistakes.length,tags:q.ruleTags,
      seconds:Math.floor(random()*125),date:now-150*86400000+Math.floor(i/30)*86400000+(i%30)*90000+Math.floor(random()*20000),mistakes}
  })
}
const blank=()=>initial({saved:[],history:[]})
function server() {
  let meta={rev:0,total:0,saved:[],skips:[]}
  const blocks=[],writes=[]
  return {blocks,writes,
    async pull(since) {
      if(since===meta.rev) return {rev:since}
      return {...meta,blocks:blocks.flatMap(({rev,data},i)=>rev>since || meta.rev<since?[[i,data]]:[])}
    },
    async push(p) {
      if (p.expected!==meta.rev) return -1
      writes.push(p)
      const rev=meta.rev+1
      meta={rev,total:p.total,saved:p.saved,skips:p.skips}
      p.blocks.forEach((data,i)=>blocks[p.start+i]={data,rev})
      return rev
    }}
}

test('Авто — полная и восстановленная история дают одинаковый порядок и причину',async t=>{
  const all=history(4500)
  for (const n of [0,1,3,6,7,12,20,49,50,99,100,127,128,129,256,503,1096,2400,4500]) {
    const cloud=server()
    const original=initial({history:all.slice(0,n),saved:[builtIn[1].id]},builtIn.slice(17,29).map(q=>q.id))
    await synchronize(original,cloud)
    const copy=await synchronize(blank(),cloud)
    assert.deepEqual(copy.history,original.history)
    assert.deepEqual(copy.saved,original.saved)
    assert.deepEqual(copy.skips,original.skips)
    assert.equal(streak(copy.history),streak(original.history))
    assert.deepEqual(coverage(builtIn,copy.history),coverage(builtIn,original.history))
    assert.deepEqual(firstAttempts(copy.history,100),firstAttempts(original.history,100))
    assert.equal(activity(copy.history).best,activity(original.history).best)
    for (const at of [now,now+86400000*7,now+86400000*90]) {
      assert.deepEqual(dueWords(copy.history,at),dueWords(original.history,at))
      for (const mode of ['auto','mistakes','saved']) {
        const run = p=>{
          const deck=makeDeck(builtIn,mode,'',p)
          const skips=p.skips.map(id=>builtIn.find(q=>q.id===id))
          const result=recommend(p.history,deck,at,skips)
          return [result.reason,result.deck.map(q=>q.id)]
        }
        assert.deepEqual(run(copy),run(original))
      }
    }
    if(n===4500) t.diagnostic('4500 attempts — JSON '+Buffer.byteLength(JSON.stringify(all))+
      ' bytes, stored '+cloud.blocks.reduce((sum,b)=>sum+Buffer.from(b.data,'base64').length,0)+' bytes')
  }
})
test('Новые результаты обновляют только хвост, удалённые закладки не возвращаются',async()=>{
  const cloud=server(), h=history(300)
  const a=await synchronize(initial({history:h.slice(0,270),saved:['a','b']}),cloud)
  const b=await synchronize(blank(),cloud)
  const c=await synchronize({...a,history:h,saved:['b']},cloud)
  assert.equal(cloud.writes.at(-1).start,2)
  assert.equal(cloud.writes.at(-1).blocks.length,1)
  const d=await synchronize({...b,saved:['a','b','c']},cloud)
  assert.deepEqual(d.saved,['b','c'])
  assert.deepEqual(d.history,h)
  assert.equal(cloud.writes.at(-1).blocks.length,0)
  assert.deepEqual(await synchronize(c,cloud),d)
  assert.equal(cloud.writes.length,3)
})
test('Два устройства, дубли, конфликт версии, потерянный ответ и правки во время передачи',async()=>{
  const h=history(405),cloud=server()
  h[0].uid='legacy'
  h[1].date=h[0].date
  const left=initial({history:h.filter((_,i)=>i%2===0),saved:['left']})
  const right=initial({history:h.slice(1),saved:['right']})
  await Promise.all([synchronize(left,cloud),synchronize(right,cloud)])
  const copy=await synchronize(blank(),cloud)
  assert.deepEqual(new Set(copy.history.map(a=>a.uid)),new Set(h.map(a=>a.uid)))
  assert.equal(copy.history.length,h.length)
  assert.deepEqual(new Set(copy.saved),new Set(['left','right']))
  const offline={...copy,history:[...copy.history,{...h.at(-1),uid:'later',date:now}]}
  await assert.rejects(synchronize(offline,{...cloud,push:async p=>{await cloud.push(p);throw Error('offline')}}))
  const retried=await synchronize(offline,cloud)
  assert.equal(retried.history.length,h.length+1)
  const current=rebase(copy,{...copy,saved:[]},retried)
  assert.ok(dirty(current))
  assert.deepEqual(current.saved,[])
  assert.deepEqual(current.history,retried.history)
  cloud.blocks[0].data='invalid'
  await assert.rejects(synchronize(blank(),cloud))
  assert.equal(cloud.blocks.length,Math.ceil(h.length/blockSize))
})
test('Прежний прогресс привязывается один раз, дальнейшие аккаунты изолированы',()=>{
  const data=new Map()
  globalThis.localStorage={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)}
  try {
    const p={history:history(10),saved:['item']}
    localStorage.setItem(keys.progress,JSON.stringify(p))
    localStorage.setItem(keys.autoSkips,JSON.stringify(['item']))
    assert.deepEqual(loadReplica('alice'),initial(p,['item']))
    assert.deepEqual(loadReplica('bob'),blank())
    storeReplica('bob',initial({history:[],saved:['other']}))
    assert.deepEqual(loadReplica('alice'),initial(p,['item']))
    assert.deepEqual(loadReplica('bob').saved,['other'])
  } finally {delete globalThis.localStorage}
})

test('Supabase SDK — вход с существующим прогрессом, повтор на другом устройстве и выход',async t=>{
  const {telegramLogin,progressRemote,signOut,subscribe}=await import('../auth/telegramAuth.ts')
  const id=crypto.randomUUID(),cloud=server()
  const p=initial({history:history(200),saved:['a']},['b'])
  const remote=progressRemote(id)
  const calls=[]
  t.mock.method(globalThis,'fetch',async (url,opts)=>{
    const path=new URL(url).pathname
    const body=JSON.parse(opts.body??'{}')
    if (path.endsWith('/verify')) return Response.json({access_token:'test',refresh_token:'example',expires_in:3600,user:{id,email:'tg_123@telegram.local'}})
    if (path.endsWith('/logout')) return Response.json({})
    assert.equal(body.p_user,id)
    assert.equal(new Headers(opts.headers).get('authorization'),'Bearer test')
    calls.push(path)
    if (path.endsWith('/rusege_pull')) return Response.json(await cloud.pull(body.p_since))
    if (path.endsWith('/rusege_push')) return Response.json(await cloud.push({
      expected:body.p_expected,total:body.p_total,saved:body.p_saved,skips:body.p_skips,start:body.p_start,blocks:body.p_blocks
    }))
    throw Error('Unexpected request')
  })
  await assert.rejects(remote.pull(0),/Session changed/)
  const signedIn=new Promise(resolve=>t.after(subscribe(s=>{if(s) resolve()})))
  const login=telegramLogin(()=>{},async body=>body.action==='start'?{token:'test'}:{status:'ok',token_hash:'example'},undefined,()=>{})
  t.after(login.stop)
  t.mock.timers.enable({apis:['setTimeout']})
  await login.start()
  t.mock.timers.tick(2000)
  await signedIn
  await assert.rejects(progressRemote('other').pull(0),/Session changed/)
  const first=await synchronize(p,remote)
  const second=await synchronize(blank(),remote)
  assert.deepEqual(second,first)
  assert.deepEqual(second.history,p.history)
  assert.deepEqual(calls,['/rest/v1/rpc/rusege_pull','/rest/v1/rpc/rusege_push','/rest/v1/rpc/rusege_pull'])
  await signOut()
  await assert.rejects(remote.pull(0),/Session changed/)
})

test('После сброса базы возвращаются все попытки и настройки, включая правки в полёте',async()=>{
  const old=server(),h=history(260)
  let before=await synchronize(initial({history:h.slice(0,258),saved:['first']},['skip']),old)
  before=await synchronize({...before,saved:['first','next']},old)
  const empty=server()
  const result=await synchronize(before,empty)
  assert.equal(result.base.rev,1)
  const updated=rebase(before,{...before,history:h},result)
  assert.equal(updated.base.rev,1)
  assert.ok(dirty(updated))
  const uploaded=await synchronize(updated,empty)
  assert.equal(empty.writes.at(-1).start,2)
  assert.deepEqual(uploaded.history,h)
  assert.deepEqual(uploaded.saved,before.saved)
  assert.deepEqual(uploaded.skips,before.skips)
  assert.deepEqual(await synchronize(blank(),empty),uploaded)
})

test('Полная сверка находит пропажу даже при совпадении номеров версий',async()=>{
  const h=history(260),cloud=server()
  const before=await synchronize(initial({history:h.slice(0,259),saved:[]}),server())
  await synchronize(initial({history:h.slice(1),saved:[]}),cloud)
  const repaired=await synchronize(before,cloud,true)
  assert.deepEqual(repaired.history,h)
  assert.equal(cloud.writes.length,2)
  assert.deepEqual((await synchronize(blank(),cloud)).history,h)
  const polls=[]
  await synchronize(repaired,{...cloud,pull:rev=>{polls.push(rev);return cloud.pull(rev)}})
  assert.deepEqual(polls,[repaired.base.rev])
})

test('При откате базы более старые блоки не подменяются локальным префиксом',async()=>{
  const h=history(260),cloud=server(),old=server()
  let before=await synchronize(initial({history:h.slice(0,259),saved:[]}),old)
  before=await synchronize({...before,saved:['new']},old)
  await synchronize(initial({history:h.slice(1),saved:[]}),cloud)
  const repaired=await synchronize(before,cloud)
  assert.deepEqual(repaired.history,h)
  assert.deepEqual((await synchronize(blank(),cloud)).history,h)
})

test('Изменённая запись с тем же UID не заменяет исходный ответ на устройстве',async()=>{
  const cloud=server(),h=history(3)
  await synchronize(initial({history:[{...h[0],seconds:h[0].seconds+1},h[2]],saved:[]}),cloud)
  const copy=await synchronize(initial({history:h.slice(0,2),saved:[]}),cloud)
  assert.deepEqual(copy.history,h)
  assert.equal(copy.history.length,3)
})

test('Оборванный ответ сервера не подтверждает загрузку и не вызывает отправку',async()=>{
  const before=await synchronize(initial({history:history(260),saved:[]}),server())
  const broken=server()
  const delta={rev:2,saved:[],skips:[],total:260,blocks:[]}
  await assert.rejects(synchronize(before,{...broken,pull:async()=>delta},true))
  await assert.rejects(synchronize(before,{...broken,pull:async()=>({...delta,rev:-1})}))
  assert.equal(broken.writes.length,0)
})
