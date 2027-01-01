import type {Second} from './practice.ts'
import type { Attempt, Exercise } from './model.ts'

export type Choice = {
  algorithm:string
  reason:string
  target?:string
  trainingAt?:number
  kind:string
  build?:string
  bank?:string
  schema?:number
  keyVersion?:string
}
export type Slide = Exercise & { retryKey?:string; choice?:Choice }
export const frameKey = (q:Slide) => q?.retryKey ?? q?.id

export interface Frame {
  notes?:string[]
  second?:Second
  confidence?:Attempt['confidence']
  hintUsed?:boolean
  draft?: string
  selected: number[]
  result: Attempt | null
  elapsed: number
}

export interface FeedState {
  notes?:string[]
  second?:Second
  confidence?:Attempt['confidence']
  hintUsed?:boolean
  frames: Record<string, Frame>
  index: number
  deck: Exercise[]
  serial: number
  draft?: string
  selected: number[]
  result: Attempt | null
}

export function moveCard(s: FeedState, direction: -1 | 1, elapsed: number, deck = s.deck) {
  if(direction===1&&!s.result)return
  const index = s.index + direction
  if (index < 0 || index > deck.length) return
  const from = s.deck[s.index]
  const frames = from
    ? {...s.frames, [frameKey(from)]: {notes:s.notes,second:s.second,confidence:s.confidence,hintUsed:s.hintUsed,draft:s.draft, selected:s.selected, result:s.result, elapsed}}
    : s.frames
  const frame = frames[frameKey(deck[index])]
  return {
    deck, index, frames, serial:s.serial+1,
    notes:frame?.notes,second:frame?.second,confidence:frame?.confidence,hintUsed:frame?.hintUsed,
    draft:frame?.draft ?? '',
    selected:frame?.selected ?? [],
    result:frame?.result ?? null,
  }
}

// Keep the visible card and navigation history intact when another device
// solves an exercise or changes a bookmark. Only revise the unseen tail.
export function reconcileDeck(s:FeedState, fresh:Exercise[], includeNew:boolean){
  const allowed=new Set(fresh.map(q=>q.id))
  const deck=s.deck.filter((q,i)=>i<=s.index || s.frames[frameKey(q)] || allowed.has(q.id))
  if(includeNew && s.index<deck.length){
    const known=new Set(deck.map(q=>q.id))
    for(const item of fresh)if(!known.has(item.id))deck.push(item)
  }
  return deck
}

export function sessionSummary(deck: Exercise[], frames: Record<string, Frame>) {
  const results = deck.map(q => frames[frameKey(q)]).filter(f=>f?.result)
  return {score:results.filter(f=>!f.second&&f.result?.correct).length, skipped:deck.length-results.length}
}

export function untouched(s:FeedState & {bonus?:boolean}){
  return !s.bonus&&!s.second&&!s.index&&!s.draft&&!s.notes?.some(Boolean)&&
    !s.selected.length&&!s.result&&!Object.keys(s.frames).length
}
