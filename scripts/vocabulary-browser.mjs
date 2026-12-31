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
   const page=await browser.newPage({viewport:{width:360,height:780},reducedMotion:'reduce'})
   page.setDefaultTimeout(5000)
   const errors=[]
   page.on('pageerror',e=>errors.push(e.message))
   await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort())
   await page.goto(origin+'/manifest.webmanifest')
   await page.evaluate(()=>{
    const set=(name,obj)=>localStorage.setItem('zap.'+name,JSON.stringify(obj))
    set('pronouns.local.minimum',false)
    set('pronouns.local.words',{'город:1':{level:-1,due:100,stamp:2},'мост:1':{level:2,due:99999,stamp:3},'лес:1':{level:-1,due:0,stamp:4}})
    set('pronouns.local.autoDistance',8)
    set('trainer.mode.local.miniTopics',[])
    set('trainer.mode.local.excluded',Array.from({length:26},(_,i)=>i+1).filter(i=>i!==4))
   })
   await page.goto(origin)
   const slide=page.locator('.feed-slide:not(.preview)')
   const button=name=>slide.getByRole('button',{name,exact:true})
   const spacing=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('zap.pronouns.local.autoDistance')))
   for(let i=1;i<=15;i++){
    await button('Не знаю').click()
    await button('Далее').waitFor()
    if(i===1)await page.reload()
    await button('Далее').click()
    if(i===1)assert.equal((await spacing()).word,9)
    if(i===2){
      await slide.locator('.word-test').waitFor()
      assert.equal((await spacing()).word,0)
      assert.equal(await slide.locator('.word-gap').textContent(),'грод')
      await slide.getByLabel('Пропущенная буква').fill('о')
      await button('Проверить').click()
      await slide.getByText('Верно!',{exact:true}).waitFor()
      await button('Далее').click()
      assert.equal((await spacing()).word,0)
    }
    await button('Не знаю').waitFor()
   }
   assert.equal((await spacing()).word,13)
   assert.deepEqual(errors,[])
   console.log(engine.name(),'mobile auto, reload, due word, successful grade, no early repeat OK')
  }finally{await browser.close()}
 }
}finally{await vite.close()}
