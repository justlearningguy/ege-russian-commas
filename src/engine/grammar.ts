import rows from '../data/grammar.json' with {type:'json'}
import type { Exercise } from './model.ts'

// Keep the printed keys intact. Display multiword answers with normal spacing.
const phrases: Record<string,string> = {
  дветысячи:'две тысячи', сплеч:'с плеч', спятьюстами:'с пятьюстами', болеепоздно:'более поздно',
}
export const grammarHighlight = /([А-ЯЁ]+(?: [А-ЯЁ]+)*)(?![а-яё])/g
const normalize = (s:string) => s.toLowerCase().replaceAll('ё','е').trim().replace(/\s+/g,' ')
export function acceptsGrammar(keys:string[],draft:string) {
  const answer=normalize(draft)
  return keys.some(key=>answer===normalize(key) || phrases[key]===answer)
}
export function grammarSolution(keys:string[]) {
  const variants=new Map<string,string>()
  for (const key of keys) {
    const word=phrases[key] ?? key.toLowerCase()
    if (!variants.has(normalize(word)) || word.includes('ё')) variants.set(normalize(word),word)
  }
  return Array.from(variants.values()).join(' или ')
}
export const grammarPool: Exercise[] = rows.map(row=>({
  id:'reshu-7-'+row.id, taskNumber:7, source:'reshu', origin:'reshu', key:'reshu',
  reference:'РЕШУ ЕГЭ · вариант №60037993 · задание №'+row.id, fipiId:null,
  ruleTags:['gram-'+row.tag], choices:row.lines, answers:[row.index+1],
  grammar:{word:row.word,keys:row.keys}, explanation:row.reason,
}))
