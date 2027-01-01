import {stressPool} from './stress.ts'

// Fixed training variants. Only the display can contain distractors.
// Compare each form against the dictionary, never against a single-word score.
const variants=[
  'бАнты позвОнит квартАл красИвее тортЫ',
  'кУхонный звОнит каталОг нАчала срЕдства',
  'жалюзИ кранЫ прИнял сИроты углубИть',
  'дОсуг зАнял положИл аэропОрты обОстрить',
  'оптОвый вОвремя шАрфы цЕмент дозвОнится',
  'бралА свЕрлит пОртфель нАчал слИвовый',
  'киломЕтр снЯта дОнизу облЕгчить мЕстностей',
  'туфлЯ лЕкторов цепОчка клАла пОняла',
  'нефтепровОд отдАла чЕрпать диспАнсер мозаИчный',
  'дешевИзна прИнята кОрысть нОгтя опОшлить',
  'газопрОвод лОктя вручИт лгАла зАпертый',
  'сОзыв вернА пОняв лилАсь экспЕрт',
  'придАное водопрОвод нАчали недУг крАлась',
  'звалА статУя нЕдруг бОроду порУчни',
  'гражданствО дЕфис кормЯщий отдАв брАлась',
  'лЫжня нарОст создАв пОвторит занЯта',
].map(line=>line.split(' '))
export const stressSets=variants.map((forms,i)=>{
  const items=forms.map(form=>stressPool.find(q=>q.sentence===form.toLowerCase())!)
  const key=items.flatMap((q,j)=>q.stress!.marked===forms[j]?[j+1]:[])
  return {id:'kim4-v1-'+i,words:items.map(q=>q.id),forms,key,solution:items.map(q=>q.stress!.marked)}
})
export type StressSet=typeof stressSets[number]
export function matchesSet(set:StressSet,answer:number[]){
  return [...answer].sort().join('')===set.key.join('')&&answer.length===set.key.length
}
