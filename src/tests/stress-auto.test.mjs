import test from 'node:test'
import assert from 'node:assert/strict'
import { stressPool, stressGroups } from '../engine/stress.ts'
import { base, mergeProgress, validExercise } from '../engine/storage.ts'
import { slotsFor, solution, makeDeck, compare, coverage } from '../engine/training.ts'
import { recommend } from '../engine/recommendation.ts'

test('№4 — у всех карточек единственная ударная гласная и доступный фильтр', () => {
  assert.equal(stressPool.length,229)
  assert.equal(new Set(stressPool.map(q=>q.id)).size,229)
  for (const q of stressPool) {
    assert.ok(validExercise(q),q.id)
    assert.equal(solution(q).match(/[АЕЁИОУЫЭЮЯ]/g)?.length,1)
    assert.ok(slotsFor(q).includes(q.answers[0]))
    for (const pos of slotsFor(q)) {
      const result = compare(q,[pos])
      assert.equal(result.correct,solution(q)[pos] === q.sentence[pos].toUpperCase(),q.id)
      assert.equal(result.mistakes.length,result.correct ? 0 : 1)
    }
  }
  const count = stressGroups.map(g => makeDeck(stressPool,4,g.id,{history:[],saved:[]}).length)
  assert.ok(count.every(n=>n>0))
  assert.equal(count.reduce((a,b)=>a+b),230)
  assert.deepEqual(stressPool.filter(q=>q.sentence==='отзыв').map(q=>q.stress.context).sort(),['о книге','посла из страны'])
})
test('№4 — перенос прогресса, закладки, ошибки и отсутствие повторов',()=>{
  const q=stressPool[0]
  const attempt={task:4,id:q.id,uid:'one',date:Date.now(),seconds:3,tags:q.ruleTags,...compare(q,[0])}
  const progress=mergeProgress({history:[],saved:[]},{history:[attempt],saved:[q.id]})
  for (const mode of ['mistakes','saved']) assert.deepEqual(makeDeck(stressPool,mode,'',progress),[q])
  assert.equal(coverage(stressPool,progress.history)[0].errors,1)
  assert.ok(!makeDeck(stressPool,'auto','',progress).includes(q))
})
test('Авто меняет номера на протяжении 40 пропусков и помнит недавние пропуски при перезапуске',()=>{
  const pool = [...base,...stressPool]
  const seen=[]
  let rest=pool
  for(let i=0;i<40;i++){
    const [next,...tail]=recommend([],rest,Date.now(),seen).deck
    assert.notEqual(next.taskNumber,seen.at(-1)?.taskNumber)
    seen.push(next)
    rest=tail
  }
  assert.equal(new Set(seen.map(q=>q.id)).size,40)
  assert.equal(new Set(seen.map(q=>q.taskNumber)).size,7)
  assert.ok(!seen.slice(-12).includes(recommend([],pool,Date.now(),seen).deck[0]))
})
const now=Date.now()
const sample=(id,tag,seconds,failed=false,task=17)=>({
  id,task,seconds,date:now,correct:!failed,tags:[tag],mistakes:failed?[{tag,kind:'missing'}]:[]
})
const card=(tag,taskNumber=17)=>({id:tag,taskNumber,ruleTags:[tag]})
test('Авто учитывает время по правилу и долю ошибок номера для новых тем',()=>{
  const deck=[card('a'),card('b')]
  const choose=(a,b)=>recommend([sample('1','a',a),sample('2','b',b)],deck,now).reason.tag
  assert.equal(choose(90,10),'a')
  assert.equal(choose(10,90),'b')
  const fresh=[card('new17'),card('new18',18)]
  const history=[sample('1','a',5),sample('2','b',5,true,18),sample('3','c',5,false,19)]
  assert.equal(recommend(history,fresh,now).reason.tag,'new18')
})
test('Авто различает ошибку с первой попытки и ошибку при повторении',()=>{
  const deck=[card('a'),card('b')]
  // Identical recent results for both rules. Only the first encounter differs.
  const rank=failed=> {
    const h=[sample('x','a',5,failed),sample('y','b',5,!failed)]
    for(let i=0;i<21;i++) h.push(sample('x','a',5),sample('y','b',5))
    return recommend(h,deck,now).reason.tag
  }
  assert.equal(rank(true),'a')
  assert.equal(rank(false),'b')
})
test('Медленный ответ влияет на выбор слабее, чем точное совпадение правила',()=>{
  const history=[sample('1','slow',180),sample('2','fast',10)]
  const targeted={...card('fast'),focus:{1:'fast'}}
  assert.equal(recommend(history,[card('slow'),targeted],now).reason.tag,'fast')
  assert.equal(recommend(history,[card('slow'),card('fast')],now).reason.tag,'slow')
})
test('Авто сравнивает скорость с личной медианой каждого номера',()=>{
  const history=[]
  for(let i=0;i<5;i++) {
    history.push(sample('long'+i,'long',120,false,16),sample('short'+i,'short',10,false,17))
  }
  history.push(sample('a','a',60,false,16),sample('b','b',25,false,17),sample('c','c',12,false,18))
  assert.equal(recommend(history,[card('a',16),card('b',17)],now).reason.tag,'b')
})

test('Авто переключается на новую тему после четырёх попыток даже при накопленных ошибках',()=>{
  const h=[sample('x','weak',20,true),sample('y','weak',20,true),sample('z','other',15,true,18),sample('w','weak',15,true)]
  const unseen=card('unseen',19)
  const pool=[card('weak'),card('other',18),unseen]
  assert.equal(recommend(h,pool,now).deck[0],unseen)
  assert.notEqual(recommend(h,pool,now,[unseen],true).deck[0],unseen)
})

test('Новые темы не вытесняют интервальное повторение №4 даже в ход смены номера',()=>{
  const words=stressPool.slice(0,4)
  const h=words.map(q=>({...sample(q.id,q.ruleTags[0],5,false,4),date:now-3*86400000}))
  const pool=[...words,...base.slice(0,20)]
  const repeats=[]
  for(let i=0;i<15;i++){
    const deck=makeDeck(pool,'auto','',{history:h,saved:[]})
    const q=recommend(h,deck,now).deck[0]
    if(q.stress) repeats.push(i)
    h.push(sample(q.id,q.ruleTags[0],5,false,q.taskNumber))
  }
  assert.deepEqual(repeats,[0,7,14])
})

test('Авто охватывает нетронутые номера даже при постоянных ошибках в пяти номерах',()=>{
  const history=[]
  const pool=[]
  for(let n=1;n<=26;n++){
    if(n<=5) for(let i=0;i<12;i++) history.push(sample(n+'-'+i,'rule'+n,30,true,n))
    for(let i=0;i<35;i++) pool.push({...card('rule'+n,n),id:n+'-new-'+i})
  }
  const selected=[]
  for(let i=0;i<35;i++){
    const q=recommend(history,pool,now).deck[0]
    pool.splice(pool.indexOf(q),1)
    selected.push(q.taskNumber)
    history.push(sample(q.id,q.ruleTags[0],30,q.taskNumber<=5,q.taskNumber))
  }
  const discoveries=new Set(selected.filter(n=>n>5)).size
  assert.ok(discoveries>=14 && discoveries<=20)
  assert.ok(selected.filter(n=>n<=5).length>=5)
  assert.ok(selected.filter(n=>n>5).length>discoveries)
})

test('Даже повторы одной сложной карточки дают приоритет номерам с малым числом попыток',()=>{
  const history=Array.from({length:25},()=>sample('retry','weak',30,true,16))
  history.push(sample('x','rare',20,false,17),sample('y','rare',20,false,17),sample('z','other',20,false,18))
  const pool=[card('weak',16),card('rare',17)]
  assert.equal(recommend(history,pool,now).deck[0].taskNumber,17)
})

test('Новый профиль с одними ошибками получает и новые номера, и закрепление',()=>{
  const h=[]
  const pool=Array.from({length:26},(_,i)=>card('rule'+i,i+1))
  for(let i=0;i<26;i++){
    const deck=pool.map(q=>({...q,id:q.id+'-'+i}))
    const next=recommend(h,deck,now).deck[0]
    h.push(sample(next.id,next.ruleTags[0],20,true,next.taskNumber))
  }
  const distinct=new Set(h.map(a=>a.task)).size
  assert.ok(distinct>=12 && distinct<22, String(distinct))
})
