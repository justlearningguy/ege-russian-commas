import { fragments, type Micro } from './micro.ts'

const normalize = (text: string) => text.toLowerCase().replace(/ó/g,'о').replace(/ё/g,'е')
  .replace(/\u0301/g,'').replace(/[-–—()«».,!?:\s]+/g,' ').trim()

// Accept school shorthand without accepting a keyword inside an arbitrary answer.
const categories: [RegExp, string[]][] = [
  [/подлежащим и сказуемым/, ['подлежащее и сказуемое','согласование подлежащего и сказуемого','связь подлежащего и сказуемого']],
  [/падежн/, ['управление','падеж','падежная форма','падеж с предлогом','падежная форма существительного с предлогом']],
  [/деепричастным оборотом/, ['деепричастный оборот','деепричастие','до']],
  [/с причастным оборотом/, ['причастный оборот','причастие','по']],
  [/косвенной речью/, ['косвенная речь','смешение прямой и косвенной речи']],
  [/однородными членами/, ['однородные члены','однородные члены предложения']],
  [/сложного предложения|сложноподчиненного предложения/, ['сложное предложение','сложноподчиненное предложение','спп']],
  [/видо временной/, ['вид и время','вид и время глагола','видо временная соотнесенность','видо временная соотнесенность глагольных форм']],
  [/несогласованным приложением/, ['приложение','несогласованное приложение']],
  [/числительн/, ['числительное','числительные','имя числительное']],
]
// Only accept longer alternative labels that actually occur in the bank.
const grammarNames = new Map<string,string>()
const devices = new Set<string>()
for (const {q,i} of fragments) {
  if (i!==0) continue
  if (q.taskNumber===22) for (const name of q.paper!.opts!) devices.add(normalize(name))
  if (q.taskNumber===8) for (const name of q.paper!.left!) {
    const value=normalize(name)
    const category=categories.find(([pattern])=>pattern.test(value))
    if (category) grammarNames.set(value,category[1][0])
  }
}
const shortNames: Record<string,string> = {
  'параллелизм':'синтаксический параллелизм', 'повтор':'лексический повтор',
  'вопросно ответная форма':'вопросно ответная форма изложения',
  'полисиндетон':'многосоюзие', 'асиндетон':'бессоюзие', 'противопоставление':'антитеза',
  'преувеличение':'гипербола', 'преуменьшение':'литота',
}
function term(task:number, raw:string) {
  const value=normalize(raw)
  if (task===8) return grammarNames.get(value) ?? categories.find(([,names])=>names.includes(value))?.[1][0] ?? value
  if (task===22) return shortNames[value] ?? value
  return value
}
export function recallAnswer(card:Micro){
  return card.letters?.replaceAll('·','-') ?? card.answer
}
export function recallMatch(card:Micro, raw:string): boolean | undefined {
  if (card.letters) {
    const letters=raw.toLowerCase().replace(/[\s,]/g,'').replace(/[·–—]/g,'-')
    if(!/^[а-яё-]+$/.test(letters)||letters.length!==card.letters.length)return
    return letters===recallAnswer(card)
  }
  const value=term(card.task,raw)
  const answer=term(card.task,card.answer)
  if (card.task===13) {
    const parts=card.quote.match(/\((НЕ|НИ)\)\s*([А-ЯЁ]+)/)
    if(parts){
      const [,prefix,word]=parts
      if (value===normalize(prefix+word))return answer==='слитно'
      if (value===normalize(prefix+' '+word))return answer==='раздельно'
    }
  }
  if(value===answer)return true
  if(card.task===8){
    if(categories.some(([,names])=>names[0]===value))return false
  }
  if(card.options.some(o=>normalize(o)===value))return false
  if(card.task===22&&devices.has(value))return false
  // An unfamiliar wording should not silently reset the user's schedule.
  return undefined
}
