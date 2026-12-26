import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {builtIn} from '../engine/storage.ts'
import {unchanged,oneError,proofCard,correction,difficultyFit} from '../engine/practice.ts'
import {compare,slotsFor} from '../engine/training.ts'
import {checkpoint,restore} from '../engine/resume.ts'
import {sessionSummary} from '../engine/feed.ts'

test('Каждая исходная фраза «Найди ошибку» отличается от ключа на один доступный знак',()=>{
  let count=0,insert=0,remove=0
  for(const q of builtIn){
    const item=proofCard([q],[],[],()=>0)
    if(!item)continue
    count++
    for(const card of [item,proofCard([q],[],[],()=>.99)]){
      assert.ok(q.taskNumber>=16&&q.taskNumber<=20)
      const {missing,extra,correct}=compare(q,card.initial)
      assert.equal(correct,false,q.id)
      assert.equal(missing.length+extra.length,1,q.id)
      assert.ok(slotsFor(q).includes([...missing,...extra][0]),q.id)
      insert+=missing.length
      remove+=extra.length
      assert.ok(compare(q,card.selected.filter(x=>!extra.includes(x)).concat(missing)).correct)
    }
  }
  assert.ok(count>300&&insert&&remove)
  assert.equal(proofCard([],[]),undefined)
})
test('В мини-тренировке можно вернуться к ошибке, но соседние карточки разные',()=>{
  const pool=builtIn.filter(q=>proofCard([q],[]))
  const history=[{id:pool[1].id,correct:false}]
  assert.equal(proofCard(pool,history,[],()=>0).id,pool[1].id)
  assert.notEqual(proofCard(pool,history,[pool[1].id],()=>0).id,pool[1].id)
})
test('Второй ответ восстанавливается отдельно от записанной ошибки',()=>{
  const q=builtIn.find(q=>q.taskNumber===5)
  const first={uid:'first',id:q.id,correct:false,mistakes:[{kind:'missing',tag:q.ruleTags[0]}]}
  const second={uid:first.uid,selected:[],draft:'мимо'}
  const base=()=>({mode:5,tag:'',index:0,deck:[q],frames:{},review:false,selected:[],result:null})
  const save=s=>JSON.parse(JSON.stringify(checkpoint(s)))
  assert.ok(unchanged(second,[],'мимо '))
  assert.ok(unchanged({selected:[1,2]},[2,1]))
  assert.ok(!unchanged({selected:[1,2]},[1]))
  const pending=save({...base(),second,draft:'черновик'})
  assert.equal(restore(pending,5,[q],[],base),undefined)
  const s=restore(pending,5,[q],[first],base)
  assert.equal(s.result,null)
  assert.deepEqual(s.second,second)
  const draft=q.paronym.keys[0]
  const result=correction(first,q,[],draft)
  const done=restore(save({...s,draft,result,second:{...second,done:true}}),5,[q],[first],base)
  assert.equal(done.result.correct,true)
  assert.equal(first.correct,false)
  assert.deepEqual(sessionSummary([q],done.frames),{score:0,skipped:0})
})
test('Сообщение об одной ошибке учитывает конкретные позиции',()=>{
  const q=builtIn.find(q=>q.taskNumber===17&&q.answers.length>1&&!q.alternative)
  assert.ok(oneError(q,q.answers.slice(1)))
  assert.ok(!oneError(q,q.answers.slice(2)))
  assert.ok(!oneError(q,q.answers))
})
test('Сложность меняется внутри номера по первым ответам, без влияния на интервалы ударений',()=>{
  const easy={taskNumber:17,sentence:'Тихо.',answers:[],ruleTags:['a']}
  const hard={...easy,sentence:'слово '.repeat(130)}
  const pool=[easy,hard]
  const rows=correct=>Array.from({length:10},(_,id)=>({task:17,id:String(id),correct}))
  const low=difficultyFit(rows(false),pool),high=difficultyFit(rows(true),pool)
  assert.ok(low(easy)>low(hard))
  assert.ok(high(hard)>high(easy))
  assert.equal(difficultyFit([...rows(false),...rows(true)],pool)(hard),low(hard))
  assert.equal(difficultyFit(rows(true).map(r=>({...r,task:18})),pool)(hard),difficultyFit([],pool)(hard))
  assert.ok(difficultyFit(rows(true).map(r=>({...r,hintUsed:true})),pool)(hard)<high(hard))
  assert.equal(difficultyFit([],pool.map(q=>({...q,taskNumber:4})))({...easy,taskNumber:4}),0)
})
test('Различаются и длинные тексты, даже если оба превышают 1700 символов',()=>{
  const a={taskNumber:24,ruleTags:['a'],paper:{body:'слово '.repeat(400),ask:'тип речи'}}
  const b={...a,paper:{...a.paper,body:'слово '.repeat(800)}}
  const fit=difficultyFit([],[a,b])
  assert.ok(fit(a)>fit(b))
})
test('У всех номеров есть конспекты. Ссылки покрывают 228 материалов каталога',()=>{
  const guide=JSON.parse(readFileSync(new URL('../data/shk-guide.json',import.meta.url)))
  const ids=new Set()
  for(let n=1;n<=28;n++){
    assert.ok(guide[n].length)
    for(const row of guide[n]){
      assert.ok(row.title&&row.text.length>30&&row.links.length)
      for(const [id,title] of row.links){
        assert.ok(Number.isInteger(id)&&title)
        ids.add(id)
      }
    }
  }
  assert.equal(ids.size,228)
})
