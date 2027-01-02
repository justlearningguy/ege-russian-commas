import test from 'node:test'
import assert from 'node:assert/strict'
import {stressPool} from '../engine/stress.ts'
import {makeRound,roundKey,roundId,roundExercise,validRound,wordHistory} from '../engine/stressRound.ts'

const byId=new Map(stressPool.map(q=>[q.id,q]))
const word=marked=>stressPool.find(q=>q.stress.marked===marked)
const words=['бАнты','позвонИт','квартАл','красИвее','тОрты'].map(s=>word(s).id)
const round={words,forms:['бАнты','позвОнит','квартАл','красИвее','тортЫ']}
const day=86400000,now=new Date(2026,8,15,12).getTime()
const attempt=(q,correct,date=now)=>({
  id:q.id,task:4,date,correct,tags:q.ruleTags,uid:q.id+'-'+date,seconds:10,
  mistakes:correct?[]:[{tag:q.ruleTags[0],kind:'missing'}],
})

test('№4 — все слова словника могут попасть в разные позиции пятёрки, ключ зависит от показанных ударений',()=>{
  const positions=new Set(),counts=new Set(),keys=new Set()
  for(const anchor of stressPool){
    const r=makeRound(anchor,[],now)
    assert.deepEqual(makeRound(anchor,[],now),r)
    assert.ok(validRound(r))
    assert.equal(r.words.length,5)
    assert.ok(r.words.includes(anchor.id))
    positions.add(r.words.indexOf(anchor.id))
    assert.equal(new Set(r.forms.map(s=>s.toLowerCase())).size,5)
    const key=[]
    for(const [i,id] of r.words.entries()){
      const q=byId.get(id),form=r.forms[i]
      assert.equal(form.toLowerCase(),q.sentence)
      assert.equal(form.match(/[АЕЁИОУЫЭЮЯ]/g)?.length,1)
      if(form.includes('ё')||q.stress.context)assert.equal(form,q.stress.marked)
      if(form===q.stress.marked)key.push(i+1)
    }
    assert.deepEqual(roundKey(r),key)
    counts.add(key.length)
    keys.add(key.join(''))
  }
  assert.equal(positions.size,5)
  assert.deepEqual([...counts].sort(),[2,3,4])
  assert.ok(keys.size>10)
})

test('№4 — ключ и правила карточки относятся ко всей пятёрке, повтор определяется составом',()=>{
  const anchor=word('позвонИт')
  const q=roundExercise(anchor,round)
  assert.equal(q.id,anchor.id)
  assert.deepEqual(q.stress,anchor.stress)
  assert.deepEqual(q.round,round)
  assert.deepEqual(q.answers,[1,3,4])
  assert.deepEqual(new Set(q.ruleTags),new Set(['stress-noun','stress-verb','stress-adjective','stress-adverb']))
  assert.equal(q.focus[3],'stress-noun')
  assert.equal(q.focus[4],'stress-adjective')
  assert.equal(roundId(round),roundId({words:[...words].reverse(),forms:[...round.forms].reverse()}))
  assert.notEqual(roundId(round),roundId({...round,words:[...words.slice(0,4),word('Отзыв').id]}))
  const longest=stressPool.map(q=>q.id).sort((a,b)=>b.length-a.length).slice(0,5)
  assert.ok(roundId({...round,words:longest}).length<=80)
})

test('№4 — повреждённые пятёрки, подмена слова, двойное ударение и заведомо неверная ё не проходят проверку',()=>{
  assert.ok(validRound(round))
  for(const bad of [null,{},[],{words}, {...round,words:words.slice(1)},
    {...round,words:[...words.slice(0,4),'?']},
    {words:[...words.slice(0,4),words[0]],forms:[...round.forms.slice(0,4),'бАнты']},
    {words:[...words.slice(0,4),word('свЁкла').id],forms:[...round.forms.slice(0,4),'свёклА']},
    {...round,forms:['бантЫ','позвОнит','квАртал','красИвее','тортЫ']},
    {...round,forms:['бАнты','позвонИт','квартАл','красИвее','тОрты']},
    ...['кАша','бантЫЫ','бАнтЫ','Банты','банты',null].map(form=>({words,forms:[form,...round.forms.slice(1)]}))
  ])assert.equal(validRound(bad),false)
})

test('№4 — расписание учитывает пропуски и лишние отметки по словам и сохраняет старую историю',()=>{
  const old=[attempt(word('жилОсь'),true,now-day)]
  assert.equal(wordHistory(old),old)
  const a={...attempt(word('бАнты'),false),stressRound:{...round,answer:[1,2,4],unknown:false}}
  const rows=wordHistory([...old,a])
  assert.equal(rows[0],old[0])
  const expanded=rows.slice(1)
  assert.deepEqual(expanded.map(x=>x.id),words)
  assert.deepEqual(expanded.map(x=>x.correct),[true,false,false,true,true])
  assert.deepEqual(expanded.flatMap(x=>x.mistakes),[{kind:'extra',tag:'stress-verb'},{kind:'missing',tag:'stress-noun'}])
  assert.ok(expanded.every(x=>x.date===now&&!('stressRound' in x)))
  assert.equal(new Set(expanded.map(x=>x.uid)).size,5)
  assert.equal(expanded.reduce((s,x)=>s+x.seconds,0),a.seconds)
  const unknown=wordHistory([{...a,stressRound:{...round,answer:[],unknown:true}}])
  assert.equal(unknown.filter(x=>!x.correct&&x.mistakes.length).length,5)
})

test('№4 — ошибки и слова к повторению получают место вместе с новыми, недавняя пятёрка не повторяется сразу',()=>{
  const due=word('звалА'),error=word('досУг'),anchor=word('жилОсь')
  const history=[attempt(due,true,now-2*day),attempt(error,false,now-2*day),
    {...attempt(word('бАнты'),false),stressRound:{...round,answer:[],unknown:true}}]
  const r=makeRound(anchor,history,now)
  for(const q of [anchor,due,error])assert.ok(r.words.includes(q.id))
  assert.equal(r.words.filter(id=>words.includes(id)).length,0)
  const allDue=stressPool.map(q=>attempt(q,true,now-3*day))
  const many=makeRound(word('свЁкла'),allDue.filter(a=>byId.get(a.id).sentence.includes('ё')),now)
  assert.ok(validRound(many))
})

test('№4 — повреждённые ответы не меняют интервалы слов',()=>{
  const a={...attempt(word('бАнты'),false),id:roundId(round)}
  const invalid=[{...round,answer:[6],unknown:false},{...round,answer:[1,1],unknown:false},
    {...round,answer:null,unknown:false},{...round,words:['?'],answer:[1],unknown:false}]
  assert.deepEqual(wordHistory(invalid.map(stressRound=>({...a,stressRound}))),[])
})

test('№4 — при одинаковом сроке повторения учитываются частота и давность личных ошибок',()=>{
  const pool=stressPool.slice(0,14)
  for(const target of pool){
    const earlier=pool.map(q=>attempt(q,false,now-5*day))
    const recent=attempt(target,false,now-3*day)
    const due=pool.map(q=>attempt(q,true,now-2*day))
    const r=makeRound(word('жилОсь'),[...earlier,recent,...due],now)
    assert.ok(r.words.includes(target.id))
    assert.ok(r.words.some(id=>id!==word('жилОсь').id&&!pool.some(q=>q.id===id)))
  }
})

test('№4 — ошибочный вариант не превращает слово в другую допустимую форму',()=>{
  for(const [anchor,other] of [['началА','начАла'],['сирОты','сиротЫ']]){
    for(let n=0;n<16;n++){
      const history=[{...attempt(word('звалА'),true),uid:'seed'+n}]
      const r=makeRound(word(anchor),history,now)
      assert.ok(!r.forms.includes(other),other)
    }
  }
})
