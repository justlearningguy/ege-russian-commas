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
