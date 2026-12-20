import rows from '../data/paronyms.json' with {type:'json'}
import type { Exercise } from './model.ts'

export const paronymGroups = [
  ['noun','Существительные','Определите, кого или что обозначает слово. Абонент пользуется услугой, абонемент даёт право ею пользоваться.'],
  ['verb','Глаголы и их формы','Проверьте, каким словом управляет глагол. Можно надеть костюм или одеть ребёнка.'],
  ['adjective','Прилагательные','Сопоставьте признак с существительным. Жилым бывает дом, а условия проживания называют жилищными.'],
].map(([name,title,summary])=>({id:'pair-'+name,title,task:5 as const,summary,source:'РЕШУ ЕГЭ',good:'',bad:''}))

const nouns = new Set([5,9,14,17,42,56,60,71,91,93,97])
const verbs = new Set([6,11,29,30,32,39,45,49,52,64,65,69,81,85,88,95,99,100])
export const paronymPool:Exercise[] = rows.map((row,i)=>{
  const group = paronymGroups[nouns.has(i+1) ? 0 : verbs.has(i+1) ? 1 : 2]
  const keys = row.key.split('|')
  const line = row.lines[row.index]
  const corrected = line.replace(row.word, line.startsWith(row.word) ? keys[0][0].toUpperCase()+keys[0].slice(1) : keys[0])
  return {
    id:'reshu-'+row.id, taskNumber:5, source:'reshu', origin:'reshu', key:'reshu',
    reference:'РЕШУ ЕГЭ · вариант №60034203 · задание №'+row.id, fipiId:null,
    ruleTags:[group.id], choices:row.lines, answers:[row.index+1],
    paronym:{keys,word:row.word}, explanation:corrected,
  }
})

export function checkParonym(item:Exercise, text:string) {
  const normalize = (word:string) => word.trim().toLowerCase().replaceAll('ё','е')
  return item.paronym!.keys.some(k=>normalize(k)===normalize(text))
}
