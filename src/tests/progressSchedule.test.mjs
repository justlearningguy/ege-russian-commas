import test from 'node:test'
import assert from 'node:assert/strict'
import {scheduleProgress} from '../sync/progressSchedule.ts'

function fixture(t) {
  t.mock.timers.enable({apis:['setTimeout']})
  const state = {visible:true, online:true, dirty:false, calls:0}
  const schedule=scheduleProgress({
    sync:async()=>{state.calls++;await state.wait; if(!state.failure)state.dirty=false},
    visible:()=>state.visible, online:()=>state.online, dirty:()=>state.dirty,
  })
  t.after(schedule.stop)
  const tick=async ms=>{t.mock.timers.tick(ms); await new Promise(resolve=>setImmediate(resolve))}
  return {state,schedule,tick}
}

test('Опрос при открытии и каждые 15 секунд, пауза в скрытой вкладке и без связи',async t=>{
  const {state,schedule,tick}=fixture(t)
  schedule.refresh()
  await tick(0)
  assert.equal(state.calls,1)
  await tick(14999)
  assert.equal(state.calls,1)
  await tick(1)
  assert.equal(state.calls,2)
  state.visible=false
  schedule.refresh()
  await tick(60000)
  assert.equal(state.calls,2)
  state.visible=true
  schedule.refresh()
  await tick(0)
  assert.equal(state.calls,3)
  state.online=false
  schedule.refresh()
  state.dirty=true
  schedule.changed()
  await tick(60000)
  assert.equal(state.calls,3)
  state.online=true
  schedule.refresh()
  await tick(0)
  assert.equal(state.calls,4)
  assert.equal(state.dirty,false)
})
test('После правок один обмен через полсекунды от последней правки, без пустых записей',async t=>{
  const {state,schedule,tick}=fixture(t)
  state.dirty=true
  schedule.changed()
  await tick(350)
  schedule.changed()
  await tick(499)
  assert.equal(state.calls,0)
  await tick(1)
  assert.equal(state.calls,1)
  schedule.changed()
  await tick(600)
  assert.equal(state.calls,1)
  state.dirty=true
  schedule.changed()
  state.visible=false
  schedule.refresh()
  assert.equal(state.calls,2)
  await tick(600)
  assert.equal(state.calls,2)
})
test('Если запись поступила во время чтения, догоняем один раз без параллельных запросов',async t=>{
  const {state,schedule,tick}=fixture(t)
  let done
  state.wait=new Promise(resolve=>{done=resolve})
  state.failure=true
  schedule.refresh()
  state.dirty=true
  schedule.changed()
  await tick(600)
  await tick(20000)
  assert.equal(state.calls,1)
  done()
  await tick(0)
  assert.equal(state.calls,2)
  await tick(600)
  assert.equal(state.calls,2)
  state.failure=false
  await tick(15000)
  assert.equal(state.calls,3)
  assert.equal(state.dirty,false)
})
test('Смена аккаунта отменяет таймеры и повтор после запроса',async t=>{
  const {state,schedule,tick}=fixture(t)
  let done
  state.wait=new Promise(resolve=>{done=resolve})
  schedule.refresh()
  state.dirty=true
  schedule.changed()
  await tick(700)
  schedule.stop()
  done()
  await tick(0)
  await tick(60000)
  assert.equal(state.calls,1)
})
test('Изменение ленты во время обмена доходит до второго устройства без новых попыток и лишних записей',async t=>{
  const {initial,synchronize,dirty,rebase}=await import('../sync/replica.ts')
  t.mock.timers.enable({apis:['setTimeout']})
  const blank=()=>initial({history:[],saved:[]})
  let cloud={rev:0,total:0,saved:[],skips:[],blocks:[]}
  let resume
  const suspended=new Promise(resolve=>{resume=resolve})
  const remote={
    async pull(since){
      await suspended
      return cloud.rev===since?{rev:since}:cloud
    },
    async push({expected,skips,blocks}){
      assert.deepEqual(blocks,[])
      if(expected!==cloud.rev)return -1
      cloud={...cloud,skips,rev:expected+1}
      return cloud.rev
    },
  }
  let current=blank()
  const schedule=scheduleProgress({
    visible:()=>true, online:()=>true, dirty:()=>dirty(current),
    async sync(){
      const before=current
      const confirmed=await synchronize(before,remote)
      current=rebase(before,current,confirmed)
    },
  })
  t.after(schedule.stop)
  schedule.refresh()
  current={...current,skips:['updated-feed']}
  schedule.changed()
  t.mock.timers.tick(500)
  resume()
  await new Promise(resolve=>setImmediate(resolve))
  const second=await synchronize(blank(),remote)
  assert.deepEqual(second.skips,['updated-feed'])
  assert.deepEqual(second.history,[])
  t.mock.timers.tick(15000)
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(cloud.rev,1)
})
