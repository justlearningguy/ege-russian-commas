import test from 'node:test'
import assert from 'node:assert/strict'
import {builtIn} from '../engine/storage.ts'
import {autoDeck,alignAuto} from '../engine/sharedFeed.ts'
import {checkpoint,restore} from '../engine/resume.ts'
import {frameKey} from '../engine/feed.ts'
import {reasonFor} from '../engine/learning.ts'
import {retention,shortCard} from '../engine/adaptive.ts'
import {pendingRetries} from '../engine/repetition.ts'
import {historyGaps} from '../engine/feedHistory.ts'

const pool=builtIn.filter(q=>q.taskNumber===6&&shortCard(q))
const now=new Date(2026,11,30,14).getTime()
const attempt=(q,i)=>({uid:'answer'+i,id:q.id,task:q.taskNumber,tags:q.ruleTags,seconds:20,
  date:now-(i===0?3*86400000:(26-i)*60000),correct:i!==4,mistakes:i===4?[{kind:'missing',tag:q.ruleTags[0]}]:[]})
const history=pool.slice(0,26).map(attempt)
const progress={history,saved:[]}
const state={bonus:false,mode:'auto',tag:'',review:false,serial:0,index:1,deck:[pool[0],pool[26]],draft:'начатый ответ',
  selected:[],result:null,frames:{[pool[0].id]:{result:history[0],draft:'ответ',selected:[],elapsed:3000}}}

test('После перезапуска между старой карточкой и черновиком доступны все 25 новых ответов без изменения Авто',()=>{
  const snapshot=checkpoint(state,1240)
  const fresh=autoDeck(pool,progress,now)
  const session=alignAuto(restore(snapshot,'auto',pool,history,()=>({...state,deck:fresh})),fresh)
  const before=structuredClone({session,progress})
  const recommendations=()=>({order:autoDeck(pool,progress,now).map(frameKey),why:reasonFor(fresh[0],history),
    retention:retention(history),retries:pendingRetries(history,now)})
  const expected=recommendations()
  const gaps=historyGaps(session,pool,history)
  assert.deepEqual(gaps.get(1).map(x=>x.attempt.uid),history.slice(1).map(a=>a.uid))
  assert.equal(gaps.size,1)
  assert.deepEqual({session,progress},before)
  assert.deepEqual(recommendations(),expected)
  assert.deepEqual(checkpoint(session,1240),snapshot)
})

test('Повторы различаются по попыткам, текущая вторая попытка и сохранённые разборы не дублируются',()=>{
  const h=[history[0],attempt(pool[0],1),history[2],history[3],history[4]]
  const s={...state,deck:[pool[0],pool[2],pool[4]],index:2,second:{uid:h[4].uid,selected:[]},
    frames:{...state.frames,[pool[2].id]:{result:h[2]}}}
  const gaps=historyGaps(s,pool,h)
  assert.deepEqual([...gaps.get(1),...gaps.get(2)].map(x=>x.attempt.uid),['answer1','answer3'])
  assert.equal(gaps.size,2)
  assert.equal(historyGaps({...s,mode:6},pool,h).size,0)
  assert.equal(historyGaps({...s,review:true},pool,h).size,0)
})

test('При пустом локальном снимке история доступна с первой карточки, без удалённых заданий и лишних дублей',()=>{
  const blank={...state,index:0,frames:{},deck:[pool[26]]}
  const gaps=historyGaps(blank,pool.slice(1),[...history,history[2]])
  assert.deepEqual(gaps.get(0).map(x=>x.attempt.uid),history.slice(1).map(a=>a.uid))
})

test('Проверки из синхронизации не подменяют следующее новое задание после открытого разбора',()=>{
  const checked={...state,index:0,result:history[0]}
  const gaps=historyGaps(checked,pool,history)
  assert.equal(gaps.has(1),false)
  const after=historyGaps(state,pool,history)
  assert.equal(after.get(1).length,25)
})

test('Оставленное на исправление задание не прячет более свежие ответы',()=>{
  const pending={...state,second:{uid:history[4].uid,selected:[]}}
  const gaps=historyGaps(pending,pool,history)
  assert.deepEqual(gaps.get(1).map(x=>x.attempt.uid),history.slice(1).filter(a=>a!==history[4]).map(a=>a.uid))
})

test('Повторение ударения из истории не меняет график или отметку за сегодня',async()=>{
  const {activity,dayNumber}=await import('../engine/activity.ts')
  const {dueWords}=await import('../engine/repetition.ts')
  const word=builtIn.find(q=>q.stress)
  const h=[attempt(word,0),attempt(word,1)]
  const day=dayNumber(new Date(now))
  const due=dueWords(h,now+5*86400000)
  const gaps=historyGaps({...state,index:0,frames:{}},[word],h)
  assert.equal(gaps.get(0).length,2)
  assert.deepEqual(dueWords(h,now+5*86400000),due)
  assert.equal(activity(h,day).earnedToday,true)
  assert.equal(activity(h,day).solvedToday,1)
})
