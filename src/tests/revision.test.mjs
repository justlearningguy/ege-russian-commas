import test from 'node:test'
import assert from 'node:assert/strict'
import {revisionTracker} from '../engine/revision.ts'

const choice={taskNumber:16,answers:[2],alternative:[3],ruleTags:['a']}
const word={taskNumber:5,paronym:{keys:['ледяной']},answers:[2],ruleTags:['a']}
function revision(q,edits,submittedAt){
  const tracker=revisionTracker(q)
  for(const [at,value] of edits){
    const selection=Array.isArray(value)
    tracker.observe(selection?value:[],selection?'':value,at)
  }
  return tracker.result(submittedAt)
}

test('две секунды считаются от последнего изменения и только по активному времени карточки',()=>{
  const edits=[[500,[]],[4000,[1]],[5800,[2]],[6600,[2]]]
  assert.equal(revision(choice,edits,7799),undefined)
  assert.equal(revision(choice,edits,7800),'unchanged')
  assert.equal(revision(choice,[[100,[1]],[2099,[2]]],2100),undefined)
  assert.equal(revision(choice,[[100,[1]],[2100,[2]]],2100),'improved')
})

test('первая устойчивая версия сохраняется после других решений, включая снятие отметки',()=>{
  assert.equal(revision(choice,[[0,[2]],[2000,[]],[2200,[1]],[5000,[4]]],9000),'worsened')
  assert.equal(revision(choice,[[0,[1]],[2000,[2]],[4000,[4]]],9000),'wrongToWrong')
  assert.equal(revision(choice,[[0,[2]],[2000,[1]],[5000,[2]]],5100),'unchanged')
  assert.equal(revision(choice,[[0,[2]],[2000,[1]],[5000,[1,2]],[7100,[2]]],7200),'unchanged')
  assert.equal(revision(choice,[[0,[3]],[2000,[2]]],2100),'rightToRight')
})

test('простое добавление к набору не считается сменой решения, порядок отметок неважен',()=>{
  const edits=[[0,[2]],[2100,[1,2]]]
  assert.equal(revision(choice,edits,2200),undefined)
  assert.equal(revision(choice,edits,4100),'unchanged')
  assert.equal(revision(choice,[...edits,[4200,[2]]],4300),'improved')
  assert.equal(revision(choice,[[0,[2,1]],[2000,[1,2]]],2100),'unchanged')
  assert.equal(revision(choice,[[0,[1]],[2000,[1,2]],[2100,[2]]],2200),'improved')
})

test('допечатывание слова не считается изменением, замена слова сравнивается с ключом',()=>{
  const edits=[[0,'лед'],[2000,'ледяной']]
  assert.equal(revision(word,edits,2200),undefined)
  assert.equal(revision(word,edits,4000),'unchanged')
  assert.equal(revision(word,[[0,'ледовый'],[2100,''],[2200,'ЛЕДЯНОЙ']],2300),'improved')
  assert.equal(revision(word,[[0,'ледяной'],[2000,' ЛЕДЯНОЙ ']],2200),'unchanged')
})

test('в №8 и 22 значимы все пять позиций и их порядок',()=>{
  for(const taskNumber of [8,22]){
    const q={taskNumber,paper:{keys:['12345'],left:['А','Б','В','Г','Д'],opts:[]},ruleTags:['a','b','c','d','e']}
    assert.equal(revision(q,[[0,'1234_'],[3000,'12345']],3200),undefined)
    assert.equal(revision(q,[[0,'21345'],[3000,'12345']],3100),'improved')
  }
})

test('варианты в №9 и 15 сравниваются как набор, в №26 — как номер предложения',()=>{
  for(const taskNumber of [9,15]){
    const q={taskNumber,paper:{keys:['13','24'],opts:taskNumber===9?['а','б','в','г']:undefined},ruleTags:['a']}
    assert.equal(revision(q,[[0,'3'],[3000,'13']],3200),undefined)
    assert.equal(revision(q,[[0,'13'],[3000,'24']],3200),'rightToRight')
    assert.equal(revision(q,[[0,'13'],[3000,'1']],3200),'worsened')
  }
  const q={taskNumber:26,paper:{keys:['13']},ruleTags:['a']}
  assert.equal(revision(q,[[0,'1'],[3000,'13']],3200),undefined)
  assert.equal(revision(q,[[0,'31'],[3000,'13']],3200),'improved')
})
