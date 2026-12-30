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

test('В настройках сохранены переключатели таймера и проверки, оценка уверенности убрана',async t=>{
  const vite=await server(t,[{name:'settings-test',enforce:'pre',load(id){
      if(id.endsWith('/components/InstallApp.tsx'))return 'export const InstallApp=()=>null'
      if(id.endsWith('/components/Gemini.tsx'))return 'export const GeminiSettings=()=>null'
  }}])
  const {Settings}=await vite.ssrLoadModule('/components/Settings.tsx')
  const html=renderToStaticMarkup(h(Settings,{size:1,storage:'profile',minEnabled:true,recheckEnabled:true}))
  assert.match(html,/Минимальное время решения/)
  assert.match(html,/Перепроверка ответа/)
  assert.equal(html.includes('Оценка уверенности'),false)
})

test('В профиле видны огонёк, вчерашний результат и период обновления',async t=>{
  const vite=await server(t)
  const {ActivityPanel}=await vite.ssrLoadModule('/components/ActivityPanel.tsx')
  const daily=activity([{id:'a',date:new Date(2027,0,1,12).getTime(),correct:true}],dayNumber(new Date(2027,0,1)))
  const html=renderToStaticMarkup(h(ActivityPanel,{daily,streak:activity([],daily.today+1)}))
  assert.ok(html.includes('раз в сутки')&&html.includes('полночь'))
  assert.ok(html.includes('lucide-flame')&&html.includes('Вчера<strong>1 '))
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
    assert.ok(html.includes('Вчера<strong>1 '))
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
