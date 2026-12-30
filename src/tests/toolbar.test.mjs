import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createElement as h} from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import {createServer} from 'vite'

test('Панель тренировки без таймера скрытия статистики и огонька за сегодня',async t=>{
  const vite=await createServer({
    server:{middlewareMode:true,ws:false,hmr:false,watch:null},
    optimizeDeps:{noDiscovery:true}
  })
  t.after(()=>vite.close())
  const {TaskFilters}=await vite.ssrLoadModule('/components/TaskFilters.tsx')
  const html=renderToStaticMarkup(h(TaskFilters,{
    counts:[{task:9,solved:3,total:10,errors:1}],mode:9,tag:'',change:()=>{}
  }))
  assert.match(html,/3\/10/)
  assert.doesNotMatch(html,/quiet-control|Скрыть статистику|role="timer"|daily-count|Решено сегодня|lucide-flame/)
})
