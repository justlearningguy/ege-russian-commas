import test from 'node:test'
import assert from 'node:assert/strict'
import {keyLink,keyCode} from '../auth/transferLink.ts'
import {scanCode} from '../auth/qrLogin.ts'

test('Ссылка Gemini не включает параметры страницы и не подтверждает вход',()=>{
  const code='ABCDEF0123456789'
  const link=keyLink('https://site.example/app/?extra=value#chat',code)
  assert.equal(link,'https://site.example/app/#gemini='+code)
  assert.equal(keyCode(new URL(link).hash),code)
  assert.equal(scanCode(new URL(link).hash),undefined)
  for(const hash of ['#qr='+code,'#gemini='+code+'1','#gemini='+code+'&extra=1','#gemini=bad'])
    assert.equal(keyCode(hash),undefined)
  assert.throws(()=>keyLink(link,''))
})
