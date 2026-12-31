// Run with Playwright installed. All chat data is synthetic.
import assert from 'node:assert/strict'
import {createServer} from 'vite'
const {chromium,webkit}=await import(process.env.PLAYWRIGHT_MODULE||'playwright')
const vite=await createServer({server:{host:'127.0.0.1',port:0,watch:null}})
await vite.listen()
const origin=new URL(vite.resolvedUrls.local[0]).origin
try{
  for(const engine of [chromium,webkit]){
    const browser=await engine.launch()
    try{
      for(const failure of ['offline','render','none']){
        const page=await browser.newPage({viewport:{width:390,height:844}})
        page.setDefaultTimeout(5000)
        const errors=[]
        page.on('pageerror',error=>errors.push(error.message))
        let requested=false
        await page.route('**/*',route=>{
          const url=new URL(route.request().url())
          if(url.origin!==origin)return route.abort()
          if(url.pathname.endsWith('/react-markdown.js')){
            requested=true
            if(failure==='offline')return route.abort()
            if(failure==='render')return route.fulfill({contentType:'text/javascript',body:'export default function Markdown(){throw Error("Bad markup")}'})
          }
          return route.continue()
        })
        await page.addInitScript(()=>localStorage.setItem('zap.chat.v1.local',JSON.stringify({
          messages:[{role:'user',text:'Почему?'},{role:'model',text:'**Ответ**\nВторая строка'}]
        })))
        await page.goto(origin)
        const open=label=>page.locator('nav.dock').getByRole('link',{name:label,exact:true}).click()
        await open('ИИ-чат')
        await page.waitForFunction(()=>document.querySelector('.model strong, .model .plain-answer')||!document.querySelector('#root').children.length)
        assert.ok(requested)
        assert.deepEqual(errors,[])
        const answer=page.locator(failure==='none'?'.model strong':'.model .plain-answer')
        assert.match(await answer.innerText(),/Ответ/)
        const draft=page.getByLabel('Вопрос Gemini')
        await draft.fill('Черновик')
        await open('Тренажёр')
        await open('ИИ-чат')
        assert.equal(await draft.inputValue(),'Черновик')
        assert.match(await answer.innerText(),/Ответ/)
        if(failure==='none'){
          await open('Профиль')
          await page.getByText('Прогресс за всё время',{exact:true}).waitFor()
          const profile=await page.locator('main').textContent()
          await open('Настройки')
          const settings=await page.locator('#gemini-settings').textContent()
          assert.doesNotMatch(profile,/анализ недели|разобрать неделю/i)
          assert.doesNotMatch(settings,/анализа недели|сводная статистика/i)
          assert.match(settings,/выбранные причины ошибки/)
        }
        await page.close()
        console.log(engine.name(),failure,'OK')
      }
    }finally{await browser.close()}
  }
}finally{await vite.close()}
