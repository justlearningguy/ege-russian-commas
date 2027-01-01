import test from 'node:test'
import assert from 'node:assert/strict'
import {checkpoint,restore} from '../engine/resume.ts'
import {builtIn} from '../engine/storage.ts'
import {comparePaper} from '../engine/paper.ts'
import {progressExport} from '../engine/analysis.ts'

test('Выбранная до обновления версия не подменяется при восстановлении черновика',()=>{
 const q=builtIn.find(q=>q.taskNumber===8)
 const choice={algorithm:'old',kind:'transfer',target:q.ruleTags[0],reason:'Перенос',build:'loaded',bank:'v1'}
 const s={mode:'auto',tag:'',review:false,index:0,deck:[{...q,choice}],frames:{},draft:'1',selected:[],serial:0,result:null}
 const restored=restore(JSON.parse(JSON.stringify(checkpoint(s))),'auto',[q],[],()=>({...s,deck:[q]}))
 assert.deepEqual(restored.deck[0].choice,choice)
})
for(const task of [8,22])test('Нарушение формы ответа №'+task+' не даёт полного или частичного зачёта',()=>{
 const q=builtIn.find(q=>q.taskNumber===task),key=q.paper.keys[0]
 for(const attempt of [key+'1',key.slice(1),key.slice(0,4)+'x']){
  const r=comparePaper(q,attempt)
  assert.equal(r.correct,false)
  assert.equal(r.points,0)
 }
 assert.equal(comparePaper(q,key).points,2)
 const miss=[...key].map(c=>c==='1'?'2':'1').join('')
 for(const n of [1,2,3,4,5])assert.equal(comparePaper(q,miss.slice(0,n)+key.slice(n)).points,n<3?1:0)
})
test('Даты экспорта и ответа разделены, неподтверждённый ключ не участвует в сводке',()=>{
 const q=builtIn.find(q=>q.key==='pending')
 const a={id:q.id,task:q.taskNumber,date:1,tags:q.ruleTags,correct:true,seconds:2,mistakes:[],uid:'abc'}
 const r=progressExport({history:[a],saved:[]},[],{})
 assert.equal(r.analysis.totals.total,0)
 assert.ok(r.analysis.asOf>1)
 assert.deepEqual(r.history,[a])
})
test('Показ фрагмента без отправки считается знакомством и не добавляет проверку ЕГЭ',async()=>{
 const {exposureIndex}=await import('../engine/provenance.ts')
 const rows=[{date:5,detail:{kind:'quick',card:{id:'reshu-12-105-2'}}},{date:2,detail:{kind:'exposure',id:'reshu-12-105'}}]
 assert.equal(exposureIndex(rows).get('reshu-12-105'),2)
 assert.equal(progressExport({history:[],saved:[]},rows,{}).analysis.totals.total,0)
})
test('Повтор по кнопке не сохраняет назначение недельного контроля',async()=>{
 const {manualChoice}=await import('../engine/provenance.ts')
 const q=manualChoice({...builtIn[0],choice:{kind:'delayed',reason:'x',algorithm:'transfer-v3'}},'repeat')
 assert.equal(q.choice.kind,'repeat')
 assert.equal(q.choice.algorithm,'manual')
 assert.ok(q.choice.bank)
})
test('Даты ответа, синхронизации и экспорта различимы',()=>{
 const r=progressExport({history:[],saved:[]},[],{},123456)
 assert.equal(r.analysis.syncedAt,123456)
 assert.ok(r.analysis.asOf>r.analysis.syncedAt)
 assert.equal(progressExport({history:[],saved:[]},[],{}).analysis.syncedAt,null)
})
test('№9–15 при ошибке в строке ни одно незаполненное слово не объявляется ошибочным',async()=>{
 const {observations}=await import('../engine/learning.ts')
 for(let n=9;n<=15;n++){
  const q=builtIn.find(q=>q.taskNumber===n)
  for(const unknown of [true,false])assert.deepEqual(observations(q,'',unknown),{})
 }
})
