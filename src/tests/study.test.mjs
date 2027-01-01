import test from 'node:test'
import assert from 'node:assert/strict'
import { builtIn } from '../engine/storage.ts'
import { paperPool, paperReview } from '../engine/paper.ts'
import { readingNotes, breakdown } from '../engine/explanations.ts'
import { lexicalNotes, textEvidence } from '../engine/paperNotes.ts'
import { workshop, navigatorLink } from '../rules/workshop.ts'
import { pairMeaning, editExample, stressNote } from '../engine/wordNotes.ts'

const tasks = (...nums) => paperPool.filter(q=>nums.includes(q.taskNumber))
const review = q => paperReview(q,q.paper.keys[0])
const marked = row => row.quote.split('§').filter((_,i)=>i%2)

test('Теория по каждому номеру содержит правило, пример и объяснение',()=>{
  for(let n=1;n<=26;n++){
    assert.ok(workshop[n].length>=2,n)
    assert.equal(new Set(workshop[n].map(x=>x[0])).size,workshop[n].length)
    assert.equal(new URL(navigatorLink(n)).hostname,'doc.fipi.ru')
    for(const lesson of workshop[n]){
      assert.equal(lesson.length,4)
      assert.ok(lesson.every(s=>s.trim().length>0))
    }
  }
})

test('№4–7 — пояснения и правки относятся к текущей карточке',()=>{
  for(const q of builtIn){
    if(q.stress){
      assert.ok(stressNote(q,q.answers).includes(q.explanation))
      assert.doesNotMatch(stressNote(q,q.answers),/undefined|Вы отметили/)
    }
    if(q.paronym)assert.ok(pairMeaning(q),q.id)
    if(q.lexical||q.grammar){
      const corrected=editExample(q)
      assert.ok(corrected,q.id)
      assert.notEqual(corrected,q.lexical?q.sentence:q.choices[q.answers[0]-1],q.id)
      assert.doesNotMatch(corrected,/undefined|,,|\s[,.!?]/,q.id)
    }
  }
})

test('№9–12 — разбор на каждый пропуск и согласованность с номером ряда',()=>{
  for(const q of tasks(9,10,11,12)){
    review(q).forEach((r,j)=>{
      const letters=q.paper.fill[j]
      assert.equal(r.notes.length,letters.length,q.id)
      assert.equal(marked(r).join(''),letters.replaceAll('·',''),q.id)
      assert.equal(new Set(letters).size===1,q.paper.keys[0].includes(String(j+1)),q.id)
      for(const s of r.notes) assert.doesNotMatch(s,/undefined|NaN|^ —/,q.id)
    })
  }
  assert.match(review(tasks(9).find(q=>q.catalog===59245))[0].quote,/р§о§сточек/i)
})

test('№13–14 — форма каждого слова соответствует пояснению и ключу',()=>{
  for(const q of tasks(13,14)){
    const target=q.paper.ask.includes('ДЕФИС')?'-':q.paper.ask.includes('СЛИТНО')?'':' '
    review(q).forEach((r,i)=>{
      const words=marked(r)
      assert.equal(words.length,q.taskNumber===13?1:2,q.id)
      assert.equal(words.length,r.note.split('\n').length,q.id)
      assert.equal(words.every(w=>(w.match(/[- ]/)?.[0]??'')===target),q.paper.keys[0].includes(String(i+1)),q.id)
      words.forEach(w=>assert.ok(r.note.includes('«'+w.toLowerCase()+'»'),q.id))
    })
  }
})

test('№15 — обе части слова восстановлены, зависимые слова приведены по тексту',()=>{
  const q=tasks(15).find(q=>q.catalog===59309)
  assert.match(review(q)[0].quote,/отточе§нн§ость/)
  assert.match(review(tasks(15).find(q=>q.catalog===35452))[0].note,/железом/)
  for(const item of tasks(15)){
    for(const r of review(item)) assert.match(r.quote,/^[а-яё]+§нн?§[а-яё]*$/,item.id)
  }
})

test('№16–21 — разбор без нумерованных позиций привязан к исходному тексту',()=>{
  for(const q of builtIn.filter(q=>q.taskNumber>=16&&q.taskNumber<=21&&!q.positions&&!q.choices)){
    assert.ok(readingNotes[q.id],q.id)
    assert.equal(breakdown(q)[0].reason,readingNotes[q.id])
  }
})

test('№23–24 — оценка истинности учитывает обратное условие и не зависит от ответа ученика',()=>{
  for(const q of tasks(23,24)){
    const inverted=/не соответствуют|ошибочн/i.test(q.paper.ask)
    const empty=paperReview(q,'')
    review(q).forEach((r,i)=>{
      const chosen=q.paper.keys[0].includes(String(i+1))
      assert.equal(r.note.startsWith('Утверждение верно.'),chosen!==inverted,q.id)
      assert.equal(empty[i].note,r.note)
      if(inverted&&chosen)assert.ok(r.note.includes(textEvidence[q.catalog][i+1]))
    })
  }
})

test('№1, 2, 25 — выделены слова в контексте, в №25 есть отдельное пояснение',()=>{
  for(const q of tasks(1,2,25)){
    if(q.taskNumber===25)assert.ok(lexicalNotes[q.catalog])
    for(const r of review(q)){
      assert.ok(marked(r).length>0,q.id)
      assert.equal(r.quote.split('§').length%2,1,q.id)
    }
  }
})

// Prospective local study. These cards and answers are entirely synthetic.
const studyDay=86400000
const studyCards=(tags=['a','b'],size=5)=>tags.flatMap(tag=>Array.from({length:size},(_,i)=>({
  id:tag+i,taskNumber:17,key:'official',source:'fipi',sentence:tag+i+' текст',answers:[1],ruleTags:[tag]
})))
const openStudy=async(bank=studyCards(),options={})=>{
  const {createStudy,study}=await import('../../scripts/study.mjs')
  return study(createStudy({bank,seed:12,...options}),bank)
}
const reply=(s,date,options={})=>s.answer({slots:[1],help:false,unknown:false,seconds:10,...options},date)
function start(s){
  for(const arm of ['old','new']){
    assert.ok(s.show(arm,2))
    reply(s,2,{slots:[]})
  }
  s.advance()
  for(const arm of ['old','new']){
    const card=s.show(arm,4)
    assert.equal(card.choice.algorithm,arm==='old'?'baseline-79f35be':'balanced-v4')
    assert.ok(s.state.groups.find(g=>g.arm===arm).train.includes(card.id))
    reply(s,4)
  }
  s.advance()
}

test('Связи правил и общие тексты транзитивны. Нельзя добрать пару из резерва или знакомых',async()=>{
  const bank=studyCards(['a','b','c','d'])
  bank[0].paper={body:'Общий текст'}
  bank[5].paper={body:'Общий текст'}
  const s=await openStudy(bank,{links:[['b','c']]})
  assert.equal(s.state.groups.length,2)
  assert.ok(s.state.groups.some(g=>g.tags.includes('d')))
  assert.ok(s.state.groups.some(g=>['a','b','c'].every(tag=>g.tags.includes(tag))))
  const small=studyCards(['a','b'],3)
  await assert.rejects(openStudy(small,{seen:['b0']}),/Недостаточно/)
  small[4].key='pending'
  await assert.rejects(openStudy(small),/Недостаточно/)
  await assert.rejects(openStudy(studyCards(['p13-apart','p13-joined'])),/Недостаточно/)
})

test('Первая проверка в окне 7–14 суток, скрытый контроль, «Не знаю» и неполное покрытие',async()=>{
  const s=await openStudy()
  start(s)
  assert.equal(s.show('old',3+7*studyDay),null)
  const q=s.show('old',4+7*studyDay)
  assert.equal(q.id,s.state.groups.find(g=>g.arm==='old').control)
  assert.equal(s.show('old',4+7*studyDay).id,q.id)
  reply(s,5+7*studyDay,{unknown:true})
  assert.equal(s.show('old',6+7*studyDay),null)
  assert.equal(s.show('new',5+14*studyDay),null)
  const r=s.report()
  assert.equal(r.old.unknown,1)
  assert.equal(r.old.rate,0)
  assert.equal(r.old.coverage,1)
  assert.equal(r.new.unchecked,1)
  assert.equal(r.new.rate,null)
  assert.equal(r.delta,null)
})

test('Контакты после отработки, подсказки и пропуски сохраняются за назначенной группой',async()=>{
  const s=await openStudy()
  start(s)
  s.contact(s.state.groups.find(g=>g.arm==='old').train[0],6)
  s.show('old',7*studyDay+10)
  reply(s,7*studyDay+11)
  s.show('new',7*studyDay+12)
  reply(s,7*studyDay+13,{help:true})
  const r=s.report()
  assert.equal(r.old.interrupted,1)
  assert.equal(r.old.rate,null)
  assert.equal(r.new.help,1)
  assert.equal(r.new.rate,null)
  assert.equal(r.old.returned,0)
  assert.equal(r.new.coverage,0)
})

test('Сопоставляем изменения входного уровня только при равной нагрузке и парных проверках',async()=>{
  const s=await openStudy()
  start(s)
  s.show('old',10*studyDay)
  reply(s,10*studyDay+1,{slots:[]})
  s.show('new',10*studyDay+2)
  reply(s,10*studyDay+3)
  const r=s.report()
  assert.equal(r.old.returned,1)
  assert.equal(r.new.gain,1)
  assert.equal(r.delta,1)
  assert.equal(r.old.seconds,10)
  assert.equal(r.pairs,1)
})

test('После восстановления сохраняется показ. Отказ от ответа и знакомый материал не успех',async()=>{
  const bank=studyCards()
  const s=await openStudy(bank)
  start(s)
  const q=s.show('new',9*studyDay)
  const {study}=await import('../../scripts/study.mjs')
  const resumed=study(JSON.parse(JSON.stringify(s.state)),bank)
  assert.equal(resumed.show('new',9*studyDay+1).id,q.id)
  resumed.skip(9*studyDay+2)
  assert.equal(resumed.show('new',9*studyDay+3),null)
  resumed.contact(resumed.state.groups.find(g=>g.arm==='old').control,9*studyDay+4)
  resumed.show('old',9*studyDay+5)
  reply(resumed,9*studyDay+6)
  const r=resumed.report()
  assert.equal(r.new.rate,null)
  assert.equal(r.old.rate,null)
  assert.deepEqual(r.old.familiar,{n:1,rate:1})
  bank.find(x=>x.id===q.id).answers=[2]
  assert.throws(()=>study(s.state,bank),/банк/)
})

test('Превышение разницы времени на 10% блокирует вывод даже при полном охвате',async()=>{
  const s=await openStudy()
  for(const phase of ['entry','train','control']){
    for(const arm of ['old','new']){
      const date=phase==='entry'?1:phase==='train'?2:10*studyDay
      s.show(arm,date)
      reply(s,date,{seconds:arm==='old'?12:10})
    }
    if(phase!=='control')s.advance()
  }
  assert.equal(s.report().timeMatched,false)
  assert.equal(s.report().delta,null)
})

test('Одинаковые тексты из вариантов ответа нельзя разнести по группам',async()=>{
  const bank=studyCards()
  for(const i of [0,5]){
    delete bank[i].sentence
    bank[i].choices=['Один','Текст']
  }
  await assert.rejects(openStudy(bank),/Недостаточно/)
})

test('Учитываем отдельные показатели контрольного этапа и прерывание до отправки',async()=>{
  const s=await openStudy()
  start(s)
  const q=s.show('old',8*studyDay)
  s.contact(q.id,8*studyDay+1)
  reply(s,8*studyDay+2)
  s.show('new',14*studyDay+4)
  reply(s,14*studyDay+4,{unknown:true})
  const r=s.report()
  assert.equal(r.old.rate,null)
  assert.equal(r.new.rate,0)
  assert.equal(r.new.controlUnknown,1)
  assert.equal(r.new.controlHelp,0)
})

test('Сохранённый протокол сохраняет алгоритм, начатый до v4',async()=>{
  const bank=studyCards(),s=await openStudy(bank)
  const {study}=await import('../../scripts/study.mjs')
  s.advance()
  const old=structuredClone(s.state)
  delete old.algorithm
  assert.equal(study(old,bank).show('new',5).choice.algorithm,'transfer-v3')
  assert.equal(study(s.state,bank).show('new',5).choice.algorithm,'balanced-v4')
  assert.throws(()=>study({...old,algorithm:'future'},bank),/алгоритм/)
})
