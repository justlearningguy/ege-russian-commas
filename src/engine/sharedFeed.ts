import type {JournalRow} from './provenance.ts'
import {exposureIndex} from './provenance.ts'
import {taskRisks} from './risk.ts'
import {protection,protectedCards} from './balance.ts'
import {dayNumber} from './activity.ts'
import {ALL_TASKS,type Exercise,type Task,type Progress} from './model.ts'
import {frameKey,type Slide} from './feed.ts'
import type {Session} from '../components/Trainer'
import {makeRound,roundExercise,wordHistory} from './stressRound.ts'
import {makeDeck} from './training.ts'
import {recommend} from './recommendation.ts'
import {transferDeck,transferPlan} from './transferFeed.ts'
export {passageKey,samePassage} from './transferFeed.ts'
export type FeedOptions={legacy?:boolean;v3?:boolean;checks?:readonly JournalRow[];exposed?:ReadonlySet<string>;exposures?:ReadonlyMap<string,number>}

export type Filters={excluded:Task[];mini:string[];wordAuto:boolean}
// The retired skip list is still part of the versioned progress transaction.
// Keep all legacy values inside the single new entry (server limit: 12 strings).
const prefix='auto:v1:'
function envelope(values:string[]){
  if(values.length!==1||!values[0].startsWith(prefix))return
  try{
    const entry=JSON.parse(values[0].slice(prefix.length))
    if(Array.isArray(entry?.legacy)&&entry.legacy.every((x:unknown)=>typeof x==='string'))return entry
  }catch{ /* Preserve unknown formats when the settings change. */ }
}
export function encodeFilters(values:string[],filters:Filters){
  const legacy=envelope(values)?.legacy??values
  return [prefix+JSON.stringify({legacy,filters})]
}
export function readFilters(values:string[],options:string[]):Filters|undefined{
  const data=envelope(values)?.filters
  if(!data||!Array.isArray(data.excluded)||!Array.isArray(data.mini)||typeof data.wordAuto!=='boolean'||
    data.excluded.length>=ALL_TASKS.length||!data.excluded.every((n:Task)=>ALL_TASKS.includes(n))||
    !data.mini.every((x:unknown)=>typeof x==='string'))return
  return {excluded:[...new Set<Task>(data.excluded)],mini:options.filter(x=>data.mini.includes(x)),wordAuto:data.wordAuto}
}

export function rankingTime(history:Progress['history'],now:number){
  const date=history.at(-1)?.date
  // Match a peer receiving the same answer later in the same study session.
  return date&&now>=date&&now-date<900000&&dayNumber(new Date(date))===dayNumber(new Date(now))?date:now
}

// Reconstruct the same ranked pool on a cold start and after each answer.
// Previous local deck order must never be a tiebreaker across devices.
export function baselineAutoDeck(pool:Exercise[],progress:Progress,now=Date.now()):Slide[]{
  const history=progress.history
  now=rankingTime(history,now)
  const last=new Map(wordHistory(history).map(a=>[a.id,a]))
  const candidates=makeDeck(pool,'auto','',progress,undefined,false,now).map(q=>{
    const prior=last.get(q.id)
    return prior?{...q,retryKey:'retry:'+prior.uid}:q
  })
  const previous=pool.find(q=>q.id===history.at(-1)?.id)
  const {deck,reason}=recommend(history,candidates,now,[],false,[],{},previous)
  const q=deck[0]
  if(!q)return []
  const prior=last.get(q.id)
  const kind=prior?(prior.correct?'word':'retry'):reason?.kind??'new'
  const why=kind==='word'?'Пора повторить ударение.':kind==='retry'?'Возвращаем задание с ошибкой.'
    :kind==='repair'?'Ещё один пример по теме с ошибками.':kind==='review'?'Повторяем изученное на новом примере.'
    :'Новый пример в выбранных темах.'
  return [{...q,choice:{algorithm:'baseline-79f35be',kind,target:reason?.tag,reason:why}},...deck.slice(1)]
}

export function autoDeck(pool:Exercise[],progress:Progress,now=Date.now(),options:FeedOptions={}):Slide[]{
  const withRound=(deck:Slide[])=>{
    const anchor=deck[0]
    if(anchor?.stress)deck[0]=roundExercise(anchor,makeRound(anchor,progress.history,now))
    return deck
  }
  if(options.legacy)return withRound(baselineAutoDeck(pool,progress,now))
  const at=rankingTime(progress.history,now)
  if(options.v3)return transferDeck(pool,progress,at,options.exposed,options.exposures)
  const checks=options.checks??[]
  const exposures=options.exposures??exposureIndex(checks)
  const quiet=protection(pool,progress.history,now,checks,exposures)
  const risks=taskRisks(progress.history,now,exposures,checks,new Map(pool.map(q=>[q.id,q])))
  return withRound(transferDeck(pool,progress,at,options.exposed,exposures,{quiet,risks}))
}

export function reservedIds(pool:Exercise[],progress:Progress,now=Date.now(),options:FeedOptions={}){
  return miniProtection(pool,progress,now,options).ids
}

export function miniProtection(pool:Exercise[],progress:Progress,now:number,options:FeedOptions){
  if(options.legacy)return {ids:new Set<string>(),tags:new Set<string>()}
  if(options.v3)return {ids:transferPlan(pool,progress.history,rankingTime(progress.history,now),options.exposed,options.exposures).reserved,tags:new Set<string>()}
  const tags=protection(pool,progress.history,now,options.checks??[],options.exposures).protected
  return {ids:protectedCards(pool,tags),tags}
}

export function alignAuto(s:Session,fresh:Slide[]):Session{
  if(s.mode!=='auto'||s.review||s.trial)return s
  const started=s.result||s.bonus||s.second||s.draft||s.selected.length||s.notes?.some(Boolean)||s.hintUsed
  let end=s.index+Number(!!started)
  // A user may be looking back while the next card contains a draft.
  while(end<s.deck.length&&s.frames[frameKey(s.deck[end])]){
    if(end===s.index&&!s.frames[frameKey(s.deck[end+1])])break
    end++
  }
  const kept=s.deck.slice(0,end)
  const known=new Set(kept.map(frameKey))
  const deck=[...kept,...fresh.filter(q=>!known.has(frameKey(q)))]
  if(frameKey(deck[s.index])===frameKey(s.deck[s.index]))return {...s,deck}
  const old=s.deck[s.index]
  const frames=old&&s.frames[frameKey(old)]?{...s.frames}:s.frames
  if(frames!==s.frames)delete frames[frameKey(old)]
  return {...s,deck,frames,
    quizzes:Object.fromEntries(Object.entries(s.quizzes??{}).filter(([i])=>Number(i)<s.index)),serial:s.serial+1}
}
