import {exerciseTags,practiceGroup,protectedCards,type Balance,type Quiet} from './balance.ts'
import {dayNumber} from './activity.ts'
import {distinguish,retention} from './adaptive.ts'
import type {Slide} from './feed.ts'
import {positionTopics} from './learning.ts'
import type {Attempt,Exercise,Progress} from './model.ts'
import {paperById,sharedTexts as passages} from './paper.ts'
import {recommend} from './recommendation.ts'
import {pendingRetries} from './repetition.ts'
import {wordHistory} from './stressRound.ts'
import {makeDeck} from './training.ts'
import {skillFacts} from './skillFacts.ts'

const day=86400000
export const passageKey=(q:Exercise)=>passages.get(q.id)
export function samePassage(a:Exercise,b:Exercise){
  const key=passageKey(a)
  return key!==undefined&&key===passageKey(b)
}

type Need={tag:string;date:number;practice?:number;diagnostic?:'digits'|'uncertain'}
const spelling=(n:number)=>n>=9&&n<=15

// Derive a transfer target from the existing attempts, never a second queue
// of exercise IDs. Early successes leave the original practice date intact.
function targets(history:Attempt[],lookup:(id:string)=>Exercise|undefined,exposed:ReadonlySet<string>,exposures:ReadonlyMap<string,number>){
  const needs=new Map<string,Need>()
  const known=new Set<string>()
  const texts=new Set<string>()
  for(const id of exposed){
    const key=passages.get(id)
    if(key)texts.add(key)
  }
  const shown=new Map<string,number>()
  for(const [id,time] of exposures){
    const key=passages.get(id)
    if(key)shown.set(key,Math.min(time,shown.get(key)??Infinity))
  }
  for(const a of history){
    const key=passages.get(a.id)
    const independent=!known.has(a.id)&&!exposed.has(a.id)&&(exposures.get(a.id)??Infinity)>a.date&&
      !(key&&(texts.has(key)||(shown.get(key)??Infinity)<=a.date))&&!a.hintUsed&&a.confidence!=='unsure'
    known.add(a.id)
    if(key)texts.add(key)
    if(a.task===4)continue
    const miss=(tag:string,diagnostic?:Need['diagnostic'])=>needs.set(tag,{tag,date:a.date,diagnostic})
    function success(tag:string){
      const need=needs.get(tag)
      if(!need||!independent)return
      if(need.diagnostic||need.practice!==undefined&&a.date-need.practice>=7*day)needs.delete(tag)
      else need.practice??=a.date
    }
    for(const [tag,fact] of skillFacts(a,lookup(a.id))){
      if(fact==='success')success(tag)
      else miss(tag,fact==='error'?undefined:fact)
    }
  }
  for(const key of shown.keys())texts.add(key)
  return {needs,texts}
}

function compareId(a:Exercise,b:Exercise){return a.id<b.id?-1:a.id>b.id?1:0}

export function transferPlan(pool:Exercise[],history:Attempt[],now:number,exposed:ReadonlySet<string>=new Set(),exposures:ReadonlyMap<string,number>=new Map(),quiet?:Quiet){
  const allowed=pool.filter(q=>q.key!=='pending')
  const byId=new Map(allowed.map(q=>[q.id,q]))
  const lookup=(id:string)=>byId.get(id)??paperById.get(id)
  const last=new Map(wordHistory(history).map(a=>[a.id,a]))
  const {needs,texts}=targets(history,lookup,exposed,exposures)
  if(quiet){
    // The old scheduler remembers the earliest practice. In v4 only an
    // uninterrupted cycle may put a task on the delayed queue.
    for(const [tag,need] of needs)if(need.practice!==undefined)needs.delete(tag)
    for(const tag of quiet.waiting)if(!needs.has(tag))needs.set(tag,{tag,date:0})
    for(const [tag,practice] of quiet.due)needs.set(tag,{tag,date:practice,practice})
  }
  const fresh=allowed.filter(q=>!last.has(q.id)).sort(compareId)
  const clean=fresh.filter(q=>{
    const key=passageKey(q)
    return !exposed.has(q.id)&&!exposures.has(q.id)&&!(key&&texts.has(key))
  })
  const matches=new Map<string,Exercise[]>()
  for(const q of clean){
    const tags=spelling(q.taskNumber)?[...q.ruleTags,...positionTopics(q)]:q.ruleTags
    for(const tag of new Set(tags)){
      if(!needs.has(tag))continue
      const items=matches.get(tag)??[]
      items.push(q)
      matches.set(tag,items)
    }
  }
  // Protect the final unseen example for a delayed check even when the
  // base scheduler already considers this skill due for an earlier review.
  const reserved=new Set<string>()
  const protectedTexts=new Set<string>()
  if(!quiet)for(const need of needs.values()){
    const items=matches.get(need.tag)
    if(items?.length!==1||need.practice===undefined||now-need.practice>=7*day)continue
    reserved.add(items[0].id)
    const text=passageKey(items[0])
    if(text)protectedTexts.add(text)
  }
  for(const q of clean){
    const text=passageKey(q)
    if(text&&protectedTexts.has(text))reserved.add(q.id)
  }
  if(quiet){
    const held=protectedCards(allowed,quiet.protected)
    const early=new Set([...quiet.protected].filter(tag=>!quiet.due.has(tag)))
    const tooSoon=protectedCards(allowed,early)
    for(const [tag,items] of matches){
      if(!quiet.due.has(tag))continue
      for(const q of items)if(!tooSoon.has(q.id))held.delete(q.id)
    }
    // With a narrow filter allow practice when the only alternative
    // is an empty feed, but never disclose the sole remaining test.
    if(!clean.some(q=>!held.has(q.id))){
      const rest=new Map<string,number>()
      for(const q of clean)for(const tag of new Set(exerciseTags(q)))if(early.has(tag))rest.set(tag,(rest.get(tag)??0)+1)
      for(const q of clean)if(exerciseTags(q).every(t=>!early.has(t)||(rest.get(t)??0)>1)&&
          !exerciseTags(q).some(t=>quiet.due.has(t))&&!passageKey(q))held.delete(q.id)
    }
    if(clean.length)for(const id of held)reserved.add(id)
  }
  const available=clean.filter(q=>!reserved.has(q.id))
  return {allowed,last,lookup,needs,matches,reserved,available}
}

export function transferDeck(pool:Exercise[],progress:Progress,now:number,exposed:ReadonlySet<string>=new Set(),exposures:ReadonlyMap<string,number>=new Map(),policy?:Balance):Slide[]{
  const history=progress.history
  const {allowed,last,lookup,needs,matches,reserved,available}=transferPlan(pool,history,now,exposed,exposures,policy?.quiet)
  const deck=makeDeck(allowed.filter(q=>!reserved.has(q.id)),'auto','',progress,undefined,false,now).sort(compareId).map((q):Slide=>{
    const prior=last.get(q.id)
    return prior?{...q,retryKey:'retry:'+prior.uid}:q
  })
  const recent=history.at(-1)
  const previous=recent&&lookup(recent.id)
  function select(q:Slide,kind:string,reason:string,target?:string):Slide[]{
    const trainingAt=kind==='delayed'&&target?policy?.quiet.due.get(target):undefined
    const choice={algorithm:policy?'balanced-v4':'transfer-v3',kind,reason,target,...(trainingAt!==undefined?{trainingAt}:{})}
    return [{...q,choice},...deck.filter(x=>x.id!==q.id)]
  }
  // Preserve the independent clocks for words and old mistakes. makeDeck
  // has already enforced due dates and the five intervening checks.
  const oldest=(a:Exercise,b:Exercise)=>last.get(a.id)!.date-last.get(b.id)!.date||compareId(a,b)
  const fresh=deck.filter(q=>!last.has(q.id))
  const words=deck.filter(q=>q.stress&&last.get(q.id)?.correct)
  const retries=deck.filter(q=>last.get(q.id)?.correct===false).sort(oldest)
  const wordTurn=!history.slice(-6).some(a=>a.task===4&&now-a.date<day)
  const retryTurn=pendingRetries(history,now).ready
  const linked=previous&&fresh.filter(q=>q.taskNumber!==previous.taskNumber&&samePassage(q,previous))
  if(previous&&linked?.length){
    const step=(q:Exercise)=>(q.taskNumber-previous.taskNumber+4)%4
    return select(linked.sort((a,b)=>step(a)-step(b))[0],'passage','Следующий вопрос к тому же тексту.')
  }
  // Bound repeat traffic even if the learner trains elsewhere. The
  // original spacing constraints still apply after an actual retry.
  const slot=history.length
  const wordSlot=!policy||slot%7===0||slot%7===3||!fresh.length
  const retrySlot=!policy||slot%6===5||!fresh.length
  if(words.length&&(wordTurn&&wordSlot||!fresh.length&&!retries.length)){
    const q=recommend(history,words,now).deck[0]
    return select(q,'word','По расписанию пора повторить это ударение.',q.ruleTags[0])
  }
  if(retries.length&&(retryTurn&&retrySlot||!fresh.length)){
    const q=retries[0]
    return select(q,'retry','Возвращаем знакомое задание с неисправленной ошибкой.',last.get(q.id)?.mistakes[0]?.tag)
  }
  if(!available.length){
    const familiar=fresh[0]
    if(familiar)return exposed.has(familiar.id)||exposures.has(familiar.id)
      ?select(familiar,'exposed','Часть задания уже встречалась. Потренируемся на знакомом материале.')
      :select(familiar,'passage','Новый вопрос по уже знакомому тексту.')
    const checked=new Map<string,boolean>()
    for(const a of history){
      if(a.task!==4&&checked.get(a.id)&&now-a.date<day)return []
      checked.set(a.id,a.correct)
    }
    const solved=allowed.filter(q=>!reserved.has(q.id)&&!q.stress&&last.get(q.id)?.correct&&now-last.get(q.id)!.date>=day).sort(oldest)
    if(!solved.length)return []
    const q=solved.find(q=>q.ruleTags.some(t=>needs.has(t)))??solved[0]
    return select({...q,retryKey:'retry:'+last.get(q.id)!.uid},'exhausted',
      'Сейчас нет новых примеров для тренировки. Повторим знакомое задание.')
  }
  // Avoid inferred failures of every word in an unfinished row in the
  // original ranker. Explicit position evidence remains in notes.
  const evidence=history.map(a=>spelling(a.task)&&!a.notes?.some(Boolean)&&a.facets?{...a,facets:undefined}:a)
  const rank=(items:Exercise[])=>recommend(evidence,items,now,[],false,[],{},previous,true)
  const counts=new Map<number,number>()
  for(const a of history)counts.set(a.task,(counts.get(a.task)??0)+1)
  const count=(q:Exercise)=>counts.get(q.taskNumber)??0
  // V3 counted distinct cards. V4 advances even after a repeat and
  // gives retries a fixed six-step cadence (five intervening answers).
  const turn=policy?slot:last.size
  const due=[...needs.values()].filter(n=>n.practice!==undefined&&(policy||now-n.practice>=7*day)&&matches.get(n.tag)?.some(q=>!reserved.has(q.id)))
    .sort((a,b)=>a.practice!-b.practice!)
  const dueCards=new Set(due.flatMap(n=>matches.get(n.tag)??[]))
  const dueTexts=new Set([...dueCards].map(passageKey).filter(Boolean))
  const ordinary=(q:Exercise)=>!dueCards.has(q)&&!dueTexts.has(passageKey(q))
  const immediate=[...needs.values()].filter(n=>n.practice===undefined)
    .sort((a,b)=>Number(!!a.diagnostic)-Number(!!b.diagnostic)||b.date-a.date)
  const target=(list:Need[])=>{
    for(const n of list){
      const items=matches.get(n.tag)?.filter(q=>!reserved.has(q.id)&&(n.practice!==undefined||ordinary(q)))
      if(!items?.length)continue
      const q=rank(items).deck[0]
      if(n.diagnostic)return select(q,'diagnostic',n.diagnostic==='digits'
        ?'В прошлый раз черновик был верным. Проверим перенос цифр.'
        :'Попробуем другой пример, чтобы уточнить, что вызвало трудность.',n.tag)
      if(n.practice!==undefined)return select(q,'delayed','Прошла неделя после отработки. Проверим правило на новом примере.',n.tag)
      return select(q,'transfer','После ошибки попробуем это же правило на другом примере.',n.tag)
    }
  }
  const run=history.slice(-3)
  const change=run.length===3&&run.every(a=>a.task===recent!.task&&a.correct===recent!.correct)&&
    (recent!.correct||new Set(run.map(a=>a.id)).size===3)
  const least=Math.min(...available.map(count))
  const rare=available.filter(q=>count(q)===least&&ordinary(q))
  const coverage=rare.length>0&&turn>1&&(turn%4===0||change)&&available.some(q=>count(q)>least)
  const scheduledCoverage=coverage&&turn%4===0
  const maintenance=turn%7===6
  if(policy){
    // A new error has a brief chance to trigger specific retrieval.
    // After that, alternate by personal risk rather than pinning one rule.
    const latest=new Set(history.slice(-5).map(a=>a.date))
    const recentNeeds=immediate.filter(n=>latest.has(n.date)&&now-n.date<=day)
    if(!maintenance&&!scheduledCoverage&&(!due.length||turn%2===1)&&!distinguish(history).size){
      const direct=target(recentNeeds)
      if(direct)return direct
    }
    if(!scheduledCoverage&&!maintenance&&(!due.length||turn%2===1)&&!distinguish(history).size){
      const group=practiceGroup(available.filter(ordinary),history,policy.risks)
      if(group.length){
        const q=rank(group).deck[0]
        const need=immediate.find(n=>!n.diagnostic&&matches.get(n.tag)?.includes(q))
        if(need)return select(q,'transfer','Попробуем это правило на другом примере.',need.tag)
        return select(q,'practice','Потренируем этот номер на новом примере с учётом прошлых ответов.')
      }
    }
  }
  if(!scheduledCoverage&&!maintenance&&turn%4===1&&due.length>1){
    const practice=target(immediate)
    if(practice)return practice
  }
  const delayed=target(due)
  if(delayed&&(due.length===1||!scheduledCoverage&&!maintenance))return delayed
  if(coverage){
    const {deck,reason}=rank(rare)
    return select(deck[0],'coverage','Этот номер встречался реже других.',reason?.tag)
  }
  if(maintenance){
    const memory=retention(evidence)
    const today=dayNumber(new Date(now))
    const reviews=available.filter(q=>q.taskNumber!==4&&ordinary(q)&&
      q.ruleTags.some(tag=>(memory.get(tag)?.interval?.due??Infinity)<=today))
    if(reviews.length){
      const q=rank(reviews).deck[0]
      const tag=q.ruleTags.find(t=>(memory.get(t)?.interval?.due??Infinity)<=today)
      return select(q,'review','Пришло время повторить правило на новом примере.',tag)
    }
  }
  if(delayed)return delayed
  const pair=distinguish(history)
  const partners=available.filter(q=>q.ruleTags.some(t=>pair.has(t)&&!recent?.tags.includes(t)))
  if(partners.length){
    const q=rank(partners).deck[0]
    return select(q,'contrast','Сравним с похожим правилом на новом примере.',q.ruleTags.find(t=>pair.has(t)))
  }
  const targeted=target(immediate)
  if(targeted)return targeted
  const {deck:ranked,reason}=rank(available)
  const q=ranked[0]
  return select(q,'new',!count(q)?'Знакомимся с новым номером.':'Новый пример для разнообразия практики.',reason?.tag)
}
