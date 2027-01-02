import type {Attempt,Exercise,StressRound} from './model.ts'
import {stressPool,vowelPositions} from './stress.ts'
import {dueWords,pendingRetries} from './wordIntervals.ts'

const bank=new Map(stressPool.map(q=>[q.id,q]))
const marked=(id:string)=>bank.get(id)!.stress!.marked

export function roundKey(r:StressRound):number[]{
  return r.words.flatMap((id,i)=>marked(id)===r.forms[i]?[i+1]:[])
}

// Keep the same identity after a shuffle or a change of distractors.
// The dictionary accent distinguishes the two meanings of «отзыв».
export function roundId(r:StressRound):string{
  return 'kim4-'+r.words.map(marked).sort().join('.')
}

// Both «начАла» (noun) and «сиротЫ» (genitive singular) are real forms.
// Use the unambiguous distractors from the original practice sets instead.
const preferred=new Map([['началА','нАчала'],['сирОты','сИроты']])
const alternatives=new Map(stressPool.map(q=>{
  const s=q.sentence!,vowels=vowelPositions(s),right=vowels.indexOf(q.answers[0])
  const known=preferred.get(q.stress!.marked)
  const options=q.stress!.context||s.includes('ё')?[]:known?[known]:
    vowels.filter((pos,i)=>Math.abs(i-right)===1&&!(s.endsWith('ся')&&pos===s.length-1))
      .map(pos=>s.slice(0,pos)+s[pos].toUpperCase()+s.slice(pos+1))
  return [q.id,options]
}))
const canDistract=(q:Exercise)=>!!alternatives.get(q.id)?.length

export function validRound(value:unknown):value is StressRound{
  if(!value||typeof value!=='object')return false
  const {words,forms}=value as StressRound
  if(!Array.isArray(words)||words.length!==5||!Array.isArray(forms)||forms.length!==5)return false
  const seen=new Set<string>()
  for(const [i,id] of words.entries()){
    const q=bank.get(id),form=forms[i]
    if(!q||typeof form!=='string'||form.toLowerCase()!==q.sentence||seen.has(q.sentence))return false
    if(form!==q.stress!.marked&&(!canDistract(q)||!/^[а-я]*[АЕИОУЫЭЮЯ][а-я]*$/.test(form)||
      preferred.has(q.stress!.marked)&&form!==preferred.get(q.stress!.marked)))return false
    seen.add(q.sentence)
  }
  const count=roundKey({words,forms}).length
  return count>=2&&count<=4&&roundId({words,forms}).length<=80
}

export function validStressAnswer(a:Attempt){
  const r=a.stressRound
  if(!r||a.task!==4||!validRound(r)||typeof r.unknown!=='boolean'||
    !Array.isArray(r.answer)||r.answer.length>5||r.answer.some(x=>!Number.isInteger(x)||x<1||x>5)||
    new Set(r.answer).size!==r.answer.length||r.unknown!==(r.answer.length===0))return false
  return a.correct===(!r.unknown&&r.answer.slice().sort().join('')===roundKey(r).join(''))
}

export function roundExercise(anchor:Exercise,round:StressRound):Exercise{
  const items=round.words.map(id=>bank.get(id)!)
  const ruleTags=[...new Set(items.flatMap(q=>q.ruleTags))]
  const focus=Object.fromEntries(items.map((q,i)=>[i+1,q.ruleTags[0]]))
  return {...anchor,round,answers:roundKey(round),ruleTags,focus}
}

// For interval scheduling only. The original attempt stays whole for exam scores.
export function wordHistory(history:Attempt[]):Attempt[]{
  if(!history.some(a=>a.stressRound))return history
  return history.flatMap(a=>{
    if(!a.stressRound)return [a]
    if(!validStressAnswer(a))return []
    const {stressRound:r,...base}=a
    const key=roundKey(r)
    return r.words.map((id,i):Attempt=>{
      const tags=bank.get(id)!.ruleTags
      const selected=r.answer.includes(i+1)
      const correct=!r.unknown&&selected===key.includes(i+1)
      return {...base,id,uid:a.uid+'#'+i,tags,correct,seconds:a.seconds/5,
        mistakes:correct?[]:[{tag:tags[0],kind:selected?'extra':'missing'}]}
    })
  })
}

function hash(s:string){
  let h=2166136261
  for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619)
  return h>>>0
}

function distract(q:Exercise,seed:string){
  const options=alternatives.get(q.id)
  if(!options?.length)return q.stress!.marked
  return options[hash(seed+q.id)%options.length]
}

export function makeRound(anchor:Exercise,history:Attempt[],now:number):StressRound{
  const rows=wordHistory(history)
  const due=dueWords(rows,now),{pending}=pendingRetries(rows,now)
  const last=new Map<string,Attempt>()
  const misses=new Map<string,{count:number;date:number}>()
  for(const a of rows)if(a.task===4){
    last.set(a.id,a)
    if(!a.correct)misses.set(a.id,{count:(misses.get(a.id)?.count??0)+1,date:a.date})
  }
  const weaker=(a:Exercise,b:Exercise)=>{
    const x=misses.get(a.id),y=misses.get(b.id)
    return (y?.count??0)-(x?.count??0)||(y?.date??0)-(x?.date??0)
  }
  const weak=new Set([...last.values()].filter(a=>!a.correct).flatMap(a=>a.tags))
  const seed=anchor.id+'|'+history.length+'|'+history.at(-1)?.uid+'|'
  const order=(label:string)=>(a:Exercise,b:Exercise)=>hash(seed+label+a.id)-hash(seed+label+b.id)
  const pool=stressPool.slice().sort(order('pool'))
  const items=[bank.get(anchor.id)!]
  const take=(options:Exercise[],limit:number)=>{
    for(const q of options){
      if(items.length>=limit)break
      if(items.some(p=>p.sentence===q.sentence))continue
      if(items.length===4&&!items.some(canDistract)&&!canDistract(q))continue
      items.push(q)
    }
  }
  const errors=pool.filter(q=>pending.has(q.id)).sort((a,b)=>last.get(a.id)!.date-last.get(b.id)!.date||weaker(a,b))
  const reviews=pool.filter(q=>due.has(q.id)).sort((a,b)=>due.get(b.id)!-due.get(a.id)!||weaker(a,b))
  const fresh=pool.filter(q=>!last.has(q.id))
  take(errors,2)
  take(reviews,3)
  take([...errors,...reviews],4)
  take(fresh.filter(q=>q.ruleTags.some(t=>weak.has(t))),4)
  take(fresh,5)
  take([...errors,...reviews],5)
  take(pool.sort((a,b)=>(last.get(a.id)?.date??0)-(last.get(b.id)?.date??0)),5)

  items.sort(order('position'))
  const available=items.filter(canDistract).sort(order('wrong'))
  const wrong=new Set(available.slice(0,1+hash(seed+'count')%3))
  return {words:items.map(q=>q.id),forms:items.map(q=>wrong.has(q)?distract(q,seed):q.stress!.marked)}
}
