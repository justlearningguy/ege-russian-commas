import {lapse,nextInterval,type Interval} from './repetition.ts'

export const vocabLabel='Мой словарик'
export const vocabSuffix='.words'
export type Details={origin?:'auto';word:string;pos:number;context:string}
export type Entry=Interval & {stamp:number;synced?:boolean;details?:Details}
export type Lexicon=Record<string,Entry>
export type WordCard={topic:typeof vocabLabel;id:string;context?:string;word:string;pos:number;answer:string;checked:boolean;due?:number}
export function normalizeWord(text:string){
  return text.normalize('NFC').trim().toLowerCase()
}
export function validWord(word:string){
  return word.length<=64&&/^[а-яё]+(?:-[а-яё]+)*$/.test(word)
}
export function wordCard(id:string):WordCard|undefined{
  const [word,n]=id.split(':')
  const pos=Number(n)
  if(!validWord(word)||!Number.isInteger(pos)||!word[pos]||word[pos]==='-'||id!==word+':'+pos)return
  return {topic:vocabLabel,id,word,pos,answer:'',checked:false}
}
export function storedCard(id:string,entry:Entry){
  const data=entry.details
  if(!data)return wordCard(id)
  const card=wordCard(data.word+':'+data.pos)
  if(!card||typeof data.context!=='string'||data.context.length>180)return
  return {...card,id,context:data.context}
}
// An exercise opened before a sync must not grade a replacement word.
export function currentWord(card:WordCard,entry?:Entry){
  const word=entry?.due&&storedCard(card.id,entry)
  return !!word&&word.word===card.word&&word.pos===card.pos&&(word.context??'')===(card.context??'')
}

export function entries(book:Lexicon){
  return Object.keys(book).flatMap(id=>book[id].due>0?storedCard(id,book[id])??[]:[])
    .sort((a,b)=>book[a.id].due-book[b.id].due||book[a.id].stamp-book[b.id].stamp)
}
export function matchesWord(card:WordCard){
  return normalizeWord(card.answer)===card.word[card.pos]
}
export function gradeWord(card:WordCard,entry:Entry,day:number){
  return matchesWord(card)?nextInterval(entry,day):lapse(entry,day)
}
// Share the existing bonus slot with mini drills, so they cannot appear back to back.
export function autoWord(book:Lexicon,day:number,distance:number,recent:string[],previous:string){
  const gap=recent[0]===vocabLabel?18:recent[1]===vocabLabel?13:recent.length>=2?8:10
  if(distance<gap)return
  const due=entries(book).filter(c=>book[c.id].due<=day)
  return due.find(c=>c.id!==previous)??due[0]
}
