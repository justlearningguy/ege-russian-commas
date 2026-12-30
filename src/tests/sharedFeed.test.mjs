import assert from 'node:assert/strict'
import test from 'node:test'
import {builtIn} from '../engine/storage.ts'
import {autoDeck,alignAuto,encodeFilters,readFilters} from '../engine/sharedFeed.ts'
import {frameKey} from '../engine/feed.ts'
const pool=builtIn.filter(q=>q.taskNumber===9)
const [a,b,c,d]=pool
const state={mode:'auto',deck:[a,b,c],index:1,serial:4,selected:[],result:null,frames:{[a.id]:{result:{uid:'one'}}}}
test('Обновление заменяет нетронутую карточку и устаревший хвост, сохраняя навигацию назад',()=>{
  const fresh=alignAuto(state,[d,c])
  assert.deepEqual(fresh.deck,[a,d,c])
  assert.equal(fresh.serial,5)
  assert.equal(fresh.frames,state.frames)
  assert.equal(alignAuto(fresh,[d,c]).serial,5)
  assert.deepEqual(alignAuto(state,[]).deck,[a])
})
test('Проверка, исправление, черновик и выбранные ответы остаются до перехода дальше',()=>{
  for(const edit of [{result:{uid:'two'}},{second:{uid:'two'}},{draft:'3'},{selected:[1]},{notes:['','о']},{bonus:true},{hintUsed:true}]){
    const current={...state,...edit}
    const next=alignAuto(current,[d,c])
    assert.deepEqual(next.deck,[a,b,d,c])
    assert.equal(next.serial,4)
    for(const k in edit)assert.equal(next[k],edit[k])
  }
})
test('Два устройства с одной историей получают одинаковую очередь, включая возврат к старой ошибке',()=>{
  const now=Date.now()
  const history=pool.slice(0,7).map((q,i)=>({id:q.id,task:9,seconds:30,date:now-90000+i*500,uid:'u'+i,correct:i>0,tags:q.ruleTags,mistakes:i?[]:[{tag:q.ruleTags[0],kind:'missing'}]}))
  const fresh=autoDeck(pool,{history,saved:[]},now)
  const next=alignAuto(state,fresh)
  assert.deepEqual(next.deck.slice(1),fresh)
  assert.equal(frameKey(fresh.find(q=>q.id===a.id)),'retry:u0')
  assert.equal(fresh.some(q=>q.id===b.id),false)
  assert.deepEqual(autoDeck(pool,{history:structuredClone(history),saved:[]},now).map(frameKey),fresh.map(frameKey))
})
test('Фильтры переживают повторное обновление с сохранением всех старых пропусков',()=>{
  const legacy=Array.from({length:12},(_,i)=>'old-'+i)
  const settings={excluded:[9,21],mini:['А'],wordAuto:false}
  const encoded=encodeFilters(legacy,settings)
  assert.ok(encoded.length<=12)
  assert.deepEqual(readFilters(encoded,['А','Б']),settings)
  assert.deepEqual(encodeFilters(encoded,settings),encoded)
  assert.deepEqual(JSON.parse(encoded[0].slice(encoded[0].indexOf('{'))).legacy,legacy)
  assert.equal(readFilters(legacy,[]),undefined)
  assert.equal(readFilters(['auto:v1:{'],[]),undefined)
  assert.equal(readFilters(encodeFilters([],{...settings,excluded:[45]}),[]),undefined)
})
test('В пределах одной тренировки часы опроса устройств не сдвигают точку подбора',async()=>{
  const {rankingTime}=await import('../engine/sharedFeed.ts')
  const date=new Date(2026,9,12,12,0,0).getTime()
  assert.equal(rankingTime([{date}],date+16000),date)
  assert.equal(rankingTime([{date}],date+900000),date+900000)
  assert.equal(rankingTime([{date:date+3600000}],date),date)
  assert.equal(rankingTime([],date),date)
})
test('Переход назад при синхронизации не стирает будущий черновик и не теряет карточку',()=>{
  const session={...state,index:0,result:{uid:'one'},frames:{[b.id]:{draft:'13'}}}
  const next=alignAuto(session,[d,b,c])
  assert.deepEqual(next.deck,[a,b,d,c])
  assert.equal(next.frames[b.id].draft,'13')
})
