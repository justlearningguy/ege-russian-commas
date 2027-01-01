import test from 'node:test'
import assert from 'node:assert/strict'
import {autoDeck,reservedIds} from '../engine/sharedFeed.ts'
import {builtIn} from '../engine/storage.ts'
const day=86400000,now=Date.UTC(2027,0,1,10)
const card=(id,tag='intro',taskNumber=18)=>({id,ruleTags:[tag],taskNumber,key:'official',answers:[1],sentence:id})
const row=(q,date,correct=true,seconds=60)=>({id:q.id,uid:q.id+'-'+date,task:q.taskNumber,tags:q.ruleTags,
  date,correct,seconds,mistakes:correct?[]:[{kind:'missing',tag:q.ruleTags[0]}]})
const pick=(pool,history,at=now,opts={})=>autoDeck(pool,{history,saved:[]},at,opts)[0]
const [a,b,c,d]=['a','b','c','d'].map(id=>card(id)), other=card('e','sub',19)
const pool=[a,b,c,d,other]
const practice=[row(a,now-2*day,false),row(b,now-day)]
test('По умолчанию v4. Для сравнения доступны обе прошлые ленты',()=>{
 assert.equal(pick(pool,[]).choice.algorithm,'balanced-v4')
 assert.equal(pick(pool,[],now,{v3:true}).choice.algorithm,'transfer-v3')
 assert.equal(pick(pool,[],now,{legacy:true}).choice.algorithm,'baseline-79f35be')
})
test('Пауза защищает все новые примеры правила, возврат ошибки и мини-вставки',()=>{
 assert.equal(pick(pool,practice).id,other.id)
 const held=reservedIds(pool,{history:practice,saved:[]},now)
 for(const q of [a,b,c,d])assert.ok(held.has(q.id))
 assert.ok(!held.has(other.id))
 const check=pick(pool,practice,now+6*day)
 assert.equal(check.choice.kind,'delayed')
 assert.ok([c,d].some(q=>q.id===check.id))
})
test('При повторном показе, досрочном решении или истёкшем окне нет ложного недельного контроля',()=>{
 const at=now+7*day
 const opts={checks:[{date:now+day,detail:{kind:'exposure',id:a.id}}]}
 assert.notEqual(pick(pool,practice,at,opts).choice.kind,'delayed')
 assert.notEqual(pick(pool,[...practice,row(c,now+day)],at).choice.kind,'delayed')
 assert.notEqual(pick(pool,practice,now+14*day).choice.kind,'delayed')
 assert.equal(pick(pool,[...practice,row(c,now+day)],now+8*day).choice.kind,'delayed')
})
test('В узком фильтре с запасом упражнений пауза не останавливает обучение',()=>{
 const q=pick([b,c,d],practice)
 assert.ok(q&&q.choice.kind!=='delayed')
})
test('Смена банка и порядка карточек не меняет выбор при равных условиях, серия слабых тем разнообразна',()=>{
 const tasks=[5,6,7],items=tasks.map(n=>builtIn.filter(q=>q.taskNumber===n&&q.key!=='pending').slice(0,35))
 const h=items.flatMap((qs,j)=>qs.slice(0,12).map((q,i)=>row(q,now-(50-i*3-j)*60000,i%2===0)))
   .sort((a,b)=>a.date-b.date)
 const candidates=items.flatMap(qs=>qs.slice(12))
 const choices=[]
 for(let i=0;i<16;i++){
   const q=pick(candidates,h)
   assert.equal(pick(candidates.slice().reverse(),structuredClone(h)).id,q.id)
   choices.push(q)
   h.push(row(card('unrelated'+i,'other',16),now-20000+i))
 }
 assert.ok(new Set(choices.map(q=>q.taskNumber)).size>=2)
 assert.ok(new Set(choices.map(q=>q.id)).size>=5)
})
test('Очередь старых ошибок не теряет второй ход из-за паузы в пять других ответов',()=>{
 const pending=Array.from({length:35},(_,i)=>card('err'+i,'tag'+i,16))
 const bank=[...pending,...Array.from({length:70},(_,i)=>card('fresh'+i,'fresh'+i,19))]
 const h=pending.map((q,i)=>row(q,now-2*day+i,false))
 const retries=[]
 for(let i=0;i<60;i++){
   const q=pick(bank,h,now+i*60000)
   if(q.choice.kind==='retry')retries.push(i)
   h.push(row(q,now+i*60000))
 }
 assert.ok(retries.length>=9)
 assert.ok(retries.every((x,i)=>!i||x-retries[i-1]>=6))
})
test('Нельзя заблокировать знакомые примеры правила, для которого не осталось контрольной карточки',()=>{
 const q=pick([a,b],practice)
 assert.equal(q?.choice.kind,'retry')
})
test('Один и тот же профиль с разным временем решения меняет приоритет внутри слабых номеров',async()=>{
 const {practiceGroup}=await import('../engine/balance.ts')
 const examples=[a,other]
 const score=(left,right)=>{
   const risks=new Map([[18,{risk:.4,prior:.2,count:15,effective:10,seconds:left}],
                        [19,{risk:.4,prior:.2,count:15,effective:10,seconds:right}]])
   let count=0
   for(let i=0;i<100;i++){
     const h=[row(card('other'+i,'new',16),now)]
     if(practiceGroup(examples,h,risks)[0].taskNumber===18)count++
   }
   return count
 }
 const fast=score(20,180),slow=score(180,20)
 assert.ok(fast>slow&&slow>0&&fast<100)
})
