import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'vite'

async function recorder(t){
  const vite=await createServer({
    server:{middlewareMode:true,ws:false,hmr:false,watch:null},
    optimizeDeps:{noDiscovery:true},
    plugins:[{name:'capture-checks',enforce:'pre',load(id){
      if(id.endsWith('/sync/archive.ts'))return `
        export const events=[]
        export function appendCheck(profile,detail){events.push({profile,detail})}
      `
    }}]
  })
  t.after(()=>vite.close())
  const {recordCheck,recordReview}=await vite.ssrLoadModule('/sync/checks.ts')
  const {events}=await vite.ssrLoadModule('/sync/archive.ts')
  return {recordCheck,recordReview,events}
}

test('Журнал связывает проверку и исправление, сохраняет «Не знаю», черновик и неподтверждённое задание',async t=>{
  const {recordCheck,events}=await recorder(t)
  const profile='zap.pronouns.user'
  const attempt=Object.freeze({uid:'first',id:'a',correct:false,seconds:11})
  const answer={draft:'Мой Ответ',selected:[3,2],notes:['а','и']}
  const first={kind:'exam',attempt,mode:'auto',unknown:false,pending:false,answer}
  recordCheck(profile,first)
  recordCheck(profile,{...first,kind:'correction',attempt:{...attempt,correct:true},answer:{...answer,draft:'новый'},elapsed:17})
  recordCheck(profile,{...first,attempt:{...attempt,uid:'pending'},unknown:true,pending:true})
  assert.deepEqual(events.map(({profile,detail:d})=>[profile,d.kind,d.attempt.uid,d.seconds,d.correct]),[
    [profile,'exam','first',11,false],[profile,'correction','first',6,true],[profile,'exam','pending',11,false]
  ])
  assert.deepEqual(events[0].detail.answer,answer)
  assert.equal(events[1].detail.answer.draft,'новый')
  assert.equal(events[2].detail.unknown,true)
  assert.equal(events[2].detail.answer.draft,undefined)
  assert.equal(events[2].detail.pending,true)
  assert.equal(attempt.correct,false)
})

test('Мини-проверки сохраняют фактический ввод, варианты выбора и время отдельно от истории ЕГЭ',async t=>{
  const {recordCheck,events}=await recorder(t)
  const profile='zap.pronouns.local'
  const card={draft:'И',answer:'ы',pick:undefined}
  const details=[
    {kind:'quick',card,correct:false},
    {kind:'quick',card:{...card,revealed:true,pick:'ы'},correct:true},
    {kind:'proof',card:{initial:[1],selected:[1,2]},correct:true},
    {kind:'quiz',card:{picks:[1,3],target:'личные'},topic:'Местоимения',correct:false},
    {kind:'vocabulary',card:{word:'часы',answer:'о',pos:1},correct:false},
    {kind:'recall',attemptUid:'first',options:['да','нет'],answer:1,correct:false}
  ]
  for(const detail of details)recordCheck(profile,{...detail,seconds:9})
  assert.deepEqual(events.map(({detail:d})=>d.answer),['И','ы',[1,2],[1,3],'о',1])
  assert.equal(events[1].detail.card.draft,'И')
  assert.equal(events[5].detail.attemptUid,'first')
  assert.ok(events.every(({profile:p,detail:d})=>p===profile&&d.seconds===9&&!d.attempt))
})

test('«К разбору» отмечает показ ответа без вымышленной второй попытки',async t=>{
  const {recordReview,events}=await recorder(t)
  recordReview('profile','first')
  assert.deepEqual(events,[{profile:'profile',detail:{kind:'review',attemptUid:'first'}}])
})
