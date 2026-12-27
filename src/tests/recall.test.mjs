import test from 'node:test'
import assert from 'node:assert/strict'
import {fragment,fragments} from '../engine/micro.ts'
import {recallAnswer,recallMatch} from '../engine/recall.ts'
import {nextInterval,lapse,dueWords} from '../engine/repetition.ts'
import {wordDetails,drillMetadata,unpackDrill} from '../sync/intervals.ts'
import {retention} from '../engine/adaptive.ts'
import {dayDate} from '../engine/activity.ts'
import {pack,unpack} from '../sync/codec.ts'

test('Свободный ввод принимает эталон всех фрагментов и различает альтернативы',()=>{
  for(const {q,i} of fragments){
    const card=fragment(q,i)
    assert.equal(recallMatch(card,recallAnswer(card).toUpperCase()),true,card.id)
    if(card.letters){
      assert.equal(card.quote.match(/\.{2,}/g).length,card.letters.length,card.id)
      assert.equal(recallMatch(card,'а'),undefined)
      assert.equal(recallMatch(card,'я'.repeat(card.letters.length)),card.letters==='я'.repeat(card.letters.length))
    } else {
      for(const option of card.options)assert.equal(recallMatch(card,option),option===card.answer,card.id+' '+option)
    }
  }
})
test('Краткие формулировки, знаки и нераспознанный ответ',()=>{
  const grammar={task:8,answer:'ошибка в построении предложения с деепричастным оборотом',options:[]}
  assert.equal(recallMatch(grammar,'Деепричастный оборот.'),true)
  assert.equal(recallMatch(grammar,'причастный оборот'),false)
  assert.equal(recallMatch(grammar,'не деепричастный оборот'),undefined)
  assert.equal(recallMatch({task:22,answer:'метафора',options:[]},'эпитет'),false)
  assert.equal(recallMatch({letters:'ёо·'},'ё о -'),true)
  assert.equal(recallMatch({letters:'ёо·'},'е о -'),false)
  const phrase={task:13,answer:'Раздельно',quote:'(НЕ)ИЗДАНО',options:[]}
  assert.equal(recallMatch(phrase,'не издано'),true)
  assert.equal(recallMatch(phrase,'неиздано'),false)
})
test('История ошибок, самостоятельный ответ и раскрытие вариантов дают разные сроки',()=>{
  const base={level:1,due:100}
  const ok=nextInterval(base,100)
  const hint=nextInterval(base,100,true)
  const late=nextInterval(base,108)
  assert.ok(hint.due<ok.due && hint.level===base.level)
  assert.ok(late.due-108>ok.due-100)
  assert.equal(nextInterval(ok,101),ok)
  const missed=lapse(ok,109)
  assert.equal(lapse(missed,109),missed)
  const reset=nextInterval(missed,109)
  assert.equal(reset.due,110)
  assert.ok(nextInterval(reset,110).due<nextInterval({level:0,due:110},110).due)
})
test('Темп и контекст синхронизируются без текста попытки, включая старые записи',()=>{
  const row={level:2,due:100,pace:-3,stamp:42}
  const details={word:'притерпеться',pos:2,context:'к условиям'}
  for(const data of [undefined,details]){
    const meta=drillMetadata({...row,draft:'личный ввод'},data)
    assert.equal('draft' in meta,false)
    const restored=unpackDrill(2,100,42,meta)
    assert.deepEqual(restored,{...row,synced:true,...(data?{details}: {})})
    assert.deepEqual(nextInterval(restored,100),nextInterval(row,100))
  }
  assert.deepEqual(wordDetails('слово:2',row),{word:'слово',pos:2,context:''})
  assert.equal(drillMetadata({...row,due:0},details),null)
  assert.equal(unpackDrill(1,20,4,{pace:175}).pace,undefined)
  assert.deepEqual(unpackDrill(0,20,4,details).details,details)
})
test('После сжатия истории сохраняется индивидуальное расписание правил и ударений',async()=>{
  const h=[0,1,4,12,15,16,17,19].map((day,i)=>({
    id:'stress',uid:'q'+i,task:4,date:+dayDate(20000+day),seconds:4,correct:i!==4,
    tags:['noun'],mistakes:i===4?[{kind:'missing',tag:'noun'}]:[],
    ...(i===6?{confidence:'unsure'}:{})
  }))
  const copy=await unpack(await pack(h))
  assert.deepEqual(retention(h),retention(copy))
  for(let i=19;i<50;i++)assert.deepEqual(dueWords(h,+dayDate(20000+i)),dueWords(copy,+dayDate(20000+i)))
})
