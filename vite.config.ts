import { defineConfig } from 'vite'

// Keep one source JSON for offline validation. The browser loads the long
// passages separately, without fetching them for punctuation-only sessions.
export default defineConfig(({ command }) => ({
  define: { __DEV_SERVER__: JSON.stringify(command === 'serve') },
  plugins:[{
    name:'reading-passages',
    enforce:'pre',
    transform(code,id){
      if(!id.endsWith('/reshu.json')&&!id.endsWith('/reshu.json?passages'))return
      const bank=JSON.parse(code)
      if(id.endsWith('?passages'))return JSON.stringify(bank.texts)
      bank.deferred=bank.texts.map((s:string)=>s.length>500?s.length:0)
      bank.texts=bank.texts.map((s:string)=>s.length>500?s.slice(0,200)+'…':s)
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
