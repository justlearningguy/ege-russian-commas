import test from 'node:test'
import assert from 'node:assert/strict'
import {paperPool,paperReview} from '../engine/paper.ts'
import {observations,topics} from '../engine/learning.ts'
import {wordResults,needsNotes} from '../engine/wordMemory.ts'

const exercise=id=>paperPool.find(q=>q.catalog===id)
const at=(index,value)=>[...Array(index).fill(''),value]

test('Черновик учитывает только введённые ответы, в словарик идёт конкретная буква',()=>{
  const q=exercise(50298)
  assert.deepEqual(wordResults(q,at(4,'И')),[{
    word:'винегрет',pos:3,context:'оперившиеся (птенцы), винегрет, накренённый (влево)',
    correct:false,dictionary:true,expected:'е',entered:'и'
  }])
  assert.equal(wordResults(exercise(49718),at(11,'е'))[0].dictionary,true)
  assert.equal(wordResults(exercise(60242),at(9,'о'))[0].dictionary,false)
  assert.equal(wordResults(exercise(45799),at(3,'е'))[0].dictionary,false)
  assert.deepEqual(wordResults(q,['','  ','1','-']),[])
  assert.equal(needsNotes(q,Array(15).fill(' ')),true)
  assert.equal(needsNotes(q,Array(15).fill('а')),false)
  const other=paperPool.find(x=>x.taskNumber===8)
  assert.equal(needsNotes(other,[]),false)
  assert.deepEqual(wordResults(other,['а']),[])
})

test('Пустой ответ и отсутствие буквы различаются, Е и Ё не смешиваются',()=>{
  const q=exercise(18102)
  assert.deepEqual(wordResults(q,at(9,'')),[])
  const [r]=wordResults(q,at(9,'·'))
  assert.equal(r.word,'сверхбдительный')
  assert.equal(r.correct,true)
  assert.equal(r.pos,5)
  assert.equal(wordResults(exercise(50298),at(1,'е'))[0].correct,false)
})

test('НЕ с предлогом и дефисом, разные написания в одной строке, Н и НН',()=>{
  assert.equal(wordResults(exercise(51335),['раздельно'])[0].word,'не о чем')
  assert.equal(wordResults(exercise(61498),['раздельно'])[0].word,'не по-товарищески')
  const pair=wordResults(exercise(51401),['слитно','слитно'])
  assert.deepEqual(pair.map(x=>[x.word,x.correct]),[['так же',false],['тоже',true]])
  assert.equal(pair[0].context,'Точно так же, как и наши родители, мы тоже мечтали о великих свершениях.')
  assert.deepEqual(wordResults(exercise(58094),['нн','н','','н']).map(x=>[x.word,x.correct]),[
    ['совершенно',true],['длинном',false],['обмотана',true]
  ])
})

test('Для всех заданий 9–15 позиции согласованы с разборами и ключами строк',()=>{
  const bank=paperPool.filter(q=>q.taskNumber>=9&&q.taskNumber<=15)
  assert.equal(bank.length,678)
  const counts=Array(7).fill(0)
  for(const q of bank){
    const n=q.taskNumber,p=q.paper
    const key=paperReview(q,'').flatMap((row,i)=>{
      if(n<13)return [...p.fill[i]]
      if(n===15)return row.quote.match(/§(нн?)§/)[1]
      return row.note.split('\n').map(line=>line.match(/— (слитно|раздельно|через дефис)\./)[1])
    })
    counts[n-9]+=key.length
    assert.equal(needsNotes(q,key),false,q.id)
    assert.equal(needsNotes(q,key.slice(0,-1)),true,q.id)
    assert.deepEqual(wordResults(q,[]),[])
    const result=wordResults(q,key)
    assert.equal(result.length,key.length,q.id)
    for(const r of result){
      assert.ok(r.correct,q.id+' '+r.word)
      assert.ok(r.context.toLowerCase().includes(r.word),q.id+' '+r.word)
      assert.doesNotMatch(r.context,/§|\(\d\)/)
      if(n<=12)assert.doesNotMatch(r.context,/\.{2,}/)
      if(r.dictionary)assert.ok(n===9&&r.context.length<=180)
      if(n<=12&&r.expected!=='·'||n===15)assert.equal(r.word.slice(r.pos,r.pos+r.expected.length),r.expected)
    }
  }
  assert.deepEqual(counts,[1501,1500,1000,1000,440,900,417])
})

test('Ошибочный номер строки не делает ошибочными её слова, одинаковые ошибки учитываются один раз',()=>{
  const q=exercise(50298)
  const before=observations(q,'4')
  assert.deepEqual(observations(q,'4',false,[]),before)
  const {facets}=observations(q,'4',false,at(3,'е').concat('и'))
  assert.deepEqual(facets.filter(t=>t.includes('«')),['№9 · «оперившиеся»','!№9 · «винегрет»'])
  assert.ok(facets.includes('!№9 · Словарное слово'))
  const two=exercise(51401)
  const notes=['слитно','слитно','раздельно','раздельно']
  const seen=observations(two,'45',false,notes).facets
  assert.ok(seen.includes('!№14 · «так же»'))
  assert.equal(seen.filter(t=>t.includes('«тоже»')).length,1)
  assert.ok(seen.includes('!№14 · «тоже»'))
  assert.ok(topics(two).flat().includes('№14 · «так же»'))
})

test('Ввод в произвольном порядке оставляет пропуски пустыми строками, без подсказок в вариантах',async()=>{
  const {updatedNotes,noteChoices}=await import('../engine/wordMemory.ts')
  const before=['и']
  const after=updatedNotes(10,before,3,'-')
  assert.deepEqual(before,['и'])
  assert.deepEqual(after,['и','','','·'])
  assert.deepEqual(updatedNotes(10,after,1,'Ъ'),['и','ъ','','·'])
  assert.deepEqual(updatedNotes(10,after,3,''),['и','','',''])
  assert.deepEqual(noteChoices(13),['слитно','раздельно'])
  assert.deepEqual(noteChoices(14),['слитно','раздельно','через дефис'])
  assert.deepEqual(noteChoices(15),['н','нн'])
})

test('Слова из черновика доступны при подборе повторов, словарная метка относится к конкретной позиции',()=>{
  const usual=observations(exercise(60242),'345',false,at(9,'о')).facets
  assert.ok(!usual.some(tag=>tag.includes('Словарное слово')))
  for(const q of paperPool.filter(q=>q.taskNumber>=9&&q.taskNumber<=15)){
    const notes=Array(16).fill(q.taskNumber<13?'а':q.taskNumber===15?'н':'слитно')
    const tags=new Set(topics(q).flat())
    for(const facet of observations(q,'',false,notes).facets)
      assert.ok(tags.has(facet.replace(/^!/,'')),q.id+' '+facet)
  }
})

test('При догрузке длинного текста №15 появляются и поздние поля, и их темы',()=>{
  const q=structuredClone(exercise(37947))
  const full=q.paper.body
  q.paper.body=full.slice(0,200)+'…'
  assert.equal(wordResults(q,Array(6).fill('н')).length,3)
  assert.equal(topics(q).length,3)
  q.paper.body=full
  assert.equal(wordResults(q,Array(6).fill('н')).length,6)
  assert.equal(needsNotes(q,Array(3).fill('н')),true)
  assert.equal(topics(q).length,6)
})
