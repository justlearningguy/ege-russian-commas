import test from 'node:test'
import assert from 'node:assert/strict'
import {progressExport} from '../engine/analysis.ts'
import {mergeProgress} from '../engine/storage.ts'

const row=(uid,correct=false)=>({
  uid,id:'item-'+uid,task:16,tags:['single'],seconds:16,date:1700000000000+Number(uid)*100,
  correct,mistakes:correct?[]:[{tag:'single',kind:'missing'}]
})
const exam=(attempt,fields={})=>({uid:'check-'+attempt.uid,date:attempt.date,detail:{
  kind:'exam',unknown:false,pending:false,attempt,correct:attempt.correct,...fields
}})
const correction=(a,correct,fields={})=>exam({...a,correct},{kind:'correction',...fields})

test('Выгрузка считает подтверждённые исправления один раз по первой попытке, без домыслов о подсказке',()=>{
  const history=['1','2','3','4'].map(id=>row(id))
  const [a,b,c,d]=history
  const fixed=correction(a,true,{usedHint:false})
  const checks=[fixed,{...fixed,uid:'duplicate'},correction(b,false,{usedHint:true}),correction(c,true),
    correction(d,true,{pending:true}),correction(row('9'),true),correction({...d,id:'other'},true),exam(d,{kind:'quick'}),{detail:null}]
  const {analysis}=progressExport({history,saved:[]},checks,{})
  assert.deepEqual(analysis.totals.corrections,{
    withoutHint:{total:1,correct:1},withHint:{total:1,correct:0},hintUnknown:{total:1,correct:1}
  })
  assert.equal(analysis.totals.errors,4)
  assert.equal(analysis.totals.logged,0)
})

test('Номера, правила, метки, «Не знаю» и смены ответа различаются, сырой журнал не меняется',()=>{
  const a=row('1'),b=row('2'),c=row('3',true)
  const checks=[exam(a,{revision:'worsened',answer:{draft:'текст ученика'}}),exam(b,{unknown:true,revision:'worsened'}),
    exam(c,{revision:'improved'}),exam(c,{revision:'improved'})]
  const source={saved:['saved'],history:[c,b,a]}
  const before=structuredClone({source,checks})
  const result=progressExport(source,checks,{1:['rush','rule','rush'],2:'guess',3:'rush'})
  const {analysis,...raw}=JSON.parse(JSON.stringify(result))
  assert.deepEqual(raw,{...source,checks,causes:{1:['rush','rule'],2:'guess'}})
  assert.deepEqual(before,{source,checks})
  assert.equal(analysis.version,1)
  const task=analysis.byTask['16']
  assert.equal(task.total,3)
  assert.equal(task.logged,3)
  assert.equal(task.errors,2)
  assert.equal(task.unknown,1)
  assert.deepEqual(task.causes,{rush:1,rule:1,guess:1})
  assert.deepEqual(task.rules.single,{missing:1,extra:0})
  assert.deepEqual(task.revisions,{worsened:1,improved:1,unchanged:0,rightToRight:0,wrongToWrong:0})
  assert.ok(!JSON.stringify(analysis).includes('текст ученика'))
  assert.deepEqual(analysis.totals.revisions,task.revisions)
  for(const key of ['repeats','transfer','pace','sessions'])assert.ok(analysis[key])
})

test('Старые выгрузки и повторный импорт сохраняют историю, новая сводка не зависит от импортных итогов',t=>{
  // Compare identical reporting cutoffs independently of wall-clock speed.
  t.mock.method(Date,'now',()=>Date.UTC(2026,6,1))
  const legacy={history:[row('1')],saved:['item-1']}
  const previous=progressExport(legacy,[],{1:'rule'})
  const restored=mergeProgress(legacy,{...previous,analysis:{version:999,totals:{total:1000}}})
  assert.deepEqual(restored,legacy)
  assert.deepEqual(progressExport(restored,previous.checks,previous.causes),previous)
  assert.equal(previous.analysis.totals.logged,0)
  assert.equal(previous.analysis.totals.revisions.unchanged,0)
  assert.equal(progressExport({history:[],saved:[]},[],null).analysis.totals.total,0)
})

test('Неверный ответ после верного черновика отличается от ошибки в словах',async()=>{
  const {paperById}=await import('../engine/paper.ts')
  const {noteRows}=await import('../engine/wordMemory.ts')
  const q=paperById.get('reshu-9-50298')
  const notes=noteRows(q).flat().map(f=>f.expected)
  const history=[notes,[...notes.slice(0,-1),'?'],[]].map((n,i)=>({...row(String(i+1)),id:q.id,task:9,notes:n,tags:q.ruleTags}))
  const {analysis}=progressExport({history,saved:[]},history.map(a=>exam(a)),{})
  assert.equal(analysis.byTask[9].correctWorksheetWrongAnswer,1)
})

test('Самостоятельный повтор после показа ответа требует подтверждения показа и следующего ответа без подсказки',()=>{
  const a=row('1'),b=row('2'),c=row('3'),d=row('4'),e=row('5')
  const next=(attempt,n)=>({...row(n,true),id:attempt.id})
  const checks=[{uid:'view',date:a.date+1,detail:{kind:'review',attemptUid:a.uid}},
    correction(b,false),correction(c,true,{usedHint:false}),exam(d,{unknown:true})]
  const history=[a,b,c,d,e,next(a,'6'),next(b,'7'),next(c,'8'),{...next(d,'9'),hintUsed:true},next(e,'10')]
  const {analysis}=progressExport({history,saved:[]},checks,{})
  assert.deepEqual(analysis.byTask[16].afterReview,{shown:3,total:2,correct:2})
  assert.deepEqual(analysis.totals.afterReview,analysis.byTask[16].afterReview)
  assert.equal(analysis.legend.rules.single,'Одиночные союзы')
  assert.equal(analysis.legend.causes.rush,'Поторопился')
})

test('Журнал до объединения карточек сопоставляется без перезаписи старого ID',()=>{
  const a={...row('1'),id:'B8B145-1'}
  const check=exam(a,{unknown:true})
  const exported=progressExport({history:[{...a,id:'sh-61101'}],saved:[]},[check],{})
  assert.equal(exported.analysis.totals.unknown,1)
  assert.equal(exported.checks[0].detail.attempt.id,'B8B145-1')
})

test('Повреждённый черновик не мешает выгрузке остальных данных',()=>{
  const history=[{...row('1'),id:'reshu-9-50298',task:9,notes:[1]}]
  const data=progressExport({history,saved:[]},[],{})
  assert.deepEqual(data.history,history)
  assert.equal(data.analysis.totals.correctWorksheetWrongAnswer,0)
})

test('Даже при невозможности анализа экспорт сохраняет исходные записи',()=>{
  const history=[{...row('1'),mistakes:[null]}]
  const checks=[exam(history[0])]
  const data=progressExport({history,saved:['a']},checks,{1:'rush'})
  assert.equal(data.analysis.unavailable,true)
  assert.deepEqual(data.history,history)
  assert.deepEqual(data.checks,checks)
  assert.deepEqual(data.saved,['a'])
  assert.deepEqual(data.causes,{1:'rush'})
})
