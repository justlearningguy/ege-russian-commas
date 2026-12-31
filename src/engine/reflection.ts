import {needsNotes,wordResults} from './wordMemory.ts'
import {comparePaper} from './paper.ts'
import type {Attempt,Exercise} from './model.ts'
import {contextFor} from './gemini.ts'

export const reasons={
  rush:'Поторопился', distracted:'Отвлёкся', reading:'Не так прочитал', word:'Не понял слово',
  rule:'Не знал правило', apply:'Неверно применил правило', exception:'Забыл исключение', confused:'Перепутал правила',
  transfer:'Ошибка переноса', accidental:'Случайно нажал', guess:'Угадывал', other:'Другая причина',
}
export type Cause=keyof typeof reasons
export type Labels=Record<string,Cause|Cause[]>

export function causesOf(value:unknown):Cause[]{
  const values=Array.isArray(value)?value:[value]
  return [...new Set(values.filter((v):v is Cause=>typeof v==='string'&&Object.hasOwn(reasons,v)))]
}
// Одиночная метка остаётся строкой, как в прежних выгрузках.
function pack(causes:Cause[]){
  return causes.length===1?causes[0]:causes
}
export function toggleCause(labels:Labels,uid:string,value:Cause):Labels{
  const current=causesOf(labels[uid])
  const next=current.includes(value)?current.filter(c=>c!==value):[...current,value]
  const result={...labels}
  if(next.length)result[uid]=pack(next)
  else delete result[uid]
  return result
}
export function classifications(history:Attempt[],data:unknown,existing:Labels={}):Labels{
  const raw=data&&typeof data==='object'?data as Labels:{}
  return Object.fromEntries(history.flatMap(a=>{
    if(a.correct)return []
    const causes=causesOf(existing[a.uid]??raw[a.uid])
    return causes.length?[[a.uid,pack(causes)]]:[]
  }))
}
export function summaryOfCauses(history:Attempt[],labels:Labels){
  const totals:Partial<Record<Cause,number>>={}
  for(const cause of Object.values(classifications(history,labels)).flat())totals[cause]=(totals[cause]??0)+1
  return totals
}
type WordEvidence={word:string;expected:string;entered:string;correct:boolean}
export function diagnosis(q:Exercise,instruction:string,draft:string,selected:number[],rule:string,causes:Cause|Cause[]|undefined,words:WordEvidence[]){
  const task=JSON.parse(contextFor(q,instruction,draft,selected,rule,false))
  return {label:'Ход решения · №'+q.taskNumber,diagnostic:true,context:JSON.stringify({
    ...task,режим:'ход решения',метка:causesOf(causes).map(c=>reasons[c]).join(', ')||undefined,
    черновик:words.map(w=>({слово:w.word,записано:w.entered,ключ:w.expected,верно:w.correct})),
  })}
}

export function transferMismatch(q:Exercise,notes:string[],draft:string){
  if(!draft||!notes.length||!q.paper||needsNotes(q,notes))return false
  const answers=wordResults(q,notes)
  return answers.length>0&&answers.every(x=>x.correct)&&!comparePaper(q,draft).correct
}
