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
  for(const gap of [1,3,8,17,41,82,82]){
    const day=row.due
    row=gradeWord(card,row,day)
    assert.equal(row.due,day+gap)
    assert.deepEqual(gradeWord(card,row,day),row)
  }
  assert.deepEqual(gradeWord({...card,answer:'и'},row,row.due),{level:-1,due:row.due,pace:-2})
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

test('Устаревший вопрос из словарика не может изменить интервал отредактированного слова',async()=>{
  const {currentWord,storedCard}=await import('../engine/vocabulary.ts')
  const entry={level:2,due:50,stamp:1,details:{word:'город',pos:1,context:'на реке'}}
  const card=storedCard('город:1',entry)
  assert.ok(currentWord(card,entry))
  assert.ok(!currentWord(card,{...entry,due:0}))
  assert.ok(!currentWord(card,{...entry,details:{...entry.details,pos:3}}))
  assert.ok(!currentWord(card,{...entry,details:{...entry.details,word:'горох'}}))
})
