// Run with node scripts/archive-browser.mjs and Playwright installed.
import {createServer} from 'vite'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
const {chromium,webkit}=await import(process.env.PLAYWRIGHT_MODULE||'playwright')
const vite=await createServer({server:{host:'127.0.0.1',port:0}})
await vite.listen()
const origin=new URL(vite.resolvedUrls.local[0]).origin
try{
for(const engine of [chromium,webkit]){
  const browser=await engine.launch({executablePath:process.env[engine.name().toUpperCase()+'_PATH']})
  try{
    const context=await browser.newContext()
    await context.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort())
    const tab=async()=>{
      const page=await context.newPage()
      page.on("requestfailed",r=>console.error(r.url(),r.failure())).on("response",r=>{if(!r.ok())console.error(r.url(),r.status())})
      await page.goto(origin+'/manifest.webmanifest')
      await page.evaluate(async()=>{window.archive=await import('/sync/archive.ts')})
      return page
    }
    const page=await tab()
    const key='zap.cloud.v1.alice'
    const replica=uid=>({history:[{uid,id:'item',task:4,date:1,seconds:10,correct:true,tags:['a'],mistakes:[]}],saved:[],skips:[],base:{rev:2,total:1,saved:[],skips:[]}})
    const snapshots={[key]:replica('a'),'zap.cloud.v1.bob':replica('b'),'zap.theme':true,
      'zap.pronouns.alice.week':{example:1},'zap.trainer.mode.alice':'auto','zap.import.v1':[],
      'zap.chat.v1.user.alice':{messages:[]}}
    await page.evaluate(async data=>{
      for(const [k,v] of Object.entries(data))localStorage.setItem(k,JSON.stringify(v))
      localStorage.setItem('sb-access-token','secret')
      await archive.prepareArchive()
      localStorage.clear()
    },snapshots)
    const other=await tab()
    const restored=await other.evaluate(async()=>{
      await archive.prepareArchive()
      return Object.fromEntries(Object.keys(localStorage).map(k=>[k,JSON.parse(localStorage[k])]))
    })
    assert.deepEqual(restored,snapshots)
    await Promise.all([page,other].map((p,i)=>p.evaluate(async ([key,value])=>{
      const {write}=await import('/engine/storage.ts')
      write(key,value)
      archive.appendCheck('zap.pronouns.alice',{kind:'proof',answer:value.history[0].uid})
      await archive.readChecks('zap.pronouns.alice')
    },[key,replica('c'+i)])))
    const fresh=await tab()
    const data=await fresh.evaluate(async key=>{
      localStorage.setItem(key,'{broken')
      await archive.prepareArchive()
      return [JSON.parse(localStorage[key]).history.map(a=>a.uid).sort(),
        (await archive.readChecks('zap.pronouns.alice')).length,
        (await archive.readChecks('zap.pronouns.bob')).length]
    },key)
    assert.deepEqual(data,[['a','c0','c1'],2,0])
    await fresh.evaluate(async ([key,value])=>{
      Storage.prototype.setItem=()=>{throw new DOMException('Full','QuotaExceededError')}
      const {write}=await import('/engine/storage.ts')
      write(key,value)
      archive.appendCheck('zap.pronouns.alice',{kind:'quick',answer:1})
      await archive.readChecks('zap.pronouns.alice')
    },[key,replica('quota')])
    await other.evaluate(([key,value])=>localStorage.setItem(key,JSON.stringify(value)),[key,replica('offline')])
    const again=await tab()
    assert.deepEqual(await again.evaluate(async key=>{
      await archive.prepareArchive()
      return [JSON.parse(localStorage[key]).history.length,(await archive.readChecks('zap.pronouns.alice')).length]
    },key),[5,3])
    await again.evaluate(([key,attempt])=>{
      localStorage.setItem('zap.pronouns.alice.week','{broken')
      localStorage.setItem(key,JSON.stringify({saved:[],history:[{...attempt,uid:'part'}]}))
      const row={profile:'zap.pronouns.alice',date:1,uid:'pending',detail:{kind:'exam',attempt,pending:false}}
      localStorage.setItem('zap.pending-check.pending',JSON.stringify(row))
    },[key,replica('last').history[0]])
    const recovered=await tab()
    assert.deepEqual(await recovered.evaluate(async key=>{
      await archive.prepareArchive()
      const p=JSON.parse(localStorage[key])
      return [p.history.length,p.base?.rev,(await archive.readChecks('zap.pronouns.alice')).length,localStorage.getItem('zap.pronouns.alice.week')]
    },key),[7,0,4,'{"example":1}'])
    assert.deepEqual(await recovered.evaluate(async()=>{
      const checks=await archive.readChecks('zap.pronouns.alice')
      await archive.importChecks('zap.pronouns.alice',checks)
      await archive.importChecks('zap.pronouns.alice',checks)
      return [(await archive.readChecks('zap.pronouns.alice')).length,(await archive.readChecks('zap.pronouns.bob')).length]
    }),[4,0])
    const blocked=await tab()
    assert.deepEqual(await blocked.evaluate(async key=>{
      Storage.prototype.setItem=()=>{throw Error('denied')}
      Storage.prototype.getItem=()=>{throw Error('denied')}
      await archive.prepareArchive()
      const {read}=await import('/engine/storage.ts')
      return [read(key,null)?.history.length,!!archive.archiveWarning()]
    },key),[7,true])
    const interrupted=await tab()
    await interrupted.evaluate(async()=>{
      Object.defineProperty(window,'indexedDB',{value:undefined})
      await archive.prepareArchive()
      archive.appendCheck('zap.pronouns.alice',{kind:'quiz',answer:'offline'})
    })
    const retry=await tab()
    assert.deepEqual(await retry.evaluate(async()=>{
      await archive.prepareArchive()
      const checks=await archive.readChecks('zap.pronouns.alice')
      return [checks.length,checks.some(c=>c.detail.answer==='offline'),
        Object.keys(localStorage).some(k=>k.startsWith('zap.pending-check.'))]
    }),[5,true,false])
    const ui=await browser.newPage()
    await ui.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort())
    await ui.addInitScript(()=>localStorage.setItem('zap.trainer.mode.local','17'))
    await ui.goto(origin)
    await ui.locator('.feed-slide:not(.preview)').getByRole('button',{name:'Не знаю',exact:true}).click()
    await ui.goto(origin+'/#settings')
    const take=async()=>{
      const downloading=ui.waitForEvent('download')
      await ui.getByRole('button',{name:'Экспорт JSON'}).click()
      return JSON.parse(await readFile(await (await downloading).path(),'utf8'))
    }
    const exported=await take()
    assert.equal(exported.history.length,1)
    const logged=exported.checks[0].detail
    assert.equal(logged.unknown,true)
    assert.ok(logged.build&&logged.bank&&logged.schema===3)
    assert.equal(logged.choice.algorithm,'manual')
    assert.equal(logged.choice.build,logged.build)
    assert.equal(logged.choice.bank,logged.bank)
    assert.equal('choice' in exported.history[0],false)
    assert.equal(exported.checks[0].detail.attempt.uid,exported.history[0].uid)
    assert.ok(!('profile' in exported.checks[0]))
    await ui.getByLabel('Импорт JSON').setInputFiles({name:'test.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(exported))})
    await ui.getByText('Добавлено попыток — 0').waitFor()
    const afterImport=await take()
    assert.ok(afterImport.analysis.asOf>=exported.analysis.asOf)
    afterImport.analysis.asOf=exported.analysis.asOf
    assert.deepEqual(afterImport,exported)
    console.log(engine.name(),'OK')
  }finally{await browser.close()}
}
}finally{await vite.close()}
