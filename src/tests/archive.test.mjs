import test from 'node:test'
import assert from 'node:assert/strict'
import {write,read} from '../engine/storage.ts'
import * as archive from '../sync/archive.ts'

const p=(...uids)=>({history:uids.map((uid,date)=>({uid,date,seconds:4})),saved:['recent'],skips:['one'],base:{rev:5,total:uids.length,saved:[],skips:[]}})
test('Возврат пропавших попыток обновляет версию, сохраняет локальные поля и закладки',()=>{
  const old=p('a','b'), current=p('b','c')
  old.history[1].seconds=19
  old.saved=[]
  const merged=archive.recoverHistory(current,old)
  assert.deepEqual(merged.history.map(x=>x.uid),['a','b','c'])
  assert.equal(merged.history[1].seconds,19)
  assert.deepEqual(merged.saved,['recent'])
  assert.deepEqual(merged.base,{...current.base,rev:0,total:0})
  assert.deepEqual(archive.recoverHistory(merged,old),merged)
})
test('Сохранённый порядок при смене часов, дедупликация и старый формат без курсора',()=>{
  const old=p('one','two')
  old.history[0].date=99
  assert.deepEqual(archive.recoverHistory(old,old),old)
  const a={history:[old.history[0]],saved:[]}
  assert.deepEqual(archive.recoverHistory({...a,history:a.history.concat(a.history)},a),a)
})
test('Без IndexedDB ответы остаются в очереди на устройстве отдельно для каждого профиля',async()=>{
  const data=new Map()
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    get length(){return data.size},key:i=>[...data.keys()][i],
    getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)
  }})
  try{
    await archive.prepareArchive()
    archive.appendCheck('zap.pronouns.a',{kind:'proof',answer:'раз'})
    archive.appendCheck('zap.pronouns.b',{kind:'proof',answer:'два'})
    assert.equal((await archive.readChecks('zap.pronouns.a'))[0].detail.answer,'раз')
    assert.ok(archive.archiveWarning())
    assert.ok(write('zap.progress.v1',p('one')))
    assert.deepEqual(read('zap.progress.v1',null),p('one'))
  }finally{delete globalThis.localStorage}
})

test('Повреждённые метаданные не ломают вход, прежний прогресс можно забрать после отказа записи владельца',async()=>{
  const {loadReplica,storeReplica,accountKey}=await import('../sync/local.ts')
  const data=new Map([[accountKey('alice'),'{"history":[],"saved":[]}']])
  let full=true
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:k=>data.get(k)??null,setItem:(k,v)=>{if(full)throw Error('quota');data.set(k,v)},removeItem:k=>data.delete(k)
  }})
  try{
    assert.equal(loadReplica('alice').base.total,0)
    const progress={history:[{uid:'x',id:'item',task:4,date:1,seconds:10,correct:true,tags:['a'],mistakes:[]}],saved:[]}
    data.set('zap.progress.v1',JSON.stringify(progress))
    const first=loadReplica('bob')
    full=false
    storeReplica('bob',first)
    assert.deepEqual(loadReplica('bob').history,progress.history)
    assert.deepEqual(loadReplica('other').history,[])
  }finally{delete globalThis.localStorage}
})
