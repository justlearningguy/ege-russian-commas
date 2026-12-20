import groups from '../data/stress.json' with {type:'json'}
import type { Exercise } from './model.ts'

export const stressGroups = [
  ['noun','Существительные'], ['adjective','Прилагательные'], ['verb','Глаголы'],
  ['participle','Причастия и отглагольные прилагательные'],
  ['adverbial','Деепричастия'], ['adverb','Наречия'],
].map(([key,title])=>({id:'stress-'+key,title,task:4 as const,
  summary:'Произнесите слово в указанной форме. Выберите гласную того слога, который звучит сильнее остальных.',
  source:'Орфоэпический словник',good:'',bad:''}))

export const vowelPositions = (word:string) =>
  Array.from(word).flatMap((letter,i)=>/[аеёиоуыэюя]/i.test(letter)?[i]:[])

const forms = new Map<string,Exercise>()
groups.forEach((words,i)=>{
  const tag = stressGroups[i].id
  for (const marked of words) {
    const known = forms.get(marked)
    if (known) {
      known.ruleTags.push(tag)
      continue
    }
    const sentence = marked.toLowerCase()
    const pos = marked.search(/[АЕЁИОУЫЭЮЯ]/)
    const syllable = vowelPositions(sentence).indexOf(pos)+1
    const context = marked === 'Отзыв' ? 'о книге' : marked === 'отзЫв' ? 'посла из страны' : ''
    forms.set(marked,{
      id:'stress-'+sentence+'-'+pos, taskNumber:4, source:'wordlist', origin:'wordlist',
      reference:'Орфоэпический словник', fipiId:null, key:'wordlist', sentence,
      stress:{marked,context}, answers:[pos], ruleTags:[tag],
      explanation:'Ударение падает на '+syllable+'-й слог, на букву «'+sentence[pos]+'».'+
        (context ? ' Сравните два значения слова — Отзыв о книге и отзЫв посла из страны.' : ''),
    })
  }
})
export const stressPool = Array.from(forms.values())
