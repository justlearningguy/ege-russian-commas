import test from 'node:test'
import assert from 'node:assert/strict'
import {builtIn} from '../engine/storage.ts'
import {paperReview} from '../engine/paper.ts'
import {entries,gradeWord,autoWord,matchesWord} from '../engine/vocabulary.ts'
import {correctPulse,vibrationEnabled,vibrationKey} from '../engine/haptics.ts'

const bank=builtIn.filter(q=>q.taskNumber>=9&&q.taskNumber<=15)
const rows=id=>paperReview(bank.find(q=>q.catalog===id),'')
test('Орфография — все позиции и выводы совпадают при пустом и верном ответах',()=>{
  const positions=Array(7).fill(0)
  for(const q of bank){
    const n=q.taskNumber, key=q.paper.keys[0]
    const empty=paperReview(q,''), correct=paperReview(q,key)
    assert.equal(empty.length,n===15?q.paper.body.match(/\(\d\)/g).length:q.paper.opts.length,q.id)
    for(const [i,row] of empty.entries()){
      const expected=key.includes(String(i+1))
      assert.equal(row.title.includes('Выбираем'),expected,q.id)
      assert.equal(row.quote,correct[i].quote,q.id)
      assert.equal(row.note,correct[i].note,q.id)
      assert.deepEqual(row.notes,correct[i].notes,q.id)
      assert.ok(!correct[i].wrong,q.id)
      assert.doesNotMatch(JSON.stringify(row),/undefined|NaN|смешён|смешен\b|досмерти|гелевать|заплеснеть|прединвестицион/i,q.id)
      const parts=row.notes??row.note.split('\n')
      for(const explanation of parts)assert.ok(explanation.length>=30,q.id+' '+explanation)
      positions[n-9]+=parts.length
    }
  }
  assert.equal(bank.length,678)
  assert.deepEqual(positions,[1501,1500,1000,1000,440,900,417])
})
test('Различаем орфограммы у похожих форм',()=>{
  const mixed=rows(39747).find(r=>r.quote.includes('смеш§о§н'))
  assert.match(mixed.quote,/отреш§ё§нный/i)
  assert.match(mixed.notes[1],/краткое прилагательное.*беглая.*под ударением.*о\./)
  assert.match(mixed.note,/Ё · О/)
  assert.match(rows(14575).map(r=>r.quote).join(' '),/пред§ы§нвестицион/)
  assert.match(rows(14481)[0].quote,/завеш§а§нная.*выкач§а§нная/)
  assert.match(rows(51382)[2].quote,/§до смерти§/)
  const notes=bank.filter(q=>q.taskNumber===11).flatMap(q=>paperReview(q,'').flatMap(row=>row.notes))
  assert.match(notes.find(s=>s.startsWith('вышагивая —')),/вышагиваю/)
  assert.match(notes.find(s=>s.startsWith('гелевая —')),/гелевый/)
})
test('Редактирование старого слова сохраняет ключ, выдачу в авто и интервал',()=>{
  const id='винегрет:3', book={[id]:{level:3,due:20,stamp:1}}
  assert.equal(entries(book)[0].word,'винегрет')
  book[id].details={word:'притерпеться',pos:2,context:'к условиям'}
  assert.equal(autoWord(book,19,20,[],''),undefined)
  const card=autoWord(book,20,20,[],'')
  assert.equal(card.id,id)
  assert.equal(card.context,'к условиям')
  card.answer='И'
  assert.ok(matchesWord(card))
  assert.deepEqual(gradeWord(card,book[id],20),{level:4,due:54,pace:1})
})
test('Один короткий импульс только за верный ответ, отключение и отсутствие API безопасны',t=>{
  const values=new Map(),pulses=[]
  for(const [key,value] of Object.entries({navigator:{vibrate:ms=>pulses.push(ms)},localStorage:{getItem:k=>values.get(k)}})){
    const before=Object.getOwnPropertyDescriptor(globalThis,key)
    Object.defineProperty(globalThis,key,{configurable:true,value})
    t.after(()=>before?Object.defineProperty(globalThis,key,before):delete globalThis[key])
  }
  assert.equal(vibrationEnabled(),true)
  correctPulse(false)
  assert.deepEqual(pulses,[])
  correctPulse(true)
  values.set(vibrationKey,'false')
  correctPulse(true)
  assert.deepEqual(pulses,[10])
  values.clear()
  delete navigator.vibrate
  correctPulse(true)
})
