import test from 'node:test'
import assert from 'node:assert/strict'
import * as feed from '../engine/sharedFeed.ts'
import {paperPool} from '../engine/paper.ts'
import {stressPool} from '../engine/stress.ts'
import {noteRows} from '../engine/wordMemory.ts'
import {frameKey} from '../engine/feed.ts'

const day=86400000, now=Date.UTC(2026,10,20,12)
const card=(id,tag='intro',taskNumber=18)=>({id,ruleTags:[tag],taskNumber,key:'official',answers:[1],sentence:id})
const answer=(q,date=now,wrong,more={})=>({id:q.id,uid:q.id+'/'+date,task:q.taskNumber,tags:q.ruleTags,
  date,seconds:20,correct:!wrong,mistakes:wrong?[{kind:'missing',tag:wrong}]:[],...more})
const pick=(pool,history=[],time=now,options)=>feed.autoDeck(pool,{history,saved:[]},time,options)[0]
const a=card('a'),b=card('b'),c=card('c'),other=card('other','sub',19)

test('Откат сохраняет исходный порядок и ключи кадров, смена версии не меняет историю',()=>{
  const progress={history:[answer(a,now,'intro')],saved:[]}
  const pool=[a,other,b],copy=structuredClone({pool,progress})
  const deck=feed.autoDeck(pool,progress,now,{legacy:true})
  assert.deepEqual(deck.map(frameKey),['b','other'])
  assert.equal(deck[0].choice?.algorithm,'baseline-79f35be')
  assert.deepEqual(deck,feed.baselineAutoDeck(pool,progress,now))
  assert.equal(feed.autoDeck(pool,progress,now,{v3:true})[0].choice.algorithm,'transfer-v3')
  assert.deepEqual({pool,progress},copy)
})

test('На новой карточке отрабатывается именно пропущенное соответствие №8 и №22',()=>{
  for(const n of [8,22]){
    const pool=paperPool.filter(q=>q.taskNumber===n)
    const missed=pool[0].ruleTags[2]
    const q=pick(pool,[answer(pool[0],now,missed)])
    assert.ok(q.ruleTags.includes(missed))
    assert.equal(q.choice?.target,missed)
    assert.equal(q.choice.kind,'transfer')
    assert.notEqual(q.id,pool[0].id)
  }
})

test('Черновик отличает неверный пропуск от переноса цифр и неполной информации',()=>{
  for(let n=9;n<=15;n++){
    const q=paperPool.find(x=>x.taskNumber===n)
    const twin={...q,id:q.id+'-next'}
    const fields=noteRows(q).flat(),right=fields.map(f=>f.expected)
    const wrong=n<=12?(right[0]==='а'?'о':'а'):n===15?(right[0]==='н'?'нн':'н'):(right[0]==='слитно'?'раздельно':'слитно')
    const choose=(notes,miss=q.ruleTags[0])=>pick([q,twin],[answer(q,now,miss,{notes})]).choice
    const badLetter=choose([wrong],null)
    assert.equal(badLetter?.target,'№'+n+' · «'+fields[0].word+'» · '+(fields[0].pos+1))
    assert.match(choose(right).reason,/цифр/)
    for(const notes of [[right[0]],undefined]){
      assert.equal(choose(notes).kind,'diagnostic')
      assert.doesNotMatch(choose(notes).reason,/цифр/)
    }
  }
})

test('Последний чистый пример остаётся на семь суток от самостоятельной отработки',()=>{
  const h=[answer(a,now-2*day,'intro'),answer(a,now-day),answer(b)]
  const pool=[a,b,c,other]
  assert.equal(pick(pool,h,now+7*day-1).id,'other')
  const deferred=pick(pool,h,now+7*day)
  assert.equal(deferred.id,'c')
  assert.equal(deferred.choice?.kind,'delayed')
  assert.equal(deferred.choice.target,'intro')
  const early={...h[2],hintUsed:true}
  assert.equal(pick(pool,[...h.slice(0,2),early]).choice.kind,'transfer')
})

test('Знакомый фрагмент не участвует в проверке переноса, порядок пула не решает ничью',()=>{
  const h=[answer(a,now,'intro')]
  const options={exposed:new Set(['b'])}
  for(const pool of [[a,b,c],[c,a,b]]){
    assert.equal(pick(pool,h,now,options).id,'c')
    assert.equal(pick(pool,h,now,{exposed:new Set(['b','c'])}).choice?.kind,'exposed')
  }
  assert.equal(pick([b,c]).id,pick([c,b]).id)
  assert.equal(pick([{...b,key:'pending'}]),undefined)
})

test('Общий текст объединяет №1 и №3, а также блок №23–26 без ложного переноса',()=>{
  for(const [n,m] of [[1,3],[23,24]]){
    const start=paperPool.find(q=>q.taskNumber===n&&paperPool.some(r=>r.taskNumber===m&&q.paper.body===r.paper.body))
    const next=paperPool.find(q=>q.taskNumber===m&&q.paper.body===start.paper.body)
    const q=pick([other,start,next],[answer(start)])
    assert.equal(q.id,next.id)
    assert.equal(q.choice?.kind,'passage')
    assert.ok(feed.samePassage(q,start))
    assert.equal(pick([next],[answer(start),answer(other)]).choice.kind,'passage')
  }
})

test('При исчерпании выдаётся один уместный повтор с отдельным кадром и без зацикливания',()=>{
  const h=[answer(a,now-2*day)]
  const q=pick([a],h)
  assert.equal(q?.choice?.kind,'exhausted')
  assert.equal(frameKey(q),'retry:'+h[0].uid)
  assert.equal(pick([a],[...h,answer(q)]),undefined)
  assert.equal(pick([a],[answer(a,now,'intro')]),undefined)
})

test('За 60 ходов при 120 словах и 40 ошибках остаются повторы, новые слабые и редкие темы',()=>{
  const words=stressPool.slice(0,120)
  const failed=Array.from({length:40},(_,i)=>card('old'+i,'topic'+i,16))
  const fresh=failed.map((q,i)=>card('fresh'+i,q.ruleTags[0],16))
  const rare=Array.from({length:30},(_,i)=>card('rare'+i,'new'+i,17+i%5))
  const pool=[...words,...failed,...fresh,...rare]
  const history=[...words.map(q=>answer(q,now-10*day)),...failed.map(q=>answer(q,now-8*day,q.ruleTags[0]))]
  const choices=[]
  for(let i=0;i<60;i++){
    const q=pick(pool,history,now+i*60000)
    choices.push(q)
    history.push(answer(q,now+i*60000))
  }
  for(const kind of ['word','retry','transfer'])assert.ok(choices.filter(q=>q.choice?.kind===kind).length>=5,kind)
  assert.ok(new Set(choices.map(q=>q.taskNumber)).size>=6)
  assert.equal(new Set(choices.map(q=>q.id)).size,60)
})

test('При равной практике стоимость меняет выбор, редкая долгая тема сохраняет свой ход',()=>{
  const samples=(x,y)=>Array.from({length:6},(_,i)=>[
    answer(card('a'+i,'old',18),now-1000+i,undefined,{seconds:x}),
    answer(card('b'+i,'old2',19),now-1000+i,undefined,{seconds:y}),
  ]).flat()
  assert.equal(pick([a,other],samples(20,180)).id,'a')
  assert.equal(pick([a,other],samples(180,20)).id,'other')
})

test('Резерв защищает общий текст от показа через соседний вопрос',()=>{
  const group=paperPool.filter(q=>q.taskNumber===3)
  const [first,practice]=group
  const reserve=group.find(q=>q!==first&&q!==practice&&paperPool.some(x=>x.taskNumber===1&&x.paper.body===q.paper.body))
  const sibling=paperPool.find(q=>q.taskNumber===1&&q.paper.body===reserve.paper.body)
  const history=[answer(first,now-1000,first.ruleTags[0]),answer(first,now-500),answer(practice)]
  assert.equal(pick([first,practice,reserve,sibling,other],history).id,other.id)
  assert.equal(pick([first,practice,reserve,sibling],history),undefined)
  assert.equal(pick([first,practice,reserve,sibling],history,now+7*day).id,reserve.id)
})

test('Промежуточный успех и обычный срок не маскируют недельную проверку',()=>{
  const h=[answer(a,now-8*day,'intro'),answer(a,now-8*day+1),answer(b,now-7*day),
    answer(card('later'),now-day),answer(card('extra'),now-day),answer(card('last'),now-day)]
  const q=pick([c,other],h,now,{v3:true})
  assert.equal(q.id,'c')
  assert.equal(q.choice.kind,'delayed')
})

test('Один предлагаемый повтор не запускает автоматическую перепроверку всего решённого банка',()=>{
  const h=[answer(a,now-5*day),answer(b,now-3*day)]
  const repeat=pick([a,b],h)
  assert.equal(repeat.id,'a')
  assert.equal(pick([a,b],[...h,answer(repeat)]),undefined)
})

test('Парное правило после двух промежуточных проверок не вытесняется непрерывной отработкой',()=>{
  const h=[answer(a,now-3000,'intro'),answer(other,now-2000),answer(card('once','single',16),now-1000)]
  const pair=card('pair','false')
  assert.equal(pick([a,b,pair],h).id,'pair')
})

test('Неоднозначное отсутствие всех пяти соответствий приводит к диагностике',()=>{
  const group=paperPool.filter(q=>q.taskNumber===22)
  const q=group[0]
  const missed=answer(q,now,q.ruleTags[0],{mistakes:q.ruleTags.map(tag=>({tag,kind:'missing'}))})
  assert.equal(pick(group,[missed]).choice.kind,'diagnostic')
})

test('В мини-вставку нельзя передать последний пример раньше срока основного задания',()=>{
  const progress={history:[answer(a,now-4000,'intro'),answer(b)],saved:[]}
  assert.equal(typeof feed.reservedIds,'function')
  assert.deepEqual([...feed.reservedIds([a,b,c,other],progress,now,{v3:true})],['c'])
  assert.deepEqual([...feed.reservedIds([a,b,c,other],progress,now+7*day,{v3:true})],[])
  assert.deepEqual([...feed.reservedIds([a,b,c,other],progress,now,{legacy:true})],[])
})

test('Большой долг отложенных проверок оставляет место свежей отработке и поддержанию',()=>{
  const words=stressPool.slice(0,120)
  const history=words.map(q=>answer(q,now-30*day))
  const pool=[...words]
  for(let i=0;i<50;i++){
    const delayed=card('d'+i,'d'+i,17)
    const failed=card('f'+i,'f'+i,18)
    const review=card('r'+i,'r'+i,19)
    pool.push(delayed,failed,{...failed,id:'next'+i},review,card('unseen'+i,'u'+i,20))
    history.push(answer({...delayed,id:'old'+i},now-20*day,delayed.ruleTags[0]),
      answer({...delayed,id:'trained'+i},now-10*day),
      answer(failed,now-9*day,failed.ruleTags[0]),
      answer({...review,id:'known'+i},now-8*day))
  }
  history.sort((a,b)=>a.date-b.date)
  const choices=new Set()
  for(let i=0;i<60;i++){
    const q=pick(pool,history,now+i*60000)
    choices.add(q.choice.kind)
    history.push(answer(q,now+i*60000))
  }
  for(const kind of ['word','retry','transfer','review','coverage','delayed'])assert.ok(choices.has(kind),kind)
})

test('Ход охвата не отдаёт текст созревшей проверки соседнему заданию',()=>{
  const group=paperPool.filter(q=>q.taskNumber===3)
  const [first,practice]=group
  const reserve=group.find(q=>q!==first&&q!==practice&&paperPool.some(x=>x.taskNumber===1&&x.paper.body===q.paper.body))
  const sibling=paperPool.find(q=>q.taskNumber===1&&q.paper.body===reserve.paper.body)
  const history=[answer(first,now-9*day,first.ruleTags[0]),answer(practice,now-8*day),
    answer(other,now-day),answer(card('last','other',16))]
  const q=pick([reserve,sibling],history)
  assert.equal(q.id,reserve.id)
  assert.equal(q.choice.kind,'delayed')
})
test('Поздняя мини-карточка не отменяет завершённую отработку',()=>{
 const history=[answer(a,now-9*day,'intro'),answer(a,now-9*day+1),answer(b,now-8*day)]
 const options={v3:true,exposures:new Map([[b.id,now-day]])}
 assert.equal(pick([a,b,c],history,now,options).choice.kind,'delayed')
 options.exposures.set(b.id,now-10*day)
 assert.equal(pick([a,b,c],history,now,options).choice.kind,'transfer')
})
test('Срок слова не разрывает блок №23 и №24',()=>{
 const start=paperPool.find(q=>q.taskNumber===23&&paperPool.some(r=>r.taskNumber===24&&feed.samePassage(r,q)))
 const next=paperPool.find(q=>q.taskNumber===24&&feed.samePassage(start,q))
 const word=stressPool[0]
 assert.equal(pick([start,next,word],[answer(word,now-2*day),answer(start)]).id,next.id)
})
