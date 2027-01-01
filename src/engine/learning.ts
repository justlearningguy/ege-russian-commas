import type {Attempt,Exercise} from './model.ts'
import {dayNumber} from './activity.ts'
import {lapse,nextInterval,type Interval} from './repetition.ts'
import {fillReview} from './letters.ts'
import {noteRows,normalizeNote,wordResults} from './wordMemory.ts'
import {comparePaper,passageLength,passageId,paperById} from './paper.ts'

const spelling:[RegExp,string][]=[
  [/словарн/i,'Словарное слово'],[/раст\/ращ|лаг\/лож|скак\/скоч/i,'Чередование по согласной'],
  [/кас\/кос|суффиксом -а-/i,'Чередование по суффиксу'],[/гар\/гор|зар\/зор/i,'Чередование по ударению'],
  [/мак —|мок —|равн указывает|ровн ука/i,'Чередование по значению'],[/после шипящей/i,'После шипящих'],
  [/проверка под ударением/i,'Проверяемая гласная'],[/черед|суффикса -а-|корн.*зависит/i,'Чередование'],[/словар/i,'Словарное слово'],
  [/переходит в ы|начальная и/i,'И и Ы'],[/разделительн|твёрдый знак/i,'Разделительный знак'],[/пре-|при-/i,'ПРЕ и ПРИ'],[/глух|звонк/i,'З и С'],
  [/-чив-|-лив-/,'ЧИВ и ЛИВ'],[/-ва-|-ыва-|-ова-/,'Глагольный суффикс'],[/причаст/i,'Суффикс причастия'],[/II спряж/i,'II спряжение'],[/I спряж/i,'I спряжение'],
]
const reading:[RegExp,string][]=[
  [/повествован/i,'Повествование'],[/описани/i,'Описание'],[/рассуждени/i,'Рассуждение'],[/причин|следств/i,'Причина и следствие'],
  [/противопостав/i,'Противопоставление'],[/поясн|раскрыва|конкретизи/i,'Пояснение'],[/стил/iu,'Стиль речи'],[/лексик|термин/i,'Лексика'],[/синтакс/i,'Синтаксис'],
  [/местоим/i,'Местоименная связь'],[/повтор/i,'Повтор'],[/союз/i,'Союзная связь'],[/синоним/i,'Синонимы'],
]
const cache=new WeakMap<Exercise,{body?:string;rows:string[][]}>()
function wordFacets(q:Exercise){
  const n=q.taskNumber,p=q.paper!
  return noteRows(q).map((row,i)=>{
    const reasons=p.fill?fillReview(n,p.opts![i],p.fill[i]).notes:[]
    return row.map((field,j)=>{
      const reason=reasons[j]
      const rule=reason&&spelling.find(([re])=>re.test(reason))?.[1]
      const terms=['№'+n+' · «'+field.word+'»']
      if(rule&&(n!==9||rule!=='Словарное слово'||field.dictionary))
        terms.push('№'+n+' · '+rule)
      return terms
    })
  })
}
export function topics(q:Exercise){
  const known=cache.get(q)
  if(known&&known.body===q.paper?.body)return known.rows
  const p=q.paper,n=q.taskNumber
  const rows=n>=9&&n<=15?wordFacets(q).map(row=>[...new Set(row.flat())]):
    p&&[2,3,23,24,26].includes(n)?(p.opts??[p.ask]).map(s=>{
    const term=n===2?s.split(/[ .]/)[0].toLowerCase()
      :n===23?(/не соответствуют/i.test(p.ask)?'Опровержение по тексту':'Подтверждение по тексту')
      :n===26?s.match(/личного местоимения|указательного местоимения|форм слова|однокоренных слов|лексического повтора|сочинительного союза|частицы|наречия/i)?.[0].toLowerCase()??'Средства связи'
      :reading.find(([re])=>re.test(s))?.[1]
    return term?['№'+n+' · '+term]:[]
  }):[]
  cache.set(q,{body:p?.body,rows})
  return rows
}
// Explicit entries are independent of the final row selection. Neither
// reward nor penalize an untouched word in a partial worksheet.
export function observations(q:Exercise,draft:string,unknown=false,notes:string[]=[]){
  const n=q.taskNumber,p=q.paper
  if(p&&n>=9&&n<=15&&notes.some(value=>normalizeNote(n,value))){
    const results=new Map<string,boolean>()
    const tags=wordFacets(q).flat()
    for(const [i,field] of noteRows(q).flat().entries()){
      const entered=normalizeNote(n,notes[i])
      if(!entered)continue
      for(const tag of tags[i])results.set(tag,!!results.get(tag)||entered!==field.expected)
    }
    return {facets:Array.from(results,([tag,failed])=>failed?'!'+tag:tag)}
  }
  if(n>=9&&n<=15)return {}
  const rows=topics(q)
  if(!rows.length)return {}
  const {missing,extra,correct}=comparePaper(q,draft)
  const failed=new Set(rows.flatMap((row,i)=>unknown||missing.includes(i+1)||extra.includes(i+1)||(!q.paper?.opts&&!correct)?row:[]))
  return {facets:[...new Set(rows.flat())].map(t=>failed.has(t)?'!'+t:t)}
}
// Keep general topics for the old row-level model. Only explicit entries can
// establish mastery of a particular gap, even in different forms of one task.
export const positionKey=(n:number,word:string,pos:number)=>'№'+n+' · «'+word+'» · '+(pos+1)
export function positionTopics(q:Exercise){
  return noteRows(q).flat().map(f=>positionKey(q.taskNumber,f.word,f.pos))
}
type Skill={error?:string;fixed:boolean;wins:Set<string>;interval?:Interval;reset?:Interval}
const initial=()=>new Map<string,Skill>()
let prefix:Attempt[]=[],index=initial()
export function learning(history:Attempt[]){
  if(prefix.length>history.length||prefix.some((a,i)=>history[i]!==a)){
    index=initial()
    prefix=[]
  }
  for(let i=prefix.length;i<history.length;i++){
    const a=history[i]
    prefix.push(a)
    const failures=new Set(a.mistakes.map(m=>m.tag))
    const add=(tag:string,failed:boolean)=>{
      const state:Skill=index.get(tag)??{fixed:false,wins:new Set()}
      if(failed){
        state.error=a.id
        state.fixed=false
        state.wins.clear()
        state.reset=lapse(state.interval??state.reset,dayNumber(new Date(a.date)))
        state.interval=undefined
      }else if(a.id===state.error)state.fixed=true
      else if(!a.hintUsed&&a.confidence!=='unsure'&&!state.wins.has(a.id)){
        state.wins.add(a.id)
        state.interval=nextInterval(state.interval??state.reset,dayNumber(new Date(a.date)))
      }
      index.set(tag,state)
    }
    for(const t of a.tags)if(!failures.has('outside')||failures.has(t))add(t,failures.has(t))
    const item=a.notes&&paperById.get(a.id)
    if(item&&a.notes){
      const positions=new Map<string,boolean>()
      for(const f of wordResults(item,a.notes)){
        const key=positionKey(item.taskNumber,f.word,f.pos)
        positions.set(key,!f.correct||!!positions.get(key))
      }
      for(const [key,failed] of positions)add(key,failed)
    }
    for(const t of a.facets??[])add(t.replace(/^!/,''),t.startsWith('!'))
  }
  return index
}
export function statusFor(s:Skill){
  return s.wins.size>=2?'Закреплено на разных карточках':s.fixed?'Ошибка исправлена · закрепите на других примерах':s.error?'Нужно закрепить':'Первое верное решение'
}
export function reasonFor(q:Exercise,h:Attempt[]){
  const last=h.findLast(a=>a.id===q.id)
  if(last)return !last.correct?'Возвращаем неисправленную ошибку.':q.stress?'Пора повторить ударение.':'Повторение знакомой карточки.'
  const prev=paperById.get(h.at(-1)?.id??'')
  if(prev&&passageId(q)!==undefined&&passageId(prev)===passageId(q))return 'Ещё один вопрос по тексту, который вы только что прочитали.'
  const skills=learning(h)
  const states=[...q.ruleTags,...topics(q).flat(),...positionTopics(q)].map(t=>skills.get(t))
  const count=h.filter(a=>a.task===q.taskNumber).length
  if(!count)return 'Этот номер ещё не встречался. Расширяем охват.'
  if(states.some(s=>s?.error&&s.wins.size<2))return 'Новый пример по теме, в которой были ошибки.'
  if(states.some(s=>s?.interval&&s.interval.due<=dayNumber(new Date())))return 'Пришло время вспомнить правило на новом примере.'
  return 'Новая карточка для разнообразия практики. Проверок по этому номеру — '+count+'.'
}
const loads=new WeakMap<Exercise,number>()
export function load(q:Exercise){return Math.min(1,rawLoad(q))}
export function rawLoad(q:Exercise){
  if(loads.has(q))return loads.get(q)!
  const text=[q.paper?.body??q.sentence,...q.choices??[],...q.paper?.opts??[],...q.paper?.left??[]].join(' ')
  const full=passageLength(q)??q.paper?.body?.length??0
  const size=text.length+full-(q.paper?.body?.length??0)
  const score=size/1700+(text.slice(0,180).match(/[,;:]/g)?.length??0)/80+q.ruleTags.length*.025+(q.answers?.length??0)*.02
  loads.set(q,score)
  return score
}
