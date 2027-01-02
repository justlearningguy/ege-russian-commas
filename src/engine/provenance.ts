import type {Exercise,Mode} from './model.ts'
import type {Slide} from './feed.ts'

export const release={
  build:typeof __BUILD_ID__==='string'?__BUILD_ID__:'node',
  bank:typeof __BANK_ID__==='string'?__BANK_ID__:'node',
  schema:3
}
export type JournalRow={date:number;detail:unknown;uid?:string}

// A local fingerprint prevents silent regrading after an answer key changes.
export function keyVersion(q:Exercise){
  const key=JSON.stringify([q.key,q.answers,q.alternative,q.paper?.keys,q.lexical?.keys,q.paronym?.keys,q.grammar?.keys])
  let h=2166136261
  for(let i=0;i<key.length;i++)h=Math.imul(h^key.charCodeAt(i),16777619)
  return (h>>>0).toString(16)
}
export function formatFor(q:Exercise){
  return q.round?'kim4':q.stress?'word':q.paper?.left?'matching':q.key==='text'||(q.taskNumber>=16&&q.taskNumber<=20&&!q.choices)?'free':'standard'
}
export function stamp(q:Slide,mode:Mode,tag=''):Slide{
  const choice=q.choice??{algorithm:mode==='auto'?'unknown':'manual',kind:String(mode),reason:'',target:tag||undefined}
  return {...q,choice:{...release,keyVersion:keyVersion(q),...choice}}
}

export function exposureIndex(rows:readonly JournalRow[]){
  const first=new Map<string,number>()
  for(const {date,detail} of rows){
    const d=detail as {kind:string;id?:string;card?:{id?:string};words?:string[]}
    const id=d?.kind==='exposure'?d.id:d?.kind==='proof'?d.card?.id:
      d?.kind==='quick'&&typeof d.card?.id==='string'?d.card.id.replace(/-\d+$/,''):undefined
    if(typeof id==='string')first.set(id,Math.min(date,first.get(id)??Infinity))
    if((d?.kind==='stressSet'||d?.kind==='stressShown')&&Array.isArray(d.words))
      for(const word of d.words)if(typeof word==='string')first.set(word,Math.min(date,first.get(word)??Infinity))
  }
  return first
}

export function manualChoice(q:Slide,kind:'repeat'|'followup',target?:string):Slide{
  const reason=kind==='repeat'?'Вы выбрали повтор этого задания.':'Вы выбрали ещё один пример на это правило.'
  return stamp({...q,choice:{algorithm:'manual',kind,reason,target}},q.taskNumber)
}
