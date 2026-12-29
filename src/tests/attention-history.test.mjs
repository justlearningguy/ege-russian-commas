import test from 'node:test'
import assert from 'node:assert/strict'
import {pack,unpack,blockSize} from '../sync/codec.ts'
import {mergeProgress,validateProgress} from '../engine/storage.ts'
import {moveCard} from '../engine/feed.ts'
import {restore,checkpoint} from '../engine/resume.ts'
import {paperPool} from '../engine/paper.ts'
import {variantTime} from '../engine/activity.ts'

const q=paperPool.find(x=>x.taskNumber===9)
const old={uid:'old',id:q.id,task:9,date:100,seconds:32,correct:true,tags:q.ruleTags,mistakes:[]}
test('История со старыми и новыми попытками сохраняет все поля при обмене и повторном импорте',async()=>{
  const legacy=Array.from({length:870},(_,i)=>({...old,uid:'v'+i,date:i+1}))
  const history=[...legacy,{...old,date:999,notes:['а','','·'],paced:true}]
  const saved=[q.id]
  const previous=structuredClone(legacy)
  const imported=[]
  for(let i=0;i<history.length;i+=blockSize)imported.push(...await unpack(await pack(history.slice(i,i+blockSize))))
  assert.deepEqual(imported,history)
  assert.deepEqual(mergeProgress({history:legacy,saved},{history:imported,saved}),{history,saved})
  assert.deepEqual(variantTime(legacy),variantTime(imported))
  assert.deepEqual(legacy,previous)
  for(const data of [{notes:[null]},{notes:Array(100).fill('')},{paced:'yes'}])
    assert.throws(()=>validateProgress({saved,history:[{...old,...data}]}))
})
test('Ячейки черновика принадлежат конкретной карточке и восстанавливаются после перезагрузки',()=>{
  const notes=['','а']
  const s={deck:[q,paperPool.find(x=>x.taskNumber===10)],frames:{},selected:[],serial:0,index:0,result:old,mode:'auto',tag:'',notes}
  const next={...s,...moveCard(s,1,500)}
  assert.equal(next.notes,undefined)
  assert.deepEqual(moveCard(next,-1,100).notes,notes)
  const restored=restore(JSON.parse(JSON.stringify(checkpoint({...s,result:null}))),s.mode,s.deck,[],()=>({...s,notes:undefined}))
  assert.deepEqual(restored.notes,notes)
})
test('Поздняя синхронизация не заменяет первую карточку с начатым черновиком',async()=>{
  const {untouched}=await import('../engine/feed.ts')
  const session={index:0,selected:[],frames:{},draft:''}
  assert.equal(untouched(session),true)
  assert.equal(untouched({...session,notes:['','а']}),false)
})
test('Все позиции №15 доступны профилю и рекомендациям ещё до открытия тренажёра',async()=>{
  const {default:config}=await import('../../vite.config.ts')
  const {readFileSync}=await import('node:fs')
  const bank=JSON.parse(config({command:'build'}).plugins[0].transform(readFileSync(new URL('../data/reshu.json',import.meta.url),'utf8'),'/data/reshu.json'))
  assert.ok(bank.rows.some(row=>row.task===23&&bank.deferred[row.text]))
  for(const row of bank.rows.filter(row=>row.task===15))assert.equal(bank.deferred[row.text],0)
})
