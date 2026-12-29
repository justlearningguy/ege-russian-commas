import { test } from 'node:test'
import assert from 'node:assert/strict'
import { quietUntil, focusDrops, currentDrop } from '../engine/focus.ts'

const minute=60_000
const start=Date.UTC(2026,11,28,10)
function session(pattern, date=start, task=9) {
  return [...pattern].map((value,i)=>({
    uid:String(date+i),id:String(date+i),date:date+i*minute,seconds:30,
    correct:value==='+',task:Array.isArray(task)?task[i]:task,
  }))
}

test('Тихий режим длится 30 минут, повторное нажатие не переносит конец',()=>{
  const end=quietUntil(null,start,true)
  assert.equal(end,start+30*minute)
  assert.equal(quietUntil(end,start+minute,true),end)
  assert.equal(quietUntil(end,end-1),end)
  assert.equal(quietUntil(end,end),0)
  assert.equal(quietUntil(end,end+1,true),end+1+30*minute)
  for(const invalid of [null,{},String(end),end+1,Infinity]) assert.equal(quietUntil(invalid,start),0)
})

test('Спад отмечается один раз за занятие, только после серии новых задач',()=>{
  const history=session('++++-+--++++----')
  assert.deepEqual(focusDrops(history.slice(0,7)),[])
  const drops=focusDrops([...history].reverse())
  assert.equal(drops.length,1)
  assert.equal(drops[0].detected,history[7].date)
  assert.equal(drops[0].onset,history[4].date)
  assert.equal(drops[0].minutes,5)
  assert.equal(currentDrop(drops,history.slice(0,8),history[7].date),drops[0])
  assert.equal(currentDrop(drops,history.slice(0,8),history[7].date+2*minute),undefined)
  assert.equal(currentDrop(drops,history,history[15].date),undefined)
})

test('Пауза отделяет занятия. Повторы и одиночные ошибки не дают сигнал',()=>{
  const first=session('++++----')
  const repeated=first.map((a,i)=>i<4?a:{...a,id:first[i-4].id})
  assert.deepEqual(focusDrops(repeated),[])
  assert.deepEqual(focusDrops(session('+++++-++')),[])
  assert.deepEqual(focusDrops([...first.slice(0,4),...session('----',start+18*minute)]),[])
  assert.equal(focusDrops([...first,...session('++++----',start+22*minute)]).length,2)
})

test('Смена номера на незнакомый или обычно трудный не считается падением внимания',()=>{
  const mixed=session('+++--+--',start,[4,4,4,4,9,9,9,9])
  assert.deepEqual(focusDrops(mixed),[])
  const easy=session('++++++++++',start-90*minute,4)
  const hard=session('--------++',start-45*minute,9)
  assert.deepEqual(focusDrops([...easy,...hard,...mixed]),[])
  const known=session('++++++++++',start-45*minute,9)
  assert.equal(focusDrops([...easy,...known,...mixed]).length,1)
})
