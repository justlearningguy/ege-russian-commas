import test from 'node:test'
import assert from 'node:assert/strict'
import {checkpoint,restore} from '../engine/resume.ts'
import {builtIn} from '../engine/storage.ts'
const pool=builtIn.filter(q=>q.taskNumber===5)
const base=(mode=5,tag='')=>({mode,tag,index:0,deck:pool,skips:[],serial:0,frames:{},review:false,selected:[],result:null})
const copy=s=>JSON.parse(JSON.stringify(checkpoint(s,1250)))

test('После перезапуска возвращаются фильтр, ввод, выбранные позиции и время решения',()=>{
  const s={...base(5,pool[0].ruleTags[0]),index:3,draft:'незаверш',selected:[1,3],hintUsed:true}
  const snap=copy(s)
  assert.ok(!JSON.stringify(snap).includes(pool[0].explanation))
  const next=restore(snap,5,pool,[],base)
  assert.equal(next.deck[next.index],pool[3])
  assert.equal(next.tag,s.tag)
  assert.equal(next.draft,s.draft)
  assert.deepEqual(next.selected,s.selected)
  assert.equal(next.hintUsed,true)
  assert.equal(next.frames[pool[3].id].elapsed,1250)
  assert.equal(restore(snap,6,pool,[],base),undefined)
  assert.equal(restore(snap,5,pool.slice(4),[],base),undefined)
})
test('Результат берётся из истории, проверка по темам сохраняет исходный черновик',()=>{
  const a={id:pool[0].id,uid:'test',correct:false}
  const s={...base('saved'),deck:pool.slice(0,4),trial:{id:'check',block:0},index:1,
    frames:{[a.id]:{result:a,selected:[],elapsed:240}},returnTo:{...base(),draft:'начало'}}
  const next=restore(copy(s),5,pool,[a],base)
  assert.equal(next.frames[a.id].result,a)
  assert.equal(next.returnTo.draft,'начало')
  assert.deepEqual(next.deck,s.deck)
  assert.equal(restore(copy(s),5,pool,[],base),undefined)
})
test('Авто восстанавливает текущую карточку без дублирования и обновляет очередь',()=>{
  const s={...base('auto'),index:16,selected:[2]}
  const snapshot=copy(s)
  const next=restore(snapshot,'auto',pool,[],()=>({...base('auto'),deck:pool.slice(16)}))
  assert.equal(next.deck[next.index],pool[16])
  assert.deepEqual(next.deck.slice(next.index+1),pool.slice(17))
  assert.equal(new Set(next.deck).size,next.deck.length)
  assert.equal(checkpoint({...s,index:pool.length}),undefined)
})
