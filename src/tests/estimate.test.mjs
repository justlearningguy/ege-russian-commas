import {test} from 'node:test'
import assert from 'node:assert/strict'
import {builtIn} from '../engine/storage.ts'
import {dayNumber} from '../engine/activity.ts'
import {ALL_TASKS} from '../engine/model.ts'
import * as score from '../engine/forecast.ts'
import {stressSets} from '../engine/stressSets.ts'
import {roundId} from '../engine/stressRound.ts'
const ms=86400000,date=Date.UTC(2026,5,2,12),day=dayNumber(new Date(date))
const pool=n=>builtIn.filter(q=>q.taskNumber===n&&q.key!=='pending')
function row(q,i=0,right=true){
 return {uid:q.id+i,id:q.id,task:q.taskNumber,tags:q.ruleTags,seconds:30,correct:right,mistakes:right?[]:[{tag:q.ruleTags[0],kind:'missing'}],date:date+i*ms}
}
const history=ALL_TASKS.flatMap(n=>pool(n).slice(0,3).map((q,i)=>row(q,i)))
const log=a=>({date:a.date,detail:{kind:'exam',attempt:a,pending:false,correct:a.correct,unknown:false,assisted:false}})
function round(i,answer=stressSets[i].key){
 const {words,forms,key}=stressSets[i],id=roundId({words,forms})
 const tags=[...new Set(words.flatMap(id=>pool(4).find(q=>q.id===id).ruleTags))]
 const correct=answer.join('')===key.join('')
 return {uid:'round-'+i,id,task:4,date:date+i*ms,seconds:27,tags,correct,
  mistakes:correct?[]:[{kind:'missing',tag:'stress-noun'}],stressRound:{words,forms,answer,unknown:false}}
}
test('29 целых значений шкалы и округление после суммы',()=>{
 assert.deepEqual(Array.from({length:29},(_,i)=>score.secondary2026?.(i)),[0,3,5,8,10,12,15,17,20,22,24,27,29,32,34,36,37,39,40,42,43,45,46,48,49,51,52,54,55])
})
test('Три отдельных слова не дают балла за КИМ. Старая оценка не выдаётся за текущую',async()=>{
 const {estimate}=await import('../engine/estimate.ts')
 const r=estimate(history,[],day+2)
 assert.deepEqual(r.missing.map(m=>m.task),[4])
 assert.equal(r.current,undefined)
 assert.equal(estimate([],[],day).missing.length,26)
 assert.equal(estimate(history,[],day+33).missing.length,26)
})
test('Пятёрки самостоятельны, не дублируются, «Не знаю» даёт ноль и хранится отдельно',async()=>{
 const {estimate,stressRows}=await import('../engine/estimate.ts')
 const {stressSets}=await import('../engine/stressSets.ts')
 assert.ok(stressSets.length>=10)
 const checks=stressSets.slice(0,3).map(({id,words,key},i)=>({date:date+i*ms,detail:{kind:'stressSet',id,words,answer:i?key:[],unknown:!i,seconds:24,correct:!!i}}))
 assert.equal(stressRows([...checks,...checks],day+2).length,3)
 const r=estimate(history,checks,day+2)
 assert.equal(r.current.primary,27)
 assert.equal(r.current.secondary,54)
 assert.equal(r.points.length,1)
 assert.equal(r.current.day,day+2)
 assert.equal(estimate(history,checks,day+1).current,undefined)
 assert.equal(estimate(history,checks,day+36).current,undefined)
 assert.equal(estimate(history,checks,day+36).points.length,1)
})
test('У первого ответа с помощью или уже виденным фрагментом нет замены повтором',async()=>{
 const {samples}=await import('../engine/estimate.ts')
 const [a,b,c]=pool(8).slice(0,3).map((q,i)=>row(q,i))
 const r=samples([row(pool(8)[0],5),c,b,a,a],[{date:date-1,detail:{kind:'exposure',id:b.id}},{...log(a),detail:{...log(a).detail,assisted:true}}],day+5)
 assert.deepEqual(r.map(x=>x.a.id),[c.id])
 assert.equal(r[0].quality,'legacy')
})
test('При смене ключа прошлый ответ не пересчитывается и новый не подменяет его',async()=>{
 const {samples}=await import('../engine/estimate.ts')
 const q=pool(8)[0],a=row(q)
 assert.deepEqual(samples([row(q,2),a],[{...log(a),detail:{...log(a).detail,keyVersion:'obsolete'}}],day+3),[])
})
test('Срок в календаре не доказывает освоения. Реальная пауза и разные карточки подтверждают навык',async()=>{
 const {mastery}=await import('../engine/estimate.ts')
 const tasks=pool(12),tag=tasks[0].ruleTags[0]
 const result=dates=>{
  const h=dates.map((d,i)=>row(tasks[i],Math.abs(d),d>=0))
  return mastery(h,h.map(log),day+20).find(r=>r.tag===tag)
 }
 assert.equal(result([0,1,3,6]).status,'Предварительно освоено')
 assert.equal(result([0,1,8]).status,'Устойчиво освоено')
 assert.ok(result([0,1,8,-9]).examples>=3)
 const h=[row(tasks[0]),row(tasks[0],1),row(tasks[0],8)]
 assert.equal(mastery(h,h.map(log),day+8).find(r=>r.tag===tag).status,'Изучается')
})
test('В пятёрках разные слова, ровно одно ударение и единый ответ без частичного зачёта',async()=>{
 const {stressSets,matchesSet}=await import('../engine/stressSets.ts')
 for(const set of stressSets){
  assert.equal(new Set(set.words).size,5)
  assert.ok(set.forms.every(s=>s.match(/[АЕЁИОУЫЭЮЯ]/g)?.length===1))
  assert.ok(set.key.length>=2&&set.key.length<=4)
  assert.ok(matchesSet(set,set.key.slice().reverse()))
  assert.ok(!matchesSet(set,set.key.slice(1)))
 }
})
test('Недельная сводка не обещает балл за серию верных и не включает будущие дни',async()=>{
 const {weeklyData}=await import('../engine/weekly.ts')
 const r=JSON.parse(weeklyData(history,day))
 assert.equal(Object.keys(r).some(k=>/подряд|прогноз теста/.test(k)),false)
 assert.ok(r['не хватает проверок'].includes(4))
})
test('Экспорт отличает знакомый фрагмент, помощь и независимую отложенную проверку',async()=>{
 const {progressExport}=await import('../engine/analysis.ts')
 const q=pool(5).filter(x=>x.ruleTags[0]===pool(5)[0].ruleTags[0]),a=row(q[0],-12,false),b=row(q[1],-11),c=row(q[2],-2),d=row(q[3],-1)
 const checks=[a,b,c,d].map(log)
 checks[2].detail.choice={kind:'delayed',target:q[2].ruleTags[0]}
 checks[3].detail.assisted=true
 const out=progressExport({history:[d,b,a,c],saved:[]},checks,{}).analysis.evidence
 assert.equal(out.delayed.correct,1)
 assert.equal(out.delayed.total,1)
 assert.equal(out.help,1)
 assert.equal(out.first,4)
 assert.equal(out.days,4)
 checks.push({date:b.date+ms,detail:{kind:'exposure',id:q[4].id}})
 const next=progressExport({history:[d,b,a,c],saved:[]},checks,{}).analysis.evidence
 assert.equal(next.delayed.interrupted,1)
 assert.equal(next.delayed.total,0)
})
test('При старом формате №8 с записью о лишнем символе нулевой балл не превращается в частичный',async()=>{
 const {samples}=await import('../engine/estimate.ts')
 const q=pool(8)[0],a=row(q,0,false)
 const exam=log(a)
 exam.detail.answer={draft:q.paper.keys[0]+'1'}
 assert.equal(samples([a],[exam],day)[0].score,0)
})
test('Действие из профиля различает доступный новый пример, знакомый и ошибку',async()=>{
 const {mastery}=await import('../engine/estimate.ts')
 const tasks=pool(12),tag=tasks[0].ruleTags[0]
 const next=h=>mastery(h,h.map(log),day+120).find(x=>x.tag===tag).action
 assert.equal(next([row(tasks[0])]),'new')
 assert.equal(next(tasks.map(q=>row(q))),'review')
 assert.equal(next(tasks.map(q=>row(q,0,false))),'mistakes')
})
test('Вчерашний показ разбора не позволяет назвать паузу недельной',async()=>{
 const {mastery}=await import('../engine/estimate.ts')
 const h=pool(12).slice(0,3).map((q,i)=>row(q,[0,1,8][i]))
 const review={date:h[2].date-ms,detail:{kind:'review',attemptUid:h[0].uid}}
 assert.equal(mastery(h,[...h.map(log),review],day+8)[0].status,'Предварительно освоено')
})
test('В №8 правильная позиция при другой ошибке запускает отложенную проверку',async()=>{
 const {progressExport}=await import('../engine/analysis.ts')
 const {keyVersion}=await import('../engine/provenance.ts')
 const group=pool(8),tag=group[0].ruleTags[0]
 const qs=group.filter(q=>q.ruleTags.includes(tag)).slice(0,3)
 const h=qs.map((q,i)=>row(q,[0,1,8][i],i===2))
 h[1].mistakes[0].tag=qs[1].ruleTags.find(t=>t!==tag)
 const checks=h.map((a,i)=>{
   const q=qs[i],d=log(a)
   d.detail.keyVersion=keyVersion(q)
   d.detail.answer={draft:[...q.paper.keys[0]].map((n,j)=>q.ruleTags[j]===a.mistakes[0]?.tag?(n==='1'?'2':'1'):n).join('')}
   return d
 })
 checks[2].detail.choice={kind:'delayed',target:tag}
 const e=progressExport({history:h,saved:[]},checks,{}).analysis.evidence
 assert.equal(e.delayed.correct,1)
})
test('Показ фрагмента общего текста до ответа учитывается отдельно от знакомства с вопросом',async()=>{
 const {samples}=await import('../engine/estimate.ts')
 const {samePassage}=await import('../engine/sharedFeed.ts')
 const a=pool(23).find(q=>pool(24).some(p=>samePassage(p,q)))
 const b=pool(24).find(q=>samePassage(a,q))
 const shown={date:date-1,detail:{kind:'exposure',id:a.id}}
 assert.equal(samples([row(b)],[shown],day)[0].familiarText,true)
 assert.equal(samples([row(b)],[{...shown,date:date+1}],day)[0].familiarText,false)
})
test('Два успеха не дают предварительное освоение при устойчивых ошибках',async()=>{
 const {mastery}=await import('../engine/estimate.ts')
 const [q]=pool(5),tag=q.ruleTags[0]
 const h=pool(5).filter(x=>x.ruleTags.includes(tag)).slice(0,9).map((q,i)=>row(q,i,i<2))
 assert.equal(mastery(h,h.map(log),day+10).find(r=>r.tag===tag).status,'Изучается')
})
test('Уже знакомый по мини-проверке вопрос не закрывает ошибку в сводке переноса',async()=>{
 const {progressExport}=await import('../engine/analysis.ts')
 const [q]=pool(5),tag=q.ruleTags[0]
 const [a,b]=pool(5).filter(x=>x.ruleTags.includes(tag)).slice(0,2).map((q,i)=>row(q,i,!!i))
 const checks=[{date:a.date+1,detail:{kind:'exposure',id:b.id}}]
 assert.equal(progressExport({history:[a,b],saved:[]},checks,{}).analysis.transfer.total,0)
})
test('После долгого перерыва два старых успеха и один свежий не восстанавливают устойчивое освоение',async()=>{
 const {mastery}=await import('../engine/estimate.ts')
 const [q]=pool(12),tag=q.ruleTags[0]
 const h=pool(12).filter(x=>x.ruleTags.includes(tag)).slice(0,3).map((q,i)=>row(q,[0,1,105][i]))
 assert.equal(mastery(h,h.map(log),day+106).find(r=>r.tag===tag).status,'Изучается')
})
test('Для времени варианта приоритет имеют полные пятёрки №4 без умножения на пять',async()=>{
 const {variantTime}=await import('../engine/activity.ts')
 assert.equal(variantTime(history,[20,30]).seconds,25*30+25)
 assert.equal(variantTime(history,[]).seconds,25*30+150)
})
test('Разные профили используют только свои ответы, включая повторное переключение после резкой смены темпа',async()=>{
 const {mastery,estimate}=await import('../engine/estimate.ts')
 const {autoDeck,reservedIds}=await import('../engine/sharedFeed.ts')
 const bank=[...pool(5).slice(0,24),...pool(12).slice(0,24)]
 const make=(ok,interval,pace,n=18)=>bank.slice(0,n).map((q,i)=>({
   ...row(q,i,ok(q,i)),date:date-(n-i)*interval,seconds:pace(i),
 }))
 const steady=()=>true,normal=()=>40
 const strong=make(steady,ms,normal)
 const cases=[
   [],strong.slice(-2),make((_,i)=>i>=5,ms,normal),strong,
   make(q=>q.taskNumber!==12,ms,normal,36),
   make(steady,ms,i=>i<9?5:240),make(steady,8*ms,normal),
   make(steady,45000,normal),make(steady,ms,normal,24),
   make(steady,ms,normal).map(a=>({...a,date:a.date-120*ms})),
   make(steady,ms,normal,48),
 ]
 function snapshot(history,old=false){
   const journal=old?[]:history.map(log),p={history,saved:[]}
   const next=autoDeck(bank,p,date)[0]
   return {id:next?.id,reason:next?.choice?.kind,held:[...reservedIds(bank,p,date)],
     skills:mastery(history,journal,day),forecast:estimate(history,journal,day)}
 }
 const expected=cases.map(h=>snapshot(h))
 assert.equal(expected[0].skills.length,0)
 assert.equal(expected[0].forecast.missing.length,26)
 assert.equal(expected[1].forecast.missing.length,26)
 assert.equal(expected[3].forecast.missing.length,25)
 assert.equal(expected[8].forecast.missing.length,25)
 assert.equal(expected[9].forecast.missing.length,26)
 assert.equal(expected[10].reason,'exhausted')
 const legacy=snapshot(strong,true).skills
 assert.ok(legacy.some(s=>!s.insufficient))
 assert.deepEqual(legacy.map(s=>s.examples),expected[3].skills.map(s=>s.examples))
 for(const [i,h] of [...cases.entries()].reverse()){
   assert.deepEqual(snapshot(structuredClone(h)),expected[i])
   assert.equal(expected[i].forecast.current,undefined)
 }
})

test('Старые самостоятельные ответы подтверждают навык, подсказка и неуверенность не заменяются повтором',async()=>{
 const {mastery}=await import('../engine/estimate.ts')
 const h=pool(12).slice(0,5).map((q,i)=>row(q,[0,1,8,9,10][i]))
 h[3].hintUsed=true
 h[4].confidence='unsure'
 const r=mastery([...h,row(pool(12)[3],11)],[],day+11).find(x=>x.tag===h[0].tags[0])
 assert.equal(r.examples,3)
 assert.equal(r.days,3)
 assert.equal(r.status,'Устойчиво освоено')
})

test('Для №4 берутся свежие разные слова, точность переносится на все пять решений',async()=>{
 const {estimate}=await import('../engine/estimate.ts')
 const words=pool(4).slice(0,15).map(q=>row(q))
 const enough=estimate(words,[],day)
 assert.equal(enough.wordEstimate,true)
 assert.deepEqual(enough.point,{day,covered:1,primary:1,secondary:3})
 const mixed=estimate(words.map((a,i)=>i<3?row(pool(4)[i],0,false):a),[],day)
 assert.equal(mixed.point.primary,0)
 assert.equal(mixed.point.covered,1)
 assert.equal(estimate([...history,...words],[],day+2).current.primary,27)
 assert.equal(estimate(words,[],day+30).point.covered,0)
 assert.equal(estimate([...words.slice(1),row(pool(4)[1],1)],[],day+1).point.covered,0)
 assert.equal(estimate([...words.slice(1),{...words[0],hintUsed:true}],[],day).point.covered,0)
})

test('До третьей пятёрки учитываем и слова, затем только первые ответы на полные пятёрки',async()=>{
 const {estimate}=await import('../engine/estimate.ts')
 const {stressSets}=await import('../engine/stressSets.ts')
 const checks=stressSets.slice(0,3).map(({id,words},i)=>({date:date+(i+1)*ms,
   detail:{kind:'stressSet',id,words,answer:[],unknown:true,seconds:24,correct:false}}))
 const h=pool(4).slice(0,15).map(q=>row(q))
 const one=estimate(h,checks,day+1)
 assert.equal(one.point.covered,1)
 assert.equal(one.point.primary,0)
 assert.equal(one.wordEstimate,true)
 const three=estimate(h,checks,day+3)
 assert.equal(three.wordEstimate,false)
 assert.deepEqual(three.point,estimate([],checks,day+3).point)
 assert.deepEqual(three.timeline.slice(0,2),one.timeline)
})

test('Новые пятёрки без журнала учитываются по разу вместе со старыми, повтор не заменяет первый ответ с подсказкой',async()=>{
 const {estimate,stressRows}=await import('../engine/estimate.ts')
 const h=[round(0,[1,4]),round(1),round(2)]
 const retry={...round(0),uid:'retry',date:date+5*ms}
 const mixed=[retry,...h,...h]
 const current=estimate([...history,...mixed],[],day+5).current
 assert.equal(current?.primary,27)
 assert.equal(current.filled,78)
 const {id,words,key}=stressSets[0]
 const old={date:date-ms,detail:{kind:'stressSet',id,words,answer:key,unknown:false,seconds:24,correct:true}}
 assert.deepEqual(stressRows([old],day+5,mixed).map(r=>r.score),[1,1,1])
 assert.deepEqual(stressRows([],day+5,mixed).map(r=>r.score),[0,1,1])
 assert.equal(estimate([{...h[0],hintUsed:true},retry,...h.slice(1)],[],day+5).point.covered,0)
 assert.equal(estimate([{...h[0],correct:true},...h.slice(1)],[],day+5).point.covered,0)
 assert.equal(estimate([{...h[0],id:'bad'},...h.slice(1)],[],day+5).point.covered,0)
})

test('Старая пятёрка из журнала даёт по одному наблюдению на слово, в том числе при повторе в новом формате',async()=>{
 const {mastery,stressRows}=await import('../engine/estimate.ts')
 const {id,words}=stressSets[0]
 const old={date:date-ms,detail:{kind:'stressSet',id,words,answer:[1,4],unknown:false,seconds:24,correct:false}}
 const nouns=mastery([round(0)],[old,old],day).find(r=>r.tag==='stress-noun')
 assert.equal(nouns?.examples,2)
 assert.equal(nouns.errors,1)
 const assisted={...old,detail:{...old.detail,assisted:true}}
 assert.equal(stressRows([assisted],day,[round(0)]).length,0)
})

test('Пять решений раздельно учитываются для навыков, включая знакомое слово из новой комбинации',async()=>{
 const {mastery}=await import('../engine/estimate.ts')
 const a=round(0,[1,4])
 const previous=row(pool(4).find(q=>q.id===a.stressRound.words[0]),-1)
 const again={...round(0),uid:'again',date:date+ms}
 const result=h=>mastery(h,[],day+2).find(r=>r.tag==='stress-noun')
 const nouns=result([previous,a,again])
 assert.equal(nouns?.examples,3)
 assert.equal(nouns.errors,1)
 assert.equal(nouns.days,2)
 assert.equal(result([previous,{...a,hintUsed:true},again]).examples,1)
 assert.equal(result([previous,{...a,confidence:'unsure'},again]).examples,1)
})

test('График показывает одну сумму по доступным номерам без фиктивных нулей и полного прогноза',async()=>{
 const {estimate}=await import('../engine/estimate.ts')
 const h=Array.from({length:13},(_,i)=>row(pool(4)[i],i))
 assert.deepEqual(estimate(h,[],day+12).timeline,[])
 const r=estimate([...h,...pool(5).slice(0,3).map(q=>row(q))],[],day+12)
 assert.equal(r.timeline.length,13)
 assert.deepEqual(r.timeline[0],{day,secondary:3,primary:1,covered:1})
 assert.equal(r.current,undefined)
 const old=estimate(history,[],day+2)
 assert.equal(old.timeline.at(-1).covered,25)
 assert.deepEqual(old.timeline.filter(p=>p.day<=day+1),estimate(history,[],day+1).timeline)
 assert.deepEqual(old.timeline.at(-1),{day:day+2,covered:25,primary:26,secondary:52})
})
