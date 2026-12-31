import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createElement as h} from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import {createServer} from 'vite'
import {activity,dayNumber} from '../engine/activity.ts'
import {paperById} from '../engine/paper.ts'

async function server(t,plugins=[]){
  const oldStorage=Object.getOwnPropertyDescriptor(globalThis,'localStorage')
  t.after(()=>{
    if(oldStorage)Object.defineProperty(globalThis,'localStorage',oldStorage)
    else delete globalThis.localStorage
  })
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:key=>key==='profile.causes'?JSON.stringify({a:'transfer'}):null
  }})
  const vite=await createServer({
    server:{middlewareMode:true,ws:false,hmr:false,watch:null},
    optimizeDeps:{noDiscovery:true},plugins
  })
  t.after(()=>vite.close())
  return vite
}

test('После ошибки все причины видны сразу, сохранённая одиночная метка выделена',async t=>{
  const vite=await server(t)
  const {Reflection}=await vite.ssrLoadModule('/components/Reflection.tsx')
  const q=paperById.get('reshu-9-50298')
  const html=renderToStaticMarkup(h(Reflection,{storage:'profile',q,attempt:{uid:'a',correct:false},draft:'123'}))
  assert.doesNotMatch(html,/<details/)
  assert.match(html,/aria-pressed="true"[^>]*>Ошибка переноса/)
  for(const label of ['Поторопился','Отвлёкся','Забыл исключение','Перепутал правила','Не понял слово','Случайно нажал']){
    assert.ok(html.includes('aria-pressed="false">'+label),label)
  }
})

test('Профиль показывает правила, метки и трудные слова внутри одного раздела «Частые ошибки»',async t=>{
  const vite=await server(t)
  const {Stats}=await vite.ssrLoadModule('/components/Analytics.tsx')
  const q=paperById.get('reshu-9-50298')
  const history=[{id:q.id,task:9,date:Date.now(),tags:q.ruleTags,correct:false,uid:'a',seconds:33,
    mistakes:[{tag:q.ruleTags[0],kind:'missing'}],notes:['','','','','и'],confidence:'sure'}]
  const html=renderToStaticMarkup(h(Stats,{storage:'profile',daily:activity(history),streak:activity(history),progress:{history,saved:[]},start:()=>{}}))
  const panel=html.split('<summary>Частые ошибки</summary>')[1].split('</details>')[0]
  const text=panel.replace(/<[^>]+>/g,'')
  assert.match(text,/Пропуск/)
  assert.match(text,/Ошибка переноса/)
  assert.match(text,/винегрет/)
  assert.doesNotMatch(panel,/<details/)
  assert.doesNotMatch(html,/Концентрация|ослабло внимание/)
})

test('В настройках есть таймер, нет перепроверки и оценки уверенности',async t=>{
  const vite=await server(t,[{name:'settings-test',enforce:'pre',load(id){
      if(id.endsWith('/components/InstallApp.tsx'))return 'export const InstallApp=()=>null'
      if(id.endsWith('/components/Gemini.tsx'))return 'export const GeminiSettings=()=>null'
  }}])
  const {Settings}=await vite.ssrLoadModule('/components/Settings.tsx')
  const html=renderToStaticMarkup(h(Settings,{size:1,storage:'profile',minEnabled:true}))
  assert.match(html,/Минимальное время решения/)
  assert.doesNotMatch(html,/перепроверк/i)
  assert.equal(html.includes('Оценка уверенности'),false)
})

test('Вчерашний результат виден в календаре без отдельной строки в профиле',async t=>{
  const vite=await server(t)
  const {ActivityPanel}=await vite.ssrLoadModule('/components/ActivityPanel.tsx')
  const daily=activity([{id:'a',date:new Date(2027,0,1,12).getTime(),correct:true}],dayNumber(new Date(2027,0,1)))
  const html=renderToStaticMarkup(h(ActivityPanel,{daily,streak:activity([],daily.today+1)}))
  assert.ok(html.includes('раз в сутки')&&html.includes('полночь'))
  assert.ok(html.includes('lucide-flame'))
  assert.ok(!html.includes('Вчера'))
  assert.doesNotMatch(html,/Проверки|С первого раза/)
  assert.ok(html.includes('<small>1</small><strong>1</strong>'))
  assert.ok(!html.includes('Проверьте сегодня'))
})

test('Новая ошибка сразу попадает в тренировку, а в статистику только со следующей полуночи',async()=>{
  const {completedHistory}=await import('../engine/activity.ts')
  const {makeDeck,coverage}=await import('../engine/training.ts')
  const midnight=new Date(2027,0,1)
  const day=dayNumber(midnight)
  const pool=[{id:'a',taskNumber:9}]
  const history=[{id:'a',date:+midnight-1,correct:true},{id:'a',date:+midnight,correct:false}]
  assert.deepEqual(completedHistory([],day),[])
  const yesterday=completedHistory(history,day)
  assert.deepEqual(yesterday,[history[0]])
  assert.equal(coverage(pool,yesterday)[0].solved,1)
  assert.deepEqual(makeDeck(pool,'mistakes','',{history,saved:[]}),pool)
  assert.equal(coverage(pool,completedHistory(history,day+1))[0].errors,1)
})

test('Огонёк учитывает первый верный ответ сегодня, серия растёт один раз, вчерашние цифры не меняются',async t=>{
  const vite=await server(t)
  const {ActivityPanel}=await vite.ssrLoadModule('/components/ActivityPanel.tsx')
  const midnight=+new Date(2027,0,2)
  const today=dayNumber(new Date(midnight))
  const history=[{id:'a',date:midnight-1,correct:true}]
  const daily=activity(history,today-1)
  function check(day,lit,days){
    const streak=activity(history,day)
    const html=renderToStaticMarkup(h(ActivityPanel,{daily,streak}))
    assert.equal(/lucide-flame[^"]* lit/.test(html),lit)
    assert.ok(html.includes('Подряд<strong>'+days))
    assert.ok(html.includes('Решено сегодня<strong>'+(lit?1:0)+' '))
    assert.ok(html.includes('<small>1</small><strong>1</strong>'))
  }
  check(today,false,'1 день')
  history.push({id:'a',date:midnight,correct:false})
  check(today,false,'1 день')
  history.push({id:'a',date:midnight+1000,correct:true})
  check(today,true,'2 дня')
  history.push({id:'a',date:midnight+2000,correct:true},{id:'a',date:midnight+3000,correct:false})
  check(today,true,'2 дня')
  check(today+1,false,'2 дня')
  check(today+2,false,'0 дней')
})

test('Исправление в той же карточке продлевает серию без новой попытки и изменения точности',()=>{
  const date=new Date(2027,0,2,12)
  const day=dayNumber(date)
  const history=[{id:'a',date:+date,correct:false}]
  const live=activity(history,day,undefined,[day,day-1,day,day+1])
  assert.equal(live.earnedToday,true)
  assert.equal(live.current,2)
  assert.equal(live.best,2)
  assert.equal(live.attempts(day),1)
  assert.equal(live.count(day),0)
  assert.equal(live.firstRight(day),0)
  assert.equal(activity([],day-1,undefined,[day]).best,0)
})

test('Исправления в разных карточках дают одну отметку серии в день на профиль',async t=>{
  const vite=await server(t,[{name:'offline',enforce:'pre',load(id){
    if(id.endsWith('/auth/telegramAuth.ts'))return 'export const syncDrills=()=>[]'
  }}])
  const {recordCorrection,cardCorrections}=await vite.ssrLoadModule('/sync/drills.ts')
  const correctedIds=(key,day)=>cardCorrections(key).filter(row=>row.day===day).map(row=>row.id)
  const data=new Map()
  localStorage.getItem=k=>data.get(k)
  localStorage.setItem=(k,v)=>data.set(k,v)
  globalThis.window=new EventTarget()
  t.after(()=>{delete globalThis.window})
  let updates=0
  window.addEventListener('drill-update',()=>updates++)
  recordCorrection('first',20000,'a')
  recordCorrection('first',20000,'a')
  recordCorrection('first',20000,'b')
  assert.deepEqual(correctedIds('first',20000).sort(),['a','b'])
  recordCorrection('first',20001,'a')
  recordCorrection('second',20001,'a')
  assert.equal(updates,4)
  assert.deepEqual(correctedIds('first',20000).sort(),['a','b'])
  assert.deepEqual(correctedIds('first',20001),['a'])
  assert.deepEqual(correctedIds('second',20000),[])
  assert.deepEqual(Object.keys(JSON.parse(data.get('first.corrections'))),['20000','20001'])
  assert.deepEqual(Object.keys(JSON.parse(data.get('second.corrections'))),['20001'])
})

test('Сегодня считаются разные верно решённые задания, включая повторы и исправления',()=>{
  const midnight=new Date(2027,0,1)
  const day=dayNumber(midnight)
  const history=[
    {id:'a',date:+midnight-1,correct:true},
    {id:'b',date:+midnight-1,correct:true},
    {id:'a',date:+midnight,correct:true},
    {id:'a',date:+midnight+1,correct:true},
    {id:'c',date:+midnight+2,correct:false},
    {id:'d',date:+midnight+3,correct:false},
    {id:'a',date:+midnight+4,correct:false}
  ]
  const live=activity(history,day,undefined,[day],[{day,id:'a'},{day,id:'c'}])
  assert.equal(live.solvedToday,2)
  assert.equal(live.count(day),2)
  assert.equal(live.count(day-1),2)
  const closed=activity(history,day+1,undefined,[day],[{day,id:'c'},{day,id:'c'}])
  assert.equal(closed.count(day),2)
  assert.equal(closed.solvedToday,0)
  assert.equal(activity(history,day+1).solvedToday,0)
})

test('Архив исправлений использует дату второй попытки и исключает неверные и непроверенные ответы',async()=>{
  const {archivedCorrections}=await import('../engine/activity.ts')
  const date=+new Date(2027,0,2)
  const day=dayNumber(new Date(date))
  const detail={kind:'correction',correct:true,pending:false,attempt:{id:'a',date:date-1,correct:true}}
  const rows=[detail,{...detail,pending:true},{...detail,kind:'exam'},{...detail,correct:false},null].map(detail=>({date,detail}))
  assert.deepEqual(archivedCorrections(rows),[{id:'a',day}])
})

test('Смена часового пояса не переносит исправление на второй день при чтении журнала',async()=>{
  const {archivedCorrections}=await import('../engine/activity.ts')
  const date=+new Date(2027,0,2,23,55)
  const day=dayNumber(new Date(date))+1
  const detail={kind:'correction',correct:true,pending:false,attempt:{id:'a',correct:true}}
  const known=[{day,id:'a',stamp:date+1}]
  assert.deepEqual(archivedCorrections([{date,detail}],known),[{id:'a',day}])
  assert.deepEqual(archivedCorrections([{date,detail:{...detail,day}}]),[{id:'a',day}])
})
