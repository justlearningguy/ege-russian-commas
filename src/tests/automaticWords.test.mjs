import test from 'node:test'
import assert from 'node:assert/strict'
import {automaticWords,maskedContext,spellingSummary} from '../engine/automaticWords.ts'
import {drillMetadata,unpackDrill} from '../sync/intervals.ts'
const a={id:'reshu-9-50298',task:9,notes:[...Array(4).fill(''),'и'],uid:'a',correct:true}
const b={id:'reshu-9-49718',task:9,notes:[...Array(11).fill(''),'и'],uid:'b',correct:false}
test('Две явные ошибки на одной букве, включая верный итоговый ответ, пополняют словарь',()=>{
  assert.deepEqual(automaticWords([],b,{}),[])
  assert.deepEqual(automaticWords([{...a,notes:undefined}],b,{}),[])
  assert.deepEqual(automaticWords([b],b,{}),[])
  assert.deepEqual(automaticWords([a],{...b,notes:[...Array(11).fill(''),'е']},{}),[])
  const [word]=automaticWords([a],b,{})
  assert.equal(word.word,'винегрет')
  assert.equal(word.pos,3)
  assert.equal(word.origin,'auto')
  assert.match(word.context,/винегрет/i)
  assert.doesNotMatch(maskedContext(word),/винегрет/i)
  assert.deepEqual(spellingSummary([a,b])[0],{word:'винегрет',pos:3,task:9,expected:'е',wrong:2,total:2})
  assert.deepEqual(unpackDrill(1,1,1,drillMetadata({level:1,due:1},word)).details,word)
})
test('Добавление не восстанавливает удалённое слово и не перезаписывает ручной контекст',()=>{
  assert.deepEqual(automaticWords([a],b,{'винегрет:3':{due:0}}),[])
  assert.deepEqual(automaticWords([a],b,{id:{due:30,details:{word:'винегрет',pos:3,context:'уже есть'}}}),[])
  assert.deepEqual(automaticWords([a],{...b,notes:undefined},{}),[])
})

test('Ошибка за пределами пяти заполнений не приводит к добавлению, другие пропуски не сдвигают окно',()=>{
  const win=i=>({...a,uid:String(i),notes:[...Array(4).fill(''),'е']})
  const other={...a,uid:'other',notes:['и']}
  const h=[a,win(1),win(2),win(3),other]
  assert.equal(automaticWords(h,b,{}).length,1)
  assert.equal(automaticWords([...h,win(4)],b,{}).length,0)
})

test('Успех в другой позиции слова и правильная строка без черновика не закрывают ошибку в букве',async()=>{
  const {learning,observations,positionTopics}=await import('../engine/learning.ts')
  const {paperById}=await import('../engine/paper.ts')
  const {noteRows}=await import('../engine/wordMemory.ts')
  const rows=[50298,49718,46170,61522,50298,49718].map((number,i)=>{
    const q=paperById.get('reshu-9-'+number)
    const index=noteRows(q).flat().findIndex(x=>x.word==='винегрет')
    const notes=i<4?[...Array(index).fill(''),'и']:undefined
    return {id:q.id,task:9,uid:String(i),date:100+i,correct:true,tags:q.ruleTags,mistakes:[],notes,
      ...observations(q,q.paper.keys[0],false,notes)}
  })
  const state=learning(rows)
  const topic=id=>positionTopics(paperById.get(id)).find(x=>x.includes('винегрет'))
  assert.notEqual(topic(rows[0].id),topic(rows[2].id))
  assert.equal(state.get(topic(rows[0].id)).wins.size,0)
  assert.equal(state.get(topic(rows[2].id)).wins.size,2)
})
