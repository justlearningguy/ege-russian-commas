import {test} from 'node:test'
import assert from 'node:assert/strict'
import {stressPool} from '../engine/stress.ts'
import {stressSets} from '../engine/stressSets.ts'
import {pack,unpack} from '../sync/codec.ts'
import {activity,dayNumber,variantTime} from '../engine/activity.ts'
import {dueWords,pendingRetries} from '../engine/repetition.ts'
import {coverage,makeDeck,solution,compare} from '../engine/training.ts'
import {checkpoint,restore} from '../engine/resume.ts'
import {mergeProgress} from '../engine/storage.ts'
const t=Date.now()-86400000*2
const {words,forms,key}=stressSets[0],round={words,forms},anchor=stressPool.find(q=>q.id===words[0])
const attempt={id:'round',task:4,tags:anchor.ruleTags,uid:'trial',correct:true,seconds:20,date:t,mistakes:[],stressRound:{...round,answer:key,unknown:false}}
test('Пятёрка сохраняется одним ответом в облаке и активности, а повторяется по словам',async()=>{
 const [item]=await unpack(await pack([attempt]))
 assert.deepEqual(item.stressRound,attempt.stressRound)
 const day=dayNumber(new Date(t))
 assert.equal(activity([item],day,stressPool).attempts(day),1)
 assert.deepEqual(new Set(dueWords([item],t+86400000).keys()),new Set(words))
 assert.equal(coverage(stressPool,[item]).find(q=>q.task===4).solved,5)
})
test('Данные пятёрки проверяются при импорте и не искажают число заданий',async()=>{
 const {roundId}=await import('../engine/stressRound.ts')
 const a={...attempt,id:roundId(round)}
 const merge=x=>mergeProgress({history:[],saved:[]},{history:[x],saved:[]})
 assert.equal(merge(a).history.length,1)
 assert.throws(()=>merge({...a,stressRound:{...a.stressRound,answer:[6]}}))
 const h=Array.from({length:26},(_,i)=>({...a,task:i+1,id:'q'+i,stressRound:i===3?a.stressRound:undefined}))
 assert.equal(variantTime(h).seconds,520)
})
test('Одна ошибка не отправляет всю пятёрку в работу над ошибками',async()=>{
 const {roundId,roundExercise}=await import('../engine/stressRound.ts')
 const q=roundExercise(anchor,round)
 const answer=key.filter(i=>i!==1)
 const a={...attempt,id:roundId(round),stressRound:{...attempt.stressRound,answer},...compare(q,answer)}
 assert.equal(a.correct,false)
 assert.equal(solution(q),key.join(''))
 assert.deepEqual(makeDeck(stressPool,'mistakes','',{history:[a],saved:[]}).map(x=>x.id),[anchor.id])
 const h=[a,...Array.from({length:5},(_,i)=>({...a,task:5,id:'x'+i,uid:'x'+i,stressRound:undefined,date:t+i,correct:true,mistakes:[]}))]
 assert.equal(pendingRetries(h.slice(0,5),t+20).pending.size,0)
 assert.deepEqual([...pendingRetries(h,t+20).pending.keys()],[anchor.id])
 const s={mode:4,tag:'',index:0,deck:[q],selected:answer,frames:{},result:a,serial:1}
 const back=restore(checkpoint(s),4,stressPool,[a],()=>s)
 assert.deepEqual(back.deck[0].round,round)
 assert.deepEqual(back.result,a)
})

test('Авто даёт полноценную пятёрку даже для одного слова по сроку или ошибки',async()=>{
 const {autoDeck}=await import('../engine/sharedFeed.ts')
 for(const correct of [true,false]){
   const first={...attempt,id:anchor.id,stressRound:undefined,correct,mistakes:correct?[]:[{kind:'missing',tag:anchor.ruleTags[0]}]}
   const [q]=autoDeck([anchor],{history:[first],saved:[]},t+86400000)
   assert.equal(q.round?.words.length,5)
   assert.ok(q.round.words.includes(anchor.id))
   assert.equal(q.choice.kind,correct?'word':'retry')
 }
})

test('Риск и таймер №4 используют фактическое время и результат пятёрок отдельно от слов',async()=>{
 const {taskRisks}=await import('../engine/risk.ts')
 const {roundId,roundExercise}=await import('../engine/stressRound.ts')
 const {pacing}=await import('../engine/pacing.ts')
 const q=roundExercise(anchor,round)
 const old={...attempt,stressRound:undefined,id:anchor.id,seconds:1}
 const h=stressSets.slice(1,13).map(({words,forms},i)=>({...attempt,uid:'set'+i,id:roundId({words,forms}),
   correct:false,stressRound:{words,forms,answer:[],unknown:true},mistakes:[{tag:anchor.ruleTags[0],kind:'missing'}]}))
 const risk=taskRisks([old,...h],t).get(4)
 assert.equal(risk.count,12)
 assert.equal(risk.seconds,20)
 assert.ok(pacing([old,...h],q,{now:t}).minimum>3)
 assert.equal(pacing([...h,{...attempt,id:roundId(round)}],q,{now:t}).minimum,0)
})
