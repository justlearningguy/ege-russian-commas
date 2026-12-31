import test from 'node:test'
import assert from 'node:assert/strict'
import Papa from 'papaparse'
import { base, parsePool, mergeProgress, validExercise } from '../engine/storage.ts'
import { TASKS } from '../engine/model.ts'
import { rules } from '../rules/index.ts'
import { recommend, streak } from '../engine/recommendation.ts'
import { makeDeck, compare, slotsFor, solution } from '../engine/training.ts'
const progress = { history: [], saved: [] }
const byId = (id) => base.find((q) => q.id === id)
const q = byId('27-17')
const record = (i, correct = true) => ({
  id: q.id,
  task: 17,
  uid: 'test-' + i,
  date: Date.now() - 100000 + i,
  seconds: 10,
  tags: q.ruleTags,
  correct,
  mistakes: correct ? [] : [{ tag: 'gerund', kind: 'extra' }],
})
test('Уникальные задания, валидные позиции и ссылки на правила', () => {
  assert.equal(new Set(base.map((x) => x.id)).size, base.length)
  for (const x of base) {
    assert.ok(validExercise(x), x.id)
    assert.ok(compare(x, [...x.answers].reverse()).correct)
    if (x.origin === 'bank') assert.ok(x.fipiId)
    if (x.fipiId) assert.match(x.fipiId, /^[A-F\d]{6}$/)
    if (x.sentence) assert.ok(solution(x).includes(',') || x.answers.length === 0)
    for (const i of slotsFor(x)) {
      const changed = x.answers.includes(i) ? x.answers.filter((a) => a !== i) : [...x.answers, i]
      assert.equal(compare(x, changed).correct, false, x.id + ' #' + i)
    }
  }
})
test('Все темы ведут к непустой выборке заданий', () => {
  for (const r of rules) {
    const deck = makeDeck(base, r.task, r.id, progress, 5)
    assert.ok(deck.length > 0 && deck.length <= 5, r.id)
    assert.ok(deck.every((x) => x.ruleTags.includes(r.id)))
  }
})
test('Ключи №16–21 демоверсий и методических рекомендаций сохраняются при преобразовании', () => {
  const keys = {
    '27-16': '13',
    '27-17': '1234',
    '27-18': '1245',
    '27-19': '12345',
    '27-20': '124',
    '27-21p': '259',
    '27-21c': '235',
    '27-21d': '13',
    '26-16': '1235',
    '26-17': '2',
    '26-18': '12567',
    '26-19': '12',
    '26-20': '1345',
    'mr26-16': '45',
    'mr26-17': '1245',
    'mr26-18': '1',
    'mr26-20': '13',
    'mr26-21': '137',
    'mr26-19': '1234',
  }
  for (const [id, key] of Object.entries(keys)) {
    const x = byId(id)
    assert.equal(x.key, 'official')
    assert.equal(x.answers.map((n) => slotsFor(x, true).indexOf(n) + 1).join(''), key, id)
  }
  assert.deepEqual(
    base
      .filter((x) => x.key === 'official')
      .map((x) => x.id)
      .sort(),
    Object.keys(keys).sort(),
  )
})
test('Отмечаются и лишние, и пропущенные знаки, точность разделяется по темам', () => {
  const diff = compare(q, [1, 2, 4, 7])
  assert.deepEqual(diff.missing, [15])
  assert.deepEqual(diff.extra, [2])
  assert.equal(diff.mistakes[0].tag, 'participial')
  assert.equal(diff.mistakes[1].tag, 'gerund')
  const wrong = record(0, false)
  assert.deepEqual(makeDeck(base, 'mistakes', '', { history: [wrong] }), [q])
  assert.deepEqual(makeDeck(base, 'mistakes', '', { history: [wrong, record(1)] }), [])
  assert.deepEqual(makeDeck(base, 'saved', '', { saved: [q.id], history: [] }), [q])
})
test('Авто выбирает точное правило ошибки, после трёх закреплений переходит к новому', () => {
  const miss = {...record(0,false),tags:['gerund','participial']}
  const next = {...q,id:'another',ruleTags:['gerund']}
  const fresh = byId('27-18')
  const pool = [fresh,next]
  const h = [miss]
  assert.equal(recommend(h,pool).reason.tag,'gerund')
  assert.equal(recommend(h,pool).deck[0],next)
  for (let i=1;i<=3;i++) {
    assert.equal(recommend(h,pool).reason.kind,'repair')
    h.push({...record(i),id:'win'+i})
  }
  assert.equal(recommend(h,pool).deck[0],fresh)
  assert.equal(recommend(h,pool).reason.kind,'new')
  assert.equal(streak(h),3)
  assert.equal(pool[0],fresh)
  assert.deepEqual(recommend(h,[]).deck,[])
})
test('Авто учитывает повторы, серию ошибок и интервалы', () => {
  const next = {...q,id:'another',ruleTags:['gerund']}
  const fresh = byId('27-18')
  const h = [record(0,false),record(1,false),record(2,false)]
  assert.equal(recommend(h,[next]).reason.target,5)
  const same = Array.from({length:20},(_,i)=>record(i+3))
  const retry = recommend([...h,...same],[next])
  assert.equal(retry.reason.wins,1)
  assert.equal(retry.reason.kind,'repair')
  const six = Array.from({length:6},(_,i)=>({...record(i),id:'case'+i,tags:[i<2?'gerund':'intro']}))
  assert.equal(recommend(six,[fresh,next]).reason.kind,'review')
  assert.equal(recommend(six,[fresh,next]).deck[0],next)
  const seen = makeDeck(base,'auto','',{history:h,saved:[]})
  assert.ok(seen.length === base.length-1 && !seen.includes(q))
  assert.equal(makeDeck(base,'auto','',{history:h,saved:[]},undefined,true).length,0)
})
test('Импорт JSON и CSV не повышает статус проверки, неверные данные отклоняются', () => {
  const item = { ...byId('CE8DFD'), key: 'official' }
  const csv = Papa.unparse([
    Object.fromEntries(
      Object.entries(item).map(([k, v]) => [k, typeof v === 'object' ? JSON.stringify(v) : v]),
    ),
  ])
  const loaded = parsePool(JSON.stringify([item]))
  assert.deepEqual(parsePool(csv, true), loaded)
  assert.equal(loaded[0].key, 'pending')
  assert.throws(() => parsePool(JSON.stringify([item, item])))
  for (const change of [
    { fipiId: null },
    { source: 'copy' },
    { answers: [0] },
    { answers: [1, 1] },
    { positions: [-1] },
    { ruleTags: ['relative'] },
    { examYear: '2024' },
  ]) {
    assert.throws(() => parsePool(JSON.stringify([{ ...item, ...change }])))
  }
})
test('Импорт прогресса объединяет попытки и закладки без повторов', () => {
  const p = { history: [record(1), record(2, false)], saved: [q.id] }
  assert.deepEqual(mergeProgress(p, JSON.parse(JSON.stringify(p))), p)
  assert.throws(() => mergeProgress(p, { history: [null], saved: [] }))
})

import collection from '../data/collection-2026.json' with { type: 'json' }
test('Копия подборки не подменяет официальные ключи', () => {
  const imported = parsePool(JSON.stringify(collection))
  assert.equal(imported.length, 8)
  assert.ok(imported.every(q => q.key === 'pending' && validExercise(q)))
  assert.match(solution(base.find(q => q.fipiId === 'DB8374')), /, пичуга малая, [—–]/)
})

import { details } from '../rules/details.ts'
test('У каждой карточки есть пояснения с примерами', () => {
  assert.deepEqual(Object.keys(details).sort(), rules.map(r => r.id).sort())
  for (const items of Object.values(details)) {
    assert.ok(items.length && items.every(row => row.length === 3 && row.every(s => s.trim())))
  }
})

import { uniqueImports, migrateProgress } from '../engine/storage.ts'
test('Все 546 номеров из PDF сохранены один раз, ключи совпадают с позициями', () => {
  const ids = base.flatMap(q => q.schoolIds ?? [])
  assert.equal(ids.length, 546)
  assert.equal(new Set(ids).size, ids.length)
  assert.equal(base.length, 567)
  assert.deepEqual(uniqueImports([...base,...collection]), collection)
  const seen = new Set()
  for (const q of base) {
    const text = (q.sentence ?? q.choices.join(' ')).toLowerCase().replaceAll('ё','е').replace(/[^а-я0-9]/g,'')
    const key = [q.taskNumber, q.sign, text].join('|')
    assert.ok(!seen.has(key), q.id)
    seen.add(key)
    if (q.key !== 'school') continue
    assert.equal(q.answers.map(a => slotsFor(q,true).indexOf(a)+1).join(''), q.answerCode, q.id)
    assert.ok(q.catalog && q.schoolIds.length)
  }
  assert.deepEqual(migrateProgress({history:[],saved:['88DA4B-1','88DA4B-3']}).saved,['sh-200506'])
})
test('У обращения в №29059 верна одна из двух границ', () => {
  const item = byId('sh-29059')
  for (const pos of item.positions.slice(0,2)) assert.ok(compare(item,[pos]).correct)
  assert.ok(!compare(item,item.positions.slice(0,2)).correct)
  assert.ok(!compare(item,[]).correct)
})

import { feedbackNotes, followUp } from '../engine/feedback.ts'
test('У каждой проверяемой позиции есть правило, разбор возникает только после ошибки', () => {
  for (const x of base) {
    assert.deepEqual(feedbackNotes(x, x.answers), [])
    for (const n of x.choices || x.positions ? slotsFor(x, true) : x.answers) {
      const tag = x.focus?.[n]
      assert.ok(x.ruleTags.includes(tag), x.id + ' ' + n)
      const attempt = x.answers.includes(n) ? x.answers.filter(i => i !== n) : [...x.answers, n]
      const notes = feedbackNotes(x, attempt)
      assert.equal(notes.length, 1, x.id)
      assert.equal(notes[0].tag, tag)
      assert.ok(notes[0].rule && notes[0].places.length)
    }
    if (x.multiple) assert.ok(!x.answers.some(i => x.multiple.includes(i)))
  }
})
test('Две ошибки группируются по правилу и не подменяются первым тегом', () => {
  assert.deepEqual(feedbackNotes(q, [1,4,7]).map(n => n.tag), ['participial'])
  assert.deepEqual(feedbackNotes(q, []).map(n => n.tag), ['gerund','participial'])
  assert.equal(feedbackNotes(byId('26-20'), [1,2,3,4,5].map(i => byId('26-20').positions[i-1]))[0].tag,'double')
  assert.equal(feedbackNotes(byId('27-18'), byId('27-18').positions)[0].tag,'false')
  assert.equal(feedbackNotes(byId('27-16'),[1,3,5])[0].tag,'repeat')
  assert.match(feedbackNotes(byId('27-16'),[1,3,5])[0].places[0],/несколько/)
  assert.deepEqual(feedbackNotes(byId('sh-29059'),[3]),[])
  assert.equal(compare(q,[...q.answers,5]).mistakes[0].tag,'outside')
  assert.match(feedbackNotes(q,[...q.answers,2])[0].rule, /Частицу/)
})
test('Похожее задание не дублируется и не меняет размер серии', () => {
  const queue = [q, byId('nav-pronoun'), byId('26-17')]
  assert.deepEqual(followUp(queue,0,'participial'), [q,queue[2],queue[1]])
  assert.equal(followUp(queue,0,'gerund'), undefined)
  assert.equal(queue[1].id,'nav-pronoun')
})

import { breakdown } from '../engine/explanations.ts'
test('Разбор покрывает каждый вариант и каждую позицию и согласован с ключом', () => {
  for (const x of base) {
    const rows = breakdown(x)
    assert.equal(rows.length, x.choices?.length ?? x.positions?.length ?? 1, x.id)
    assert.ok(rows.every(r => r.reason && r.quote && !JSON.stringify(r).includes('undefined')), x.id)
    if (x.positions) assert.equal(x.steps.length, x.answers.length, x.id)
    if (!x.choices) continue
    const selected = x.taskNumber === 16
      ? x.commaSlots.map(slots => slots.length === 1)
      : x.reasons.map(codes => codes.includes(x.group))
    assert.deepEqual(selected.flatMap((v,i) => v ? [i+1] : []), [...x.answers].sort((a,b)=>a-b), x.id)
    if (x.commaSlots) x.commaSlots.forEach((slots,i) => {
      assert.equal(rows[i].quote.split(',').length - 1, slots.length, x.id)
    })
  }
})

import { coverage } from '../engine/training.ts'
import { searchIntro } from '../rules/intro.ts'
test('Пропуск остаётся, ошибка уходит в отдельную очередь, решённое доступно по запросу', () => {
  const other = byId('26-17')
  const pool = [q, other]
  const p = {history:[record(1,false)], saved:[q.id]}
  assert.deepEqual(makeDeck(pool,17,'',p), [other])
  assert.deepEqual(makeDeck(pool,17,'gerund',p,5).filter(x=>x.id===q.id), [])
  assert.deepEqual(makeDeck(pool,'mistakes','',p), [q])
  assert.deepEqual(makeDeck(pool,'saved','',p), [q])
  p.history.push(record(2))
  assert.deepEqual(makeDeck(pool,'mistakes','',p), [])
  assert.deepEqual(makeDeck(pool,17,'',p), [other])
  assert.deepEqual(makeDeck(pool,17,'',p,undefined,true), [q])
  assert.deepEqual(coverage(pool,p.history)[1],{task:17,solved:1,total:2,errors:0,fresh:1})
  p.history.push({...record(3),id:other.id})
  assert.deepEqual(makeDeck(pool,17,'',p), [])
  assert.equal(coverage(pool,p.history)[1].solved,2)
  p.history.push(record(4,false))
  assert.deepEqual(makeDeck(pool,'mistakes','',p),[q])
  assert.deepEqual(makeDeck(pool,17,'',p), [])
})
test('Полное прохождение базы без повторов', () => {
  const history = base.map((item,i)=>({...record(i),id:item.id,task:item.taskNumber}))
  const p = {history,saved:[]}
  for (const t of [...TASKS,'mistakes']) assert.deepEqual(makeDeck(base,t,'',p),[])
  assert.equal(coverage(base,history).reduce((n,x)=>n+x.solved,0),base.length)
})
test('Словарь вводных слов ищет по фрагменту, регистру, дефису и группе', () => {
  const find = text => searchIntro(text).flatMap(g=>g.words)
  assert.equal(searchIntro('').length,9)
  assert.ok(find(' По МОЕМУ ').includes('по-моему'))
  assert.ok(find('четверт').includes('в-четвёртых'))
  assert.ok(find('по словам автора').includes('по словам…'))
  assert.ok(find('эмоции').includes('к счастью'))
  assert.deepEqual(find('вряд ли'),[])
})

import {activity,dayNumber,dayDate,calendar} from '../engine/activity.ts'
test('Дневная статистика учитывает уникальные карточки, ошибки, полночь и перерыв', () => {
  const today = dayNumber(new Date(2026,0,1))
  const item = (day,id='a') => ({...record(day,false),id,date:dayDate(today+day).getTime()})
  const h = [-6,-5,-4,-2,-1].map(d=>({...item(d),correct:true}))
  h.push(item(-3))
  const before = activity(h,today)
  assert.equal(before.best,3)
  assert.equal(before.current,2)
  assert.equal(before.count(today),0)
  assert.equal(activity(h,today+1).current,0)
  h.push(item(0),item(0),item(0,'b'))
  const after = activity(h,today)
  assert.equal(after.current,2)
  assert.equal(after.best,3)
  assert.equal(activity([...h,{...item(0),correct:true}],today).current,3)
  assert.equal(after.count(today),0)
  assert.ok(after.practiced(today))
  assert.equal(after.count(today-1),1)
  assert.equal(activity([],today).best,0)
  assert.equal(activity([],today).current,0)
})
test('Календарь начинается с понедельника и корректно меняет месяцы и годы', () => {
  const leap = calendar(dayNumber(new Date(2024,1,14)),true)
  assert.equal(leap.end-leap.start+1,29)
  assert.equal(leap.offset,3)
  assert.equal(calendar(leap.end+1,true).start,leap.end+1)
  const week = calendar(dayNumber(new Date(2026,0,1)),false)
  assert.equal(dayDate(week.start).getDay(),1)
  assert.equal(dayDate(week.start).getFullYear(),2025)
  assert.equal(dayDate(week.end).getDay(),0)
  for(let i=0;i<366;i++) assert.equal(dayNumber(dayDate(week.start+i)),week.start+i)
})

test('Авто проходит базу без дублей и не показывает проверенные карточки после завершения', () => {
  const history = []
  const used = new Set()
  let queue = makeDeck(base,'auto','',progress)
  while (queue.length) {
    const {deck,reason} = recommend(history,queue)
    const [card,...rest] = deck
    assert.ok(card.ruleTags.includes(reason.tag))
    assert.ok(!used.has(card.id))
    used.add(card.id)
    history.push({...record(history.length),id:card.id,task:card.taskNumber,tags:card.ruleTags})
    queue = rest
  }
  assert.equal(used.size,base.length)
  assert.equal(makeDeck(base,'auto','',{history,saved:[]}).length,0)
})

import { moveCard, sessionSummary } from '../engine/feed.ts'
import { firstAttempts } from '../engine/activity.ts'
test('Лента восстанавливает отметки, ошибки и время, не создавая повторную попытку', () => {
  const deck = [q,byId('26-17')]
  const attempt = record(0,false)
  const first = {index:0,frames:{},deck,result:attempt,selected:[2,4],serial:0}
  assert.equal(moveCard(first,-1,0),undefined)
  const second = moveCard(first,1,14200)
  assert.equal(second.result,null)
  const back = moveCard({...second,selected:[3]},-1,7000)
  assert.deepEqual(back.selected,[2,4])
  assert.equal(back.result,attempt)
  assert.equal(back.frames[q.id].elapsed,14200)
  const again = moveCard(back,1,14200)
  assert.deepEqual(again.selected,[3])
  assert.equal(again.frames[deck[1].id].elapsed,7000)
  assert.equal(moveCard(again,1,7210),undefined)
  const end = moveCard({...again,result:record(1,true)},1,7210)
  assert.deepEqual(sessionSummary(deck,end.frames),{score:1,skipped:0})
  assert.equal(moveCard(end,1,0),undefined)
  assert.equal(moveCard(end,-1,0).index,1)
})
test('Первая попытка определяется до ограничения выборки', () => {
  const a = record(0,false), b = {...record(1),id:'b'}
  const history = [a,b,record(2)]
  assert.deepEqual(firstAttempts(history,2),[a,b])
  assert.deepEqual(firstAttempts(history,1),[b])
})
test('Примеры правил содержат полные варианты предложения', () => {
  for (const r of rules) {
    for (const v of [r.good,r.bad]) assert.ok(!v.includes('…') && v.length>12,r.id)
  }
})

test('Календарь хранит верные повторы по дням независимо от текущего прогресса',()=>{
  const today=dayNumber(new Date(2026,1,15))
  const items=Array.from({length:244},(_,i)=>({id:'card'+i,taskNumber:17}))
  const attempt=(i,d,correct=true)=>({...record(i,correct),id:'card'+i,date:dayDate(today+d).getTime()})
  const history=[...Array.from({length:209},(_,i)=>attempt(i,-7)),
    ...Array.from({length:105},(_,i)=>attempt(i+139,0)),attempt(999,0)]
  function check(expected,totalSolved){
    const daily=activity(history,today,items)
    const total=coverage(items,history).reduce((sum,r)=>sum+r.solved,0)
    assert.equal(daily.count(today-7),209)
    assert.equal(daily.count(today),expected)
    assert.equal(total,totalSolved)
  }
  check(105,244)
  history.push(attempt(1,0,false))
  check(105,243)
  history.push(attempt(1,0))
  check(106,244)
})
