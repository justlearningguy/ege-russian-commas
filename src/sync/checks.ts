import {release} from '../engine/provenance.ts'
import type {Slide} from '../engine/feed.ts'
import {useLayoutEffect,useRef} from 'react'
import type {Attempt,Mode} from '../engine/model.ts'
import type {Revision} from '../engine/revision.ts'
import type {Micro} from '../engine/micro.ts'
import type {Proof} from '../engine/practice.ts'
import type {Quiz} from '../engine/pronouns.ts'
import type {WordCard} from '../engine/vocabulary.ts'
import {appendCheck} from './archive.ts'

type ExamCheck={
  choice?:Slide['choice']
  format?:string
  short?:boolean
  assisted?:boolean
  timerEnabled?:boolean
  timerShown?:boolean
  minimum?:number
  worksheetUsed?:boolean
  recheckShown?:boolean
  keyVersion?:string
  attempt:Attempt
  mode:Mode
  unknown:boolean
  pending:boolean
  answer:{selected:number[];draft?:string;notes?:string[]}
} & ({kind:'exam';revision?:Revision} | {kind:'correction';day:number;elapsed:number;usedHint:boolean})

type ExtraCheck={seconds:number;correct:boolean} & (
  {kind:'proof';card:Proof} |
  {kind:'quick';card:Micro} |
  {kind:'quiz';card:Quiz;topic:string} |
  {kind:'vocabulary';card:WordCard} |
  {kind:'recall';attemptUid:string;question:string;options:string[];answer:number;expected:number}
)

// Keep submitted answers local. Only the original Attempt goes to exam statistics.
export function recordCheck(profile:string,detail:ExamCheck|ExtraCheck){
  if('attempt' in detail){
    // Corrections share the original UID and the card's cumulative timer.
    const seconds=detail.kind==='exam'?detail.attempt.seconds:Math.max(0,detail.elapsed-detail.attempt.seconds)
    const answer=detail.unknown?{selected:[],notes:detail.answer.notes}:detail.answer
    appendCheck(profile,{...release,...detail,answer,seconds,correct:detail.attempt.correct})
    return
  }
  const answer=detail.kind==='quick'?(detail.card.revealed?detail.card.pick:detail.card.draft):
    detail.kind==='proof'?detail.card.selected:detail.kind==='quiz'?detail.card.picks:
      detail.kind==='vocabulary'?detail.card.answer:detail.answer
  appendCheck(profile,{...release,...detail,answer})
}

// Opening the solution instead of answering again is not a graded attempt.
export function recordReview(profile:string,attemptUid:string){
  appendCheck(profile,{kind:'review',attemptUid})
}

// Mini cards have no exam clock. Count only the active slide and visible tab.
export function useCheckSeconds(active:boolean,round?:string){
  const elapsed=useRef(0)
  const start=useRef<number|undefined>(undefined)
  useLayoutEffect(()=>{elapsed.current=0},[round])
  useLayoutEffect(()=>{
    if(!active)return
    const pause=()=>{
      if(start.current!==undefined)elapsed.current+=performance.now()-start.current
      start.current=undefined
    }
    const refresh=()=>{
      pause()
      if(!document.hidden)start.current=performance.now()
    }
    refresh()
    document.addEventListener('visibilitychange',refresh)
    return ()=>{
      document.removeEventListener('visibilitychange',refresh)
      pause()
    }
  },[active,round])
  return ()=>Math.floor((elapsed.current+(start.current===undefined?0:performance.now()-start.current))/1000)
}
