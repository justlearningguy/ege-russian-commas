import test from 'node:test'
import assert from 'node:assert/strict'
import {
  advanceSpacing,autoWord,bonusTopics,currentWord,entries,gradeWord,matchesWord,nextBonus,
  normalizeWord,storedCard,wordCard,vocabLabel
} from '../engine/vocabulary.ts'
import {adverbLabel,miniTopics,nextMini} from '../engine/mini.ts'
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
  assert.equal(autoWord(book,100,11,[vocabLabel],''),undefined)
  assert.equal(autoWord(book,99,30,[],''),undefined)
})

test('Устаревший вопрос из словарика не может изменить интервал отредактированного слова',()=>{
  const entry={level:2,due:50,stamp:1,details:{word:'город',pos:1,context:'на реке'}}
  const card=storedCard('город:1',entry)
  assert.ok(currentWord(card,entry))
  assert.ok(!currentWord(card,{...entry,due:0}))
  assert.ok(!currentWord(card,{...entry,details:{...entry.details,pos:3}}))
  assert.ok(!currentWord(card,{...entry,details:{...entry.details,word:'горох'}}))
})

test('Авто — просроченное слово важнее сегодняшнего, но между словами не меньше десяти заданий',()=>{
  const row={level:0,due:100,stamp:1}
  const book={'город:1':row,'автор:0':{...row,due:96},'ёжик:0':{...row,due:101},'вода:1':{...row,due:0}}
  assert.equal(autoWord(book,100,13,[vocabLabel],'автор:0')?.id,'автор:0')
  assert.equal(autoWord(book,100,9,['Союзы','Частицы',vocabLabel],''),undefined)
})

test('Авто — открытое слово после успешного повторения на другом устройстве остаётся только в истории',()=>{
  const card=wordCard('город:1')
  const entry={level:0,due:101,stamp:2}
  assert.equal(currentWord(card,entry,100),false)
  assert.equal(currentWord({...card,checked:true},entry,100),true)
})

test('Авто — словарик через 10–15 основных заданий и с мини-тренировками, и без них',()=>{
  const book={'город:1':{level:-1,due:100,stamp:1}}
  for(const miniEnabled of [false,true]){
    let spacing=0,lastWord=0,lastBonus=0,miniCount=0
    let recent=[]
    for(let n=1;n<=150;n++){
      const card=nextBonus(book,100,spacing,recent,'',(distance,topics)=>
        miniEnabled?nextMini([adverbLabel],()=>({schedule:{}}),100,distance,topics):undefined)
      spacing=advanceSpacing(spacing,card?.topic)
      if(!card)continue
      assert.ok(n-lastBonus>=3)
      lastBonus=n
      recent=bonusTopics(recent,card.topic,miniTopics.length*2+5)
      if(card.topic===vocabLabel){
        assert.ok(n-lastWord>=10&&n-lastWord<=15,`Слова на ${lastWord} и ${n}`)
        lastWord=n
      }else miniCount++
    }
    assert.ok(150-lastWord<15)
    assert.equal(miniCount>0,miniEnabled)
  }
})

test('Авто — остаётся запас для блока из четырёх вопросов по одному тексту',()=>{
  const book={'город:1':{level:-1,due:100,stamp:1}}
  let spacing=0
  const turns=[]
  for(let n=1;n<=25;n++){
    // Вопросы 23–26 одного текста начинаются через 13 заданий после первого слова.
    const linked=n>=23&&n<=25
    const card=!linked?nextBonus(book,100,spacing,turns.length?[vocabLabel]:[],'',()=>undefined):undefined
    spacing=advanceSpacing(spacing,card?.topic)
    if(card)turns.push(n)
  }
  assert.equal(turns.length,2)
})

test('Авто — частые слова не вытесняют темы из очереди мини-тренировок',()=>{
  const book={'город:1':{level:-1,due:100,stamp:1}}
  const labels=miniTopics.map(t=>t.label)
  const seen=new Set()
  let spacing=0,recent=[]
  for(let n=1;n<=400;n++){
    const card=nextBonus(book,100,spacing,recent,'',(distance,topics)=>
      distance>=10&&topics[0]!=='Найди ошибку'?{topic:'Найди ошибку'}:
        nextMini(labels,()=>({schedule:{}}),100,distance,topics))
    spacing=advanceSpacing(spacing,card?.topic)
    if(card){
      recent=bonusTopics(recent,card.topic,miniTopics.length*2+5)
      if(labels.includes(card.topic))seen.add(card.topic)
    }
  }
  assert.deepEqual(seen,new Set(labels))
})
