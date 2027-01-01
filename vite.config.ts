import { createHash, randomUUID } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { defineConfig } from 'vite'

// Keep one source JSON for offline validation. The browser loads the long
// passages separately, without fetching them for punctuation-only sessions.
const bankHash=createHash('sha256')
for(const dir of ['src/data','src/rules']){
  for(const file of readdirSync(dir).sort())bankHash.update(file).update(readFileSync(dir+'/'+file))
}
bankHash.update(readFileSync('src/engine/stressSets.ts'))
const bankId=bankHash.digest('hex').slice(0,16)
const buildId=randomUUID()

export default defineConfig(({ command }) => ({
  define: { __BANK_ID__:JSON.stringify(bankId), __BUILD_ID__:JSON.stringify(buildId), __DEV_SERVER__: JSON.stringify(command === 'serve') },
  plugins:[{
    name:'reading-passages',
    enforce:'pre',
    transform(code,id){
      if(!id.endsWith('/reshu.json')&&!id.endsWith('/reshu.json?passages'))return
      const bank=JSON.parse(code)
      if(id.endsWith('?passages'))return JSON.stringify(bank.texts)
      // Word-level history and recommendations need all gaps even on a cold profile visit.
      const spelling=new Set(bank.rows.filter((r:{task:number})=>r.task===15).map((r:{text:number})=>r.text))
      bank.deferred=bank.texts.map((s:string,i:number)=>s.length>500&&!spelling.has(i)?s.length:0)
      bank.texts=bank.texts.map((s:string,i:number)=>bank.deferred[i]?s.slice(0,200)+'…':s)
      return JSON.stringify(bank)
    },
  }],
  root: 'src',
  base: './',
  publicDir: 'public',
  build: { rollupOptions:{output:{manualChunks(id){
    if(id.endsWith('/reshu.json'))return 'reading-bank'
    if(id.endsWith('/shkolkovo.json'))return 'punctuation-bank'
  }}}, outDir: '../dist', emptyOutDir: true },
}))
