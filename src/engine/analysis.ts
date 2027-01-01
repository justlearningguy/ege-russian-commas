import {samples} from './estimate.ts'
import {evidence} from './evidence.ts'
import {builtIn,canonicalId} from './storage.ts'
import {validNotes,type Attempt,type Progress} from './model.ts'
import {classifications,causesOf,reasons,type Cause,type Labels} from './reflection.ts'
import {topic} from '../rules/index.ts'
import {paperById,passageLength} from './paper.ts'
import {needsNotes,wordResults} from './wordMemory.ts'
import {recurrence} from './recurrence.ts'
import {tempo} from './tempo.ts'
import type {Revision} from './revision.ts'

type Check={uid:string;date:number;detail:unknown}
type Detail={
  kind:string; attempt:Attempt; pending:boolean; unknown:boolean; correct:boolean
  usedHint?:boolean; revision?:Revision
}

function counters(){
  return {
    total:0,errors:0,logged:0,unknown:0,correctWorksheetWrongAnswer:0,
    rules:Object.create(null) as Record<string,{missing:number;extra:number}>,
    labelled:0,causes:{} as Partial<Record<Cause,number>>,
    afterReview:{shown:0,total:0,correct:0},
    corrections:{
      withoutHint:{total:0,correct:0},withHint:{total:0,correct:0},hintUnknown:{total:0,correct:0}
    },
    revisions:{unchanged:0,improved:0,worsened:0,rightToRight:0,wrongToWrong:0}
  }
}

// Local checks have their own IDs. An exam and its correction share the attempt UID.
// Older exports may contain no checks or unrelated, ungraded checks.
function indexChecks(attempts:Map<string,Attempt>,checks:Check[]){
  const shown=new Map<string,number>()
  const exams=new Map<string,Detail>()
  const corrections=new Map<string,Detail>()
  for(const row of checks){
    const d=row.detail as Detail & {attemptUid?:string}
    if(d?.kind==='review'&&d.attemptUid){
      const a=attempts.get(d.attemptUid)
      if(a&&!a.correct&&row.date>=a.date)shown.set(a.uid,row.date)
      continue
    }
    if(!d?.attempt||d.pending!==false||typeof d.correct!=='boolean'||d.attempt.correct!==d.correct)continue
    const {uid,id,task}=d.attempt
    const original=attempts.get(uid)
    if(!original||typeof id!=='string'||canonicalId(original.id)!==canonicalId(id)||original.task!==task)continue
    if(d.kind==='exam'&&original.correct===d.correct&&typeof d.unknown==='boolean'&&!exams.has(uid))
      exams.set(uid,d)
    if(d.kind==='correction'&&!original.correct&&!d.unknown&&!corrections.has(uid))
      corrections.set(uid,d)
    if(!original.correct&&((d.kind==='exam'&&d.unknown)||(d.kind==='correction'&&!d.correct)))
      shown.set(uid,row.date)
  }
  return {exams,corrections,shown}
}

function correctWorksheet(a:Attempt){
  if(a.correct||!validNotes(a.notes)||!a.notes.length||a.task<9||a.task>15)return false
  const q=paperById.get(a.id)
  if(!q||q.taskNumber!==a.task||passageLength(q)||needsNotes(q,a.notes))return false
  const words=wordResults(q,a.notes)
  return words.length>0&&words.every(w=>w.correct)
}

function analyze(history:Attempt[],checks:Check[],labels:Labels){
  const pending=new Set(builtIn.filter(q=>q.key==='pending').map(q=>q.id))
  const attempts=new Map(history.map(a=>[a.uid,{...a,id:canonicalId(a.id)}] as const).filter(([,a])=>!pending.has(a.id)))
  const ordered=[...attempts.values()].sort((a,b)=>a.date-b.date)
  const {exams,corrections,shown}=indexChecks(attempts,checks)
  const unknown=new Set<string>()
  const totals=counters()
  const byTask:Record<number,ReturnType<typeof counters>>={}
  const lastShown=new Map<string,number>()
  for(const a of ordered){
    const exam=exams.get(a.uid)
    if(exam?.unknown)unknown.add(a.uid)
    const fix=corrections.get(a.uid)
    const prior=lastShown.get(a.id)
    lastShown.delete(a.id)
    const displayed=shown.get(a.uid)
    if(displayed!==undefined)lastShown.set(a.id,displayed)
    const marks=a.correct?[]:causesOf(labels[a.uid])
    const mismatch=!exam?.unknown&&correctWorksheet(a)
    const task=byTask[a.task]??=counters()
    for(const row of [totals,task]){
      row.total++
      if(exam)row.logged++
      if(!a.correct)row.errors++
      if(marks.length)row.labelled++
      for(const reason of marks)row.causes[reason]=(row.causes[reason]??0)+1
      if(displayed!==undefined)row.afterReview.shown++
      if(prior!==undefined&&a.date>=prior&&!a.hintUsed&&!exam?.unknown){
        row.afterReview.total++
        if(a.correct)row.afterReview.correct++
      }
      if(exam?.unknown){
        row.unknown++
        continue
      }
      if(mismatch)row.correctWorksheetWrongAnswer++
      if(!a.correct){
        const seen=new Set<string>()
        for(const {tag,kind} of a.mistakes){
          if(kind!=='missing'&&kind!=='extra'||seen.has(tag+'|'+kind))continue
          seen.add(tag+'|'+kind)
          const rule=row.rules[tag]??={missing:0,extra:0}
          rule[kind]++
        }
      }
      if(fix){
        const bucket=fix.usedHint===true||a.hintUsed?'withHint':fix.usedHint===false?'withoutHint':'hintUnknown'
        row.corrections[bucket].total++
        if(fix.correct)row.corrections[bucket].correct++
      }
      const change=exam?.revision
      if(typeof change==='string'&&Object.hasOwn(row.revisions,change))row.revisions[change]++
    }
  }
  const rules=Object.fromEntries(Object.keys(totals.rules).map(tag=>
    [tag,tag==='outside'?'Запятая вне позиций задания':topic(tag)]))
  // Retain the historical summary for custom imports while excluding known
  // bank items with a changed key, previous exposure, shared text or help.
  const known=new Set(builtIn.map(q=>q.id))
  const fresh=new Set(samples(ordered,checks,Infinity).filter(r=>!r.familiarText).map(r=>r.a.uid))
  const blocked=new Set(ordered.filter(a=>known.has(a.id)&&!fresh.has(a.uid)).map(a=>a.uid))
  return {version:1,legend:{rules,causes:reasons},totals,byTask,...recurrence(ordered,unknown,blocked),...tempo(ordered,unknown)}
}

export function progressExport(progress:Progress,checks:Check[],rawLabels:unknown,syncedAt:number|null=null){
  const {history,saved}=progress
  const causes=classifications(history,rawLabels)
  const raw={history,saved,checks,causes}
  try{
    const asOf=Date.now()
    return {...raw,analysis:{...analyze(history,checks,causes),asOf,syncedAt,evidence:evidence(history,checks,asOf)}}
  }catch{
    // The archive is also the recovery path for damaged records.
    return {...raw,analysis:{version:1,unavailable:true}}
  }
}
