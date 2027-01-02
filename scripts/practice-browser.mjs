// Local synthetic profile. The test never contacts external services.
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import { createServer } from 'vite'
import { stressPool } from '../src/engine/stress.ts'
const {chromium,webkit}=await import(process.env.PLAYWRIGHT_MODULE||'playwright')
const vite=await createServer({server:{host:'127.0.0.1',port:0,watch:null}})
await vite.listen()
const origin=new URL(vite.resolvedUrls.local[0]).origin
try{
  for(const engine of [chromium,webkit]){
    const browser=await engine.launch()
    try{
      const page=await browser.newPage({viewport:{width:360,height:780},reducedMotion:'reduce'})
      page.setDefaultTimeout(7000)
      const errors=[]
      page.on('pageerror',error=>errors.push(error.message))
      await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort())
      await page.goto(origin+'/manifest.webmanifest')
      const id=stressPool.find(q=>q.stress.marked==='бАнты').id
      await page.evaluate(({id,pool,night})=>{
        const history=pool.map(({id,ruleTags},i)=>({
          id,uid:'wrong'+i,task:4,tags:ruleTags,seconds:1,correct:false,
          date:+new Date(new Date().setHours(-12,0,0,0))+i,mistakes:[{tag:ruleTags[0],kind:'missing'}]
        }))
        const save=(key,value)=>localStorage.setItem(key,JSON.stringify(value))
        save('zap.theme',night)
        save('zap.progress.v1',{history,saved:[]})
        save('zap.pronouns.local.recheck',true)
        save('zap.trainer.mode.local',4)
        save('zap.trainer.mode.local.resume',{mode:4,tag:'',review:false,cards:[[id]],index:0,
          frames:{[id]:{selected:[],elapsed:5000}}})
      },{id,pool:stressPool.slice(2,12),night:engine===webkit})
      await page.goto(origin)
      const word=page.locator('.feed-slide:not(.preview) .stress-check button')
      const submit=page.locator('.actions .check').first()
      await word.first().waitFor()
      const words=await word.allInnerTexts()
      assert.equal(words.length,5)
      assert.ok(words.some(x=>x.toLowerCase().includes('банты')))
      const key=words.flatMap((x,i)=>stressPool.some(q=>q.stress.marked===x.split(' ')[1])?[i]:[])
      assert.ok(key.length>=2)
      for(const i of key)await word.nth(i).click()
      await page.reload()
      await word.first().waitFor()
      assert.deepEqual(await word.allInnerTexts(),words)
      await page.waitForTimeout(2150)
      await word.nth(key[0]).click()
      await submit.click()
      await page.locator('.retry-note').waitFor()
      assert.equal(await page.locator('dialog[open]').count(),0)
      await word.nth(key[0]).click()
      await submit.click()
      await page.locator('.feedback.yes').waitFor()
      const cause=name=>page.locator('.reflection').getByRole('button',{name,exact:true})
      await cause('Поторопился').click()
      await cause('Отвлёкся').click()
      if(process.env.PREVIEW_DIR){
        await page.locator('.reflection').evaluate(el=>el.scrollIntoView({block:'center'}))
        await page.screenshot({path:process.env.PREVIEW_DIR+'/'+engine.name()+'-causes.png'})
      }
      await page.reload()
      for(const name of ['Поторопился','Отвлёкся']){
        assert.equal(await cause(name).getAttribute('aria-pressed'),'true')
      }
      await cause('Отвлёкся').click()
      assert.equal(await cause('Отвлёкся').getAttribute('aria-pressed'),'false')
      assert.equal(await cause('Поторопился').getAttribute('aria-pressed'),'true')
      assert.ok(await page.locator('.reflection').evaluate(el=>el.scrollWidth<=el.clientWidth+1))
      await page.locator('nav.dock').getByRole('link',{name:'Профиль'}).click()
      assert.match(await page.locator('.daily-metrics').innerText(),/1 задание/)
      assert.doesNotMatch(await page.locator('.activity').textContent(),/Проверки|С первого раза/)
      assert.equal(await page.evaluate(()=>JSON.parse(localStorage['zap.progress.v1']).history.filter(a=>!a.correct).length),11)
      if(process.env.PREVIEW_DIR)await page.screenshot({path:process.env.PREVIEW_DIR+'/'+engine.name()+'-profile.png'})
      await page.locator('nav.dock').getByRole('link',{name:'Настройки'}).click()
      async function download(tab){
        const pending=tab.waitForEvent('download')
        await tab.getByRole('button',{name:'Экспорт JSON'}).click()
        return JSON.parse(await readFile(await (await pending).path(),'utf8'))
      }
      const report=await download(page)
      assert.equal(report.analysis?.version,1)
      assert.equal(report.analysis.totals.total,11)
      assert.equal(report.analysis.byTask[4].revisions.worsened,1)
      assert.equal(report.analysis.byTask[4].corrections.withoutHint.correct,1)
      assert.deepEqual(report.analysis.byTask[4].causes,{rush:1})
      const first=report.checks.find(row=>row.detail.kind==='exam').detail
      assert.equal(first.revision,'worsened')
      assert.deepEqual(first.answer.selected,key.slice(1).map(i=>i+1))
      const clean=await browser.newPage()
      await clean.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort())
      await clean.goto(origin+'/#settings')
      await clean.getByLabel('Импорт JSON').setInputFiles({
        name:'report.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({...report,analysis:{}}))
      })
      await clean.getByText('Добавлено попыток — 11').waitFor({timeout:5000})
      await clean.reload()
      const restored=await download(clean)
      assert.ok(restored.analysis.asOf>=report.analysis.asOf)
      assert.deepEqual({...restored.analysis,asOf:report.analysis.asOf},report.analysis)
      // This scenario restores a pre-versioning snapshot. Only the submission build is known.
      assert.equal(first.choice,undefined)
      assert.ok(first.build&&first.bank&&first.schema===3)
      assert.equal(first.timerEnabled,true)
      assert.equal(first.assisted,false)
      assert.equal(first.recheckShown,false)
      assert.equal(first.format,'kim4')
      assert.equal('choice' in report.history.at(-1),false)
      assert.deepEqual(restored.history,report.history)
      assert.deepEqual(errors,[])
      console.log(engine.name(),'practice OK')
    }finally{await browser.close()}
  }
}finally{await vite.close()}
