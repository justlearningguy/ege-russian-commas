import type {Attempt} from './model.ts'
import {paperById} from './paper.ts'
import {wordResults} from './wordMemory.ts'
import {entries,wordCard,type Lexicon,type Details} from './vocabulary.ts'

function evidence(a:Attempt){
  const q=a.notes&&paperById.get(a.id)
  return q&&q.taskNumber===a.task?wordResults(q,a.notes!):[]
}
const key=(d:Pick<Details,'word'|'pos'>)=>d.word+':'+d.pos
export function automaticWords(history:Attempt[],attempt:Attempt,book:Lexicon):Details[]{
  if(attempt.task!==9||!attempt.notes)return []
  const existing=new Set(entries(book).map(key))
  const pending=new Map<string,Details>()
  for(const {word,pos,context,dictionary,correct} of evidence(attempt)){
    const id=key({word,pos})
    if(dictionary&&!correct&&!existing.has(id)&&!book[id]&&wordCard(id))
      pending.set(id,{word,pos,context:context.slice(0,180),origin:'auto'})
  }
  // One observation per attempt. A repeated sync cannot count twice.
  const counts=new Map<string,number>()
  const result:Details[]=[]
  for(let i=history.length-1;i>=0&&pending.size;i--){
    const a=history[i]
    if(a.task!==9||a.uid===attempt.uid)continue
    const seen=new Set<string>()
    for(const item of evidence(a)){
      const id=key(item)
      if(!pending.has(id)||!item.dictionary||seen.has(id))continue
      seen.add(id)
      if(!item.correct){
        result.push(pending.get(id)!)
        pending.delete(id)
      }else{
        const wins=(counts.get(id)??0)+1
        counts.set(id,wins)
        if(wins===4)pending.delete(id)
      }
    }
  }
  return result
}

export function maskedContext({word,pos,context}:Details){
  return context.replaceAll(new RegExp(word,'gi'),s=>s.slice(0,pos)+'…'+s.slice(pos+1))
}

export function spellingSummary(history:Attempt[]){
  const rows=new Map<string,{word:string;pos:number;task:number;expected:string;wrong:number;total:number}>()
  for(const a of history)for(const item of evidence(a)){
    const id=a.task+':'+key(item)
    const row=rows.get(id)??{word:item.word,pos:item.pos,task:a.task,expected:item.expected,wrong:0,total:0}
    if(!item.correct)row.wrong++
    row.total++
    rows.set(id,row)
  }
  return [...rows.values()].filter(x=>x.wrong).sort((a,b)=>b.wrong-a.wrong||a.total-b.total)
}
