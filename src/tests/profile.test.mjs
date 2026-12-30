import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createElement as h} from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import {createServer} from 'vite'
import {activity} from '../engine/activity.ts'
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
  const {FocusProvider}=await vite.ssrLoadModule('/components/Focus.tsx')
  const q=paperById.get('reshu-9-50298')
  const history=[{id:q.id,task:9,date:Date.now(),tags:q.ruleTags,correct:false,uid:'a',seconds:33,
    mistakes:[{tag:q.ruleTags[0],kind:'missing'}],notes:['','','','','и'],confidence:'sure'}]
  const html=renderToStaticMarkup(h(FocusProvider,{storage:'profile',history},
    h(Stats,{storage:'profile',daily:activity(history),progress:{history,saved:[]},start:()=>{}})))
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
