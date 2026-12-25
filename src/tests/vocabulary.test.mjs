import test from 'node:test'
import assert from 'node:assert/strict'
import {autoWord,entries,gradeWord,matchesWord,normalizeWord,wordCard,vocabLabel} from '../engine/vocabulary.ts'
import {makeDeck} from '../engine/training.ts'
test('Словарик — русские буквы и дефисы, один пропуск, ё отличается от е',()=>{
  assert.equal(normalizeWord('  Ёжик '),'ёжик')
  for(const id of ['а:2','кофе:-1','кое-кто:3','слово:0:x','abc:0','слово слово:1'])assert.equal(wordCard(id),undefined)
  const c=wordCard('ёлка:0')
  assert.ok(matchesWord({...c,answer:'Ё'}))
  assert.ok(!matchesWord({...c,answer:'е'}))
  assert.deepEqual(makeDeck([{id:'x'}],'vocab','',{history:[]}),[])
})
test('Словарик — интервалы, ошибка и ранний повтор',()=>{
  const card={...wordCard('винегрет:3'),answer:'е'}
  let row={level:-1,due:100}
  for(const gap of [1,3,7,14,30,60,60]){
    const day=row.due
    row=gradeWord(card,row,day)
    assert.equal(row.due,day+gap)
    assert.deepEqual(gradeWord(card,row,day),row)
  }
  assert.deepEqual(gradeWord({...card,answer:'и'},row,101),{level:-1,due:101})
})
test('Авто — независимые пропуски, смена слов и исключение удалённых и преждевременных повторов',()=>{
  const row={level:-1,due:100,stamp:1}
  const book={'винегрет:1':row,'винегрет:3':row,'автор:0':{...row,due:0},'ёжик:0':{...row,due:102}}
  assert.equal(entries(book).length,3)
  assert.equal(autoWord(book,100,9,[],''),undefined)
  assert.equal(autoWord(book,100,10,[],'винегрет:1').id,'винегрет:3')
  assert.equal(autoWord(book,100,12,[vocabLabel],''),undefined)
  assert.equal(autoWord(book,99,30,[],''),undefined)
})
