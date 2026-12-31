// Run with node scripts/theme-browser.mjs and Playwright installed.
import assert from 'node:assert/strict'
import {createServer} from 'vite'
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
    const open=async()=>{
      const page=await context.newPage()
      await page.goto(origin+'/#settings')
      await page.getByRole('switch',{name:'Тёмная тема'}).waitFor()
      return page
    }
    const first=await open()
    const second=await open()
    const toggle=second.getByRole('switch',{name:'Тёмная тема'})
    const check=async(page,night)=>{
      await page.locator('html[data-theme='+(night?'night':'day')+']').waitFor({state:'attached',timeout:4000})
      assert.equal(await page.getByRole('switch',{name:'Тёмная тема'}).isChecked(),night)
    }
    await toggle.click()
    await check(second,true)
    await second.reload()
    await check(second,true)
    // A failed read at startup must never overwrite a saved choice.
    const interrupted=await context.newPage()
    await interrupted.addInitScript(()=>{
      const get=Storage.prototype.getItem
      Storage.prototype.getItem=function(key){
        if(key==='zap.theme')throw Error('Read unavailable')
        return get.call(this,key)
      }
    })
    await interrupted.goto(origin+'/#settings')
    await interrupted.getByRole('switch',{name:'Тёмная тема'}).waitFor()
    await check(interrupted,true)
    assert.equal(await second.evaluate(()=>localStorage.getItem('zap.theme')),'true')
    await check(first,true)
    await toggle.click()
    await check(first,false)
    await second.reload()
    await check(second,false)
    console.log(engine.name(),'passed')
  }finally{await browser.close()}
}
}finally{await vite.close()}
