import type {Exercise} from './model.ts'
import {incomplete} from './paper.ts'
import {compare} from './training.ts'

export type Revision='unchanged'|'improved'|'worsened'|'rightToRight'|'wrongToWrong'
type Answer=number[]|string

function answer(q:Exercise,selected:number[],draft=''):Answer|undefined{
  if(q.paper||q.paronym||q.lexical||q.grammar){
    if(!draft.trim()||incomplete(q,draft))return
    if(q.paper&&!q.paper.left&&(q.paper.opts||q.taskNumber===15)){
      return [...draft].map(Number).sort((a,b)=>a-b)
    }
    return draft.trim().toLowerCase().replaceAll('ё','е')
  }
  if(selected.length)return [...selected].sort((a,b)=>a-b)
}

function continuation(first:Answer,next:Answer){
  return typeof first==='string' ? typeof next==='string'&&next.startsWith(first)
    : Array.isArray(next)&&first.every(n=>next.includes(n))
}

function same(a:Answer|undefined,b:Answer|undefined){
  return a===b||Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&a.every((n,i)=>n===b[i])
}

// Called on answer changes and submission. Only the active card owns these two
// values, and its clock already excludes time spent off the card or in the background.
export function revisionTracker(q:Exercise){
  let first:Answer|undefined,current:Answer|undefined,since=0,changed=false
  function stable(at:number){
    if(changed||current===undefined||at-since<2000)return
    // A longer stable prefix can replace an unfinished answer only until
    // the learner settles on a different answer for the first time.
    if(first===undefined||continuation(first,current))first=current
    else changed=true
  }
  function correct(value:Answer){
    if(typeof value==='string')return compare(q,[],value).correct
    return q.paper?compare(q,[],value.join('')).correct:compare(q,value).correct
  }
  return {
    observe(selected:number[],draft:string|undefined,at:number){
      const next=answer(q,selected,draft)
      if(same(current,next))return
      stable(at)
      current=next
      since=at
    },
    result(at:number):Revision|undefined{
      stable(at)
      if(first===undefined||current===undefined)return
      if(same(first,current))return 'unchanged'
      if(continuation(first,current))return
      if(correct(first))return correct(current)?'rightToRight':'worsened'
      return correct(current)?'improved':'wrongToWrong'
    },
  }
}
