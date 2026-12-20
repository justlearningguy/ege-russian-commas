import rows from '../data/lexicon.json' with {type:'json'}
import type { Exercise } from './model.ts'

// The printed key joins words and sometimes lists е and ё separately.
const phrases: Record<string,string> = {
  безслов:'без слов', послесна:'после сна', нехватал:'не хватал',
  нежданнонегаданно:'нежданно-негаданно',
}
const normalize = (s:string) => s.trim().toLowerCase().replaceAll('ё','е').replace(/[‐‑–—]/g,'-')
export function acceptsLexical(keys:string[],draft:string) {
  const answer = normalize(draft).replace(/\s+/g,' ')
  return keys.some(key => normalize(key)===answer || (phrases[key] && normalize(phrases[key])===answer))
}
export function lexicalSolution(keys:string[]) {
  const variants = new Map<string,string>()
  for (const key of keys) {
    const word = phrases[key] ?? key
    if (!variants.has(normalize(word)) || word.includes('ё')) variants.set(normalize(word),word)
  }
  return Array.from(variants.values()).join(' или ')
}
export const lexicalPool: Exercise[] = rows.map(row=>({
  id:'reshu-6-'+row.id, taskNumber:6, source:'reshu', origin:'reshu', key:'reshu',
  reference:'РЕШУ ЕГЭ · вариант №60037679 · задание №'+row.id, fipiId:null,
  ruleTags:['lex-'+row.tag], sentence:row.text, answers:[],
  lexical:{replace:row.replace,multipleWords:row.multipleWords,keys:row.keys}, explanation:row.reason,
}))
