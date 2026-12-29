import {validPace, type Interval} from '../engine/repetition.ts'
import {wordCard, type Details, type Entry} from '../engine/vocabulary.ts'

type Metadata = {pace?: number} & Partial<Details>
export function drillMetadata(row:Interval,word?:Details):Metadata|null {
  if(!row.due)return null
  // Send zero explicitly: the RPC keeps old details when sent null.
  return {...word,pace:validPace(row.pace)}
}
export function wordDetails(id:string,entry:Entry):Details|undefined {
  if(entry.details)return entry.details
  const legacy=wordCard(id)
  if(legacy)return {word:legacy.word,pos:legacy.pos,context:''}
}
export function unpackDrill(level:number,due:number,stamp:number,meta?:Metadata|null):Entry {
  const pace=validPace(meta?.pace)
  const row:Entry={level,due,stamp,synced:true}
  if(!due)return row
  if(pace)row.pace=pace
  if(meta&&typeof meta.word==='string'&&typeof meta.pos==='number'&&typeof meta.context==='string'){
    row.details={...(meta.origin==='auto'?{origin:'auto'}:{}),word:meta.word,pos:meta.pos,context:meta.context}
  }
  return row
}
