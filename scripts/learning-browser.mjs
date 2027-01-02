// Fresh local profiles only. Run with PLAYWRIGHT_MODULE pointing to Playwright if needed.
import assert from 'node:assert/strict'
import {createServer} from 'vite'

const {chromium,webkit}=await import(process.env.PLAYWRIGHT_MODULE||'playwright')
const vite=await createServer({server:{host:'127.0.0.1',port:0,watch:null,hmr:false}})
await vite.listen()
const origin=new URL(vite.resolvedUrls.local[0]).origin

async function mobile(browser,width){
  const context=await browser.newContext({
    viewport:{width,height:width===360?780:844},isMobile:true,hasTouch:true,
    reducedMotion:'reduce',serviceWorkers:'block',
  })
  try{
    await context.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort())
    await context.routeWebSocket(/.*/,socket=>socket.close())
    const page=await context.newPage()
    page.setDefaultTimeout(7000)
    const errors=[]
    page.on('pageerror',error=>errors.push(error.message))
    const button=name=>page.getByRole('button',{name,exact:true})
    const words=page.locator('.feed-slide:not(.preview) .stress-check button[aria-pressed]:visible')
    const checks=()=>page.evaluate(async()=>{
      const {readChecks}=await import('/sync/archive.ts')
      return (await readChecks('zap.pronouns.local')).filter(row=>row.detail.kind==='exam'&&row.detail.attempt?.stressRound).length
    })
    async function layout(stage){
      const size=await page.evaluate(async()=>{
        await document.fonts.ready
        return [innerWidth,document.documentElement.scrollWidth]
      })
      assert.deepEqual(size,[width,width],stage+' — горизонтальная прокрутка')
      assert.doesNotMatch(await page.locator('body').innerText(),/эксперимент/i)
      assert.equal(await page.getByRole('button',{name:/^Сравнить (способы|алгоритмы|тренировки|ленты)/i}).count(),0)
    }

    await page.goto(origin+'/#stats')
    await page.getByRole('heading',{name:'Профиль',exact:true}).waitFor()
    await layout('Профиль')
    const start=page.getByRole('button',{name:/^Пройти №4/})
    assert.ok(await start.isVisible(),'В профиле должна быть доступна кнопка «Пройти №4»')
    await start.tap()
    await button('Проверить').waitFor()
    await button('Не знаю').waitFor()
    assert.equal(await words.count(),5)
    await layout('Пятёрка')
    for(const word of await words.all()){
      assert.equal(await word.getAttribute('aria-pressed'),'false')
      assert.ok(await word.evaluate(el=>{
        const rect=el.getBoundingClientRect()
        return rect.left>=0&&rect.right<=innerWidth&&el.scrollWidth<=el.clientWidth+1
      }),await word.innerText())
    }
    await page.waitForTimeout(1300)
    await words.first().tap()
    assert.equal(await words.first().getAttribute('aria-pressed'),'true')
    assert.equal(await checks(),0)
    await button('Проверить').tap()
    await button('К разбору').tap()
    const next=button('Далее')
    await next.waitFor()
    await layout('Разбор')
    assert.equal(await checks(),1)
    await next.tap()
    await button('Не знаю').waitFor()
    assert.equal(await words.count(),5)
    assert.ok(await words.evaluateAll(items=>items.every(el=>el.getAttribute('aria-pressed')==='false')))
    await button('Не знаю').tap()
    await next.waitFor()
    assert.equal(await checks(),2)
    const durations=await page.evaluate(async()=>{
      const {readChecks}=await import('/sync/archive.ts')
      return (await readChecks('zap.pronouns.local')).filter(row=>row.detail.kind==='exam'&&row.detail.attempt?.stressRound).map(r=>r.detail.seconds)
    })
    assert.ok(durations[0]>durations[1],'Пятёрки используют отдельные таймеры')

    await page.locator('nav.dock').getByRole('link',{name:'Настройки'}).tap()
    const legacy=page.getByRole('switch',{name:/^Прежняя лента/})
    await page.getByRole('switch',{name:/^Тёмная тема/}).waitFor()
    assert.equal(await legacy.count(),0)
    await layout('Настройки')
    await page.evaluate(()=>localStorage.setItem('zap.pronouns.local.legacyFeed','true'))
    await page.reload()
    await page.getByRole('switch',{name:/^Тёмная тема/}).waitFor()
    assert.equal(await legacy.count(),0)
    assert.equal(await checks(),2)
    await page.goto(origin+'/#trainer')
    await page.evaluate(()=>{localStorage.setItem('zap.trainer.mode.local',JSON.stringify('auto')); localStorage.removeItem('zap.trainer.mode.local.resume')})
    await page.reload()
    await page.locator('.feed-slide:not(.preview)').getByRole('button',{name:'Не знаю',exact:true}).tap()
    const choice=await page.evaluate(async()=>{
      const {readChecks}=await import('/sync/archive.ts')
      return (await readChecks('zap.pronouns.local')).findLast(row=>row.detail.kind==='exam')?.detail
    })
    assert.equal(choice.unknown,true)
    assert.equal(choice.choice.algorithm,'balanced-v4')
    assert.ok(choice.choice.reason&&choice.choice.keyVersion&&choice.choice.build===choice.build)
    await page.goto(origin+'/#settings')
    const synthetic=await page.evaluate(async()=>{
      const {builtIn}=await import('/engine/storage.ts')
      const {stressSets}=await import('/engine/stressSets.ts')
      const {ALL_TASKS}=await import('/engine/model.ts')
      const time=i=>Date.now()-(5-i)*86400000
      const history=ALL_TASKS.filter(n=>n!==4).flatMap(n=>builtIn.filter(q=>q.taskNumber===n&&q.key!=='pending')
        .slice(0,4).map(({id,ruleTags},i)=>({uid:'test-'+id,id,task:n,tags:ruleTags,seconds:30,
          correct:true,mistakes:[],date:time(n===5&&i<3?0:i)})))
      const checks=stressSets.slice(3,7).map(({id,words,key},i)=>({uid:id,date:time(i),
        detail:{kind:'stressSet',id,words,answer:key,unknown:false,seconds:24,correct:true}}))
      return {history,saved:[],checks}
    })
    await page.getByLabel('Импорт JSON').setInputFiles({name:'synthetic.json',mimeType:'application/json',
      buffer:Buffer.from(JSON.stringify(synthetic))})
    await page.getByText(/Добавлено попыток/).waitFor()
    await page.goto(origin+'/#stats')
    await page.locator('.score-pair').waitFor()
    const chart=page.getByRole('slider',{name:/Прогноз по дням/})
    assert.equal(await chart.getAttribute('aria-valuemax'),'3')
    assert.equal(await page.getByText('Архив прежней формулы').count(),0)
    assert.equal(await page.locator('.score-chart').count(),1)
    assert.equal(await chart.locator('polyline').count(),1)
    await chart.press('Home')
    assert.equal(await chart.locator('i').count(),1)
    assert.match(await page.locator('.score-caption b').innerText(),/^\d+ втор/)
    assert.equal(await chart.getAttribute('aria-valuenow'),'0')
    assert.match(await chart.getAttribute('aria-valuetext'),/охват/)
    await chart.press('End')
    assert.match(await chart.getAttribute('aria-valuetext'),/первичных.*вторичных/)
    await page.getByText('Освоение правил',{exact:true}).tap()
    await page.locator('.rule-progress .row').first().waitFor()
    await layout('Полный прогноз и правила')
    assert.deepEqual(errors,[])
    console.log(browser.browserType().name(),width,'№4, журнал, Авто, прогноз и освоение OK')
  }finally{await context.close()}
}

try{
  for(const engine of [chromium,webkit]){
    const browser=await engine.launch({executablePath:process.env[engine.name().toUpperCase()+'_PATH']})
    try{
      for(const width of [360,390]){
        try{await mobile(browser,width)}
        catch(error){
          console.error(engine.name(),width,error)
          process.exitCode=1
        }
      }
    }finally{await browser.close()}
  }
}finally{await vite.close()}
