import type {Exercise} from './model.ts'
import {byTag} from '../rules/index.ts'
import {feedbackNotes} from './feedback.ts'
import {paperReview} from './paper.ts'
import {pairMeaning} from './wordNotes.ts'
import {readingNotes} from './explanations.ts'

// Prefer one complete sentence. Never cut off a rule halfway through.
export function concise(text:string){
  const clean=text.replaceAll('§','').trim()
  if(clean.length<=155)return clean
  const parts=clean.split(/(?<=[.!?])\s+(?=[А-ЯЁ«])/u)
  let short=parts[0]
  for(const part of parts.slice(1)){
    if(short.length+part.length>165)break
    short+=' '+part
  }
  return short
}

export function briefExplanation(q:Exercise,selected:number[],draft:string,correct:boolean){
  const rule=byTag.get(q.ruleTags[0])?.summary
  if(q.stress||q.lexical||q.grammar)return concise(q.explanation)
  if(q.paronym)return concise(pairMeaning(q)||q.explanation)
  if(q.paper){
    const rows=paperReview(q,draft)
    const row=rows.find(r=>r.wrong)??rows[0]
    const note=row?.note?.split(' Другой пример для сравнения')[0]
    if(note){
      const label=rows.length>1?row.title.split(' · Выбираем')[0]+' · ':''
      if(q.taskNumber===15)return concise(row.quote+' · '+note)
      return label+concise(note+(row.notes?.length?' '+row.notes[0]:''))
    }
  }else if(!correct){
    const note=feedbackNotes(q,selected)[0]
    if(note)return concise(note.rule)
  }
  return concise(readingNotes[q.id]||rule||q.explanation)
}
