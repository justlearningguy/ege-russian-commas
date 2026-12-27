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

test('Возврат назад и перезапуск сохраняют следующий черновик и мини-тренировку с правильным индексом',()=>{
  const mini={topic:'Быстрые задания',micro:true,checked:true,options:['Да','Нет'],answer:'Да'}
  const result={id:pool[15].id,uid:'done',correct:true}
  const session={...base('auto'),index:15,result,quizzes:{15:mini},
    frames:{[pool[16].id]:{draft:'черновик',selected:[],elapsed:1234,result:null}}}
  const snap=copy(session)
  assert.equal(snap.cards.length,12)
  const next=restore(snap,'auto',pool,[result],()=>({...base('auto'),deck:pool.slice(16)}))
  assert.equal(next.index,10)
  assert.deepEqual(next.quizzes[10],mini)
  assert.equal(next.deck[next.index+1].id,pool[16].id)
  assert.equal(next.frames[pool[16].id].draft,'черновик')
  assert.equal(next.deck.filter(q=>q.id===pool[16].id).length,1)
})
test('Удалённые закладки и исправленные ошибки не возвращаются в очередь после перезапуска',()=>{
  for(const mode of ['saved','mistakes']){
    const snap=copy({...base(mode),deck:pool.slice(0,3)})
    const next=restore(snap,mode,pool,[],()=>({...base(mode),deck:[pool[0],pool[2],pool[4]]}))
    assert.deepEqual(next.deck.map(q=>q.id),[pool[0],pool[2],pool[4]].map(q=>q.id))
  }
})

test('При открытии изменившейся подборки сохраняется ввод, пустая карточка заменяется',()=>{
  for(const mode of ['saved','mistakes']){
    const build=()=>({...base(mode),deck:[pool[1]]})
    const s={...base(mode),deck:pool.slice(0,2)}
    assert.equal(restore(copy(s),mode,pool,[],build).deck[0],pool[1])
    const editing=restore(copy({...s,draft:'начал'}),mode,pool,[],build)
    assert.equal(editing.deck[0],pool[0])
    assert.equal(editing.draft,'начал')
  }
})
