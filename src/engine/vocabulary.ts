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
export function currentWord(card:WordCard,entry?:Entry,day?:number){
  if(day!==undefined&&!card.checked&&entry&&entry.due>day)return false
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
export function autoWord(book:Lexicon,day:number,distance:number,recent:string[],previous:string){
  // Reserve up to three positions for the rest of a linked passage.
  const gap=recent.includes(vocabLabel)?12:10
  if(distance<gap)return
  const due=entries(book).filter(c=>book[c.id].due<=day)
  const first=due[0]
  if(!first||first.id!==previous)return first
  return due.find(c=>c.id!==previous&&book[c.id].due===book[first.id].due)??first
}

// Older profiles kept a single count since the last bonus of either kind.
export type AutoSpacing=number|{word:number;mini:number}
export function advanceSpacing(spacing:AutoSpacing,topic?:string){
  const {word,mini}=typeof spacing==='number'?{word:spacing,mini:spacing}:spacing
  return {
    word:topic===vocabLabel?0:Math.min(30,word+1),
    mini:topic&&topic!==vocabLabel?0:Math.min(30,mini+1)
  }
}

export function nextBonus<T>(book:Lexicon|undefined,day:number,spacing:AutoSpacing,recent:string[],previous:string,
  other:(distance:number,topics:string[])=>T):WordCard|T|undefined{
  const distance=advanceSpacing(spacing)
  // Leave at least three regular exercises between bonuses of different kinds.
  if(Math.min(distance.word,distance.mini)<3)return
  const word=book&&autoWord(book,day,distance.word,recent,previous)
  return word??other(distance.mini,recent.filter(t=>t!==vocabLabel))
}

export function bonusTopics(recent:string[],topic:string,limit:number){
  // Only the latest vocabulary turn matters. Keep room for less frequent topics.
  const rest=topic===vocabLabel?recent.filter(t=>t!==vocabLabel):recent
  return [topic,...rest].slice(0,limit)
}
