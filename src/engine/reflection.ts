import {needsNotes,wordResults} from './wordMemory.ts'
import {comparePaper} from './paper.ts'
import type {Attempt,Exercise} from './model.ts'
import {contextFor} from './gemini.ts'

export const reasons={
  rule:'Не знал правило', apply:'Неверно применил правило', reading:'Не так прочитал',
  transfer:'Ошибка переноса', guess:'Угадывал', other:'Другая причина',
}
export type Cause=keyof typeof reasons
export type Labels=Record<string,Cause>
export function classifications(history:Attempt[],data:unknown,existing:Labels={}):Labels{
  const raw=data&&typeof data==='object'?data as Labels:{}
  return Object.fromEntries(history.flatMap(a=>{
    const cause=existing[a.uid]??raw[a.uid]
    return !a.correct&&typeof cause==='string'&&Object.hasOwn(reasons,cause)?[[a.uid,cause]]:[]
  }))
}
export function summaryOfCauses(history:Attempt[],labels:Labels){
  const totals:Partial<Record<Cause,number>>={}
  for(const cause of Object.values(classifications(history,labels)))totals[cause]=(totals[cause]??0)+1
  return totals
}
type WordEvidence={word:string;expected:string;entered:string;correct:boolean}
export function diagnosis(q:Exercise,instruction:string,draft:string,selected:number[],rule:string,cause:Cause|undefined,words:WordEvidence[]){
  const task=JSON.parse(contextFor(q,instruction,draft,selected,rule,false))
  return {label:'Ход решения · №'+q.taskNumber,diagnostic:true,context:JSON.stringify({
    ...task,режим:'ход решения',метка:cause?reasons[cause]:undefined,
    черновик:words.map(w=>({слово:w.word,записано:w.entered,ключ:w.expected,верно:w.correct})),
  })}
}

export function transferMismatch(q:Exercise,notes:string[],draft:string){
  if(!draft||!notes.length||!q.paper||needsNotes(q,notes))return false
  const answers=wordResults(q,notes)
  return answers.length>0&&answers.every(x=>x.correct)&&!comparePaper(q,draft).correct
}
