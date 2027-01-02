import {roundExercise,roundId,validRound} from './stressRound.ts'
import {correction} from './practice.ts'
import type {Session} from '../components/Trainer'
import {frameKey,type Frame,type Slide} from './feed.ts'
import {validNotes,type Attempt,type Exercise,type Mode} from './model.ts'

type SavedFrame=Omit<Frame,'result'>&{uid?:string}
type Snapshot={
  mode:Mode;tag:string;review:boolean;limit?:number
  rounds?:Record<string,NonNullable<Exercise['round']>>
  choices?:Record<string,Slide['choice']>
  cards:[string,string?][];index:number;frames:Record<string,SavedFrame>
  quizzes?:Session['quizzes'];trial?:Session['trial'];parent?:Snapshot;bonus?:boolean;quiz?:NonNullable<Session['quizzes']>[number]
}
function saveFrame(f:Frame):SavedFrame{
  return {notes:f.notes,second:f.second,selected:f.selected,draft:f.draft,elapsed:f.elapsed,confidence:f.confidence,hintUsed:f.hintUsed,uid:f.result?.uid}
}
// Store identifiers rather than copies of exercises. Auto will rank the remaining
// pool again on startup. Fixed sets (including tests) keep their exact order.
export function checkpoint(s:Session,elapsed=0):Snapshot|undefined{
  const q=s.deck[s.index]
  if(!q)return s.returnTo&&checkpoint(s.returnTo)
  const auto=s.mode==='auto'
  // When looking back the next card can already contain an answer or a draft.
  // Keep the visited portion only, leaving unseen Auto questions to be reranked.
  let end=s.index+1
  while(auto&&end<s.deck.length&&s.frames[frameKey(s.deck[end])])end++
  const deck:Slide[]=s.deck.slice(0,auto?end:undefined)
  const quizzes:Session['quizzes']={}
  for(let i=0;i<deck.length;i++){
    const quiz=s.quizzes?.[i]
    if(quiz)quizzes[i]=quiz
  }
  const frames:Snapshot['frames']={}
  for(const item of deck){
    const k=frameKey(item)
    if(s.frames[k])frames[k]=saveFrame(s.frames[k])
  }
  frames[frameKey(q)]=saveFrame({...s,elapsed})
  return {mode:s.mode,tag:s.tag,review:s.review,limit:s.limit,index:s.index,
    rounds:Object.fromEntries(deck.filter(q=>q.round).map(q=>[frameKey(q),q.round!])),
    choices:Object.fromEntries(deck.filter(q=>q.choice).map(q=>[frameKey(q),q.choice])),
    cards:deck.map(q=>q.retryKey?[q.id,q.retryKey]:[q.id]),frames,trial:s.trial,
    parent:s.returnTo&&checkpoint(s.returnTo),bonus:s.bonus,quizzes}
}

type Build=(mode:Mode,tag:string,limit?:number,review?:boolean)=>Session
export function restore(raw:unknown,mode:Mode,pool:Exercise[],history:Attempt[],build:Build):Session|undefined{
  const items=new Map(pool.map(q=>[q.id,q]))
  const attempts=new Map(history.map(a=>[a.uid,a]))
  function decode(s:Snapshot,nested=false):Session|undefined{
    if(!s||!Array.isArray(s.cards)||!s.cards[s.index]||typeof s.tag!=='string')return
    if(s.trial){
      if(nested||typeof s.trial.id!=='string'||![0,1,2,3,4].includes(s.trial.block))return
    }else if(s.mode!==mode)return
    const fresh=build(s.mode,s.tag,s.limit,s.review)
    const deck:Exercise[]=[]
    const frames:Session['frames']={}
    for(const [id,retryKey] of s.cards){
      const q=items.get(id)
      if(!q)return
      let card=retryKey?{...q,retryKey}:q
      const key=frameKey(card)
      const round=s.rounds?.[key]
      if(round){
        if(!q.stress||!validRound(round)||!round.words.includes(id))return
        card=roundExercise(card,round)
      }
      const resultId=round?roundId(round):id
      const choice=s.choices?.[key]
      deck.push(choice&&typeof choice.reason==='string'&&typeof choice.algorithm==='string'?{...card,choice} as Slide:card)
      const saved=s.frames[key]
      if(!saved)continue
      const result=saved.uid?attempts.get(saved.uid):null
      if(result&&result.id!==resultId||saved.uid&&!result||!Array.isArray(saved.selected)||
        !saved.selected.every(Number.isInteger)||typeof (saved.draft??'')!=='string')return
      const second=saved.second
      const original=second&&attempts.get(second.uid)
      if(second&&(!original||original.id!==resultId||original.correct||!!second.done!==!!result||
        (result&&result.uid!==second.uid)||!Array.isArray(second.selected)||
        !second.selected.every(Number.isInteger)||typeof (second.draft??'')!=='string'))return
      frames[key]={notes:validNotes(saved.notes)?saved.notes:undefined,second,draft:saved.draft,selected:saved.selected,confidence:saved.confidence,
        hintUsed:saved.hintUsed,elapsed:Math.max(0,Number(saved.elapsed)||0),result:second?.done&&original?correction(original,card,saved.selected,saved.draft):result??null}
    }
    const current=frames[frameKey(deck[s.index])]
    if(!current)return
    if(!s.trial&&!nested&&s.mode!=='auto'){
      const allowed=new Set(fresh.deck.map(q=>q.id))
      if((s.mode==='saved'||s.mode==='mistakes')&&!allowed.has(deck[s.index].id)&&
        !current.result&&!current.second&&!current.draft&&!current.notes?.some(Boolean)&&!current.selected.length)return fresh
      // The account may have changed on another device since the snapshot.
      const tail=deck.slice(s.index+1).filter(q=>allowed.has(q.id)||frames[frameKey(q)])
      deck.splice(s.index+1,deck.length,...tail)
      if(s.mode==='saved'||s.mode==='mistakes'){
        const used=new Set(deck.map(q=>q.id))
        deck.push(...fresh.deck.filter(q=>!used.has(q.id)))
      }
    }
    if(s.mode==='auto'){
      const used=new Set(deck.map(q=>q.id))
      deck.push(...fresh.deck.filter(q=>!used.has(q.id)))
    }
    if(s.trial&&deck.slice(0,s.index).some(q=>!frames[frameKey(q)]?.result))return
    // Older snapshots stored only the current mini exercise.
    const quizzes:Session['quizzes']={}
    for(const [slot,quiz] of Object.entries(s.quizzes??(s.quiz?{[s.index]:s.quiz}:{}))){
      if(!deck[+slot]||!quiz||typeof quiz!=='object'||typeof quiz.checked!=='boolean')continue
      if('proof' in quiz){
        const item=items.get(quiz.id)
        if(!item?.sentence||item.origin==='import'||item.taskNumber<16||item.taskNumber>20||
          !Array.isArray(quiz.initial)||!Array.isArray(quiz.selected))continue
      }else if('micro' in quiz){
        if(!Array.isArray(quiz.options)||!quiz.options.includes(quiz.answer))continue
      }else if('word' in quiz){
        if(typeof quiz.word!=='string'||!quiz.word[quiz.pos]||typeof quiz.answer!=='string')continue
      }else if(!Array.isArray(quiz.items)||!Array.isArray(quiz.picks))continue
      quizzes[+slot]=quiz
    }
    return {...fresh,...current,frames,deck,index:s.index,trial:s.trial,returnTo:s.parent&&decode(s.parent,true),
      bonus:!!s.bonus&&!!quizzes[s.index],quizzes}
  }
  try{return decode(raw as Snapshot)}catch{return undefined}
}
