import type {Attempt,Exercise} from './model.ts'
import {dayNumber} from './activity.ts'
import {passageLength} from './paper.ts'
import {lapse,nextInterval,type Interval} from './repetition.ts'

export function shortCard(q:Exercise){
  if(q.paper?.left||passageLength(q)||[1,2,3,8,21,22,23,24,25,26].includes(q.taskNumber))return false
  const parts=q.paper?[q.paper.body,...q.paper.opts??[]]:q.choices??[q.sentence]
  return parts.join(' ').length<=300 && (q.answers?.length??0)<=6
}

type Trace={examples:Set<string>;days:Set<number>;interval?:Interval;reset?:Interval;fragile:boolean}
export function retention(history:Attempt[]){
  const traces=new Map<string,Trace>()
  const recent=new Map<string,number>()
  for(const a of history){
    const day=dayNumber(new Date(a.date))
    const last=recent.get(a.id)
    const repeated=last!==undefined&&(dayNumber(new Date(last))===day||a.date-last<3600000)
    recent.set(a.id,a.date)
    for(const tag of new Set(a.tags)){
      const miss=a.mistakes.some(m=>m.tag===tag)
      if(!miss&&!a.correct)continue
      const t:Trace=traces.get(tag)??{examples:new Set(),days:new Set(),fragile:false}
      if(miss){
        t.examples.clear()
        t.days.clear()
        t.reset=lapse(t.interval??t.reset,day)
        t.interval=undefined
        t.fragile=true
      }else if(a.hintUsed||a.confidence==='unsure'){
        t.fragile=true
      }else if(!repeated){
        t.days.add(day)
        t.examples.add(a.id)
        t.interval=nextInterval(t.interval??t.reset,day)
        if(t.examples.size>=2&&t.days.size>=2)t.fragile=false
      }
      traces.set(tag,t)
    }
  }
  return traces
}
export function established(t?:Trace){
  return !!t&&!t.fragile&&t.days.size>=3&&t.examples.size>=3&&(t.interval?.level??0)>=2
}
export function hintStage(t?:Trace){
  return established(t)?2:t&&!t.fragile&&t.examples.size>=2?1:0
}

const partners=[['intro','false'],['single','ssp'],['ssp','shared'],['gerund','participial'],
  ['junction','double'],['p15-one','p15-two'],['p13-apart','p13-joined'],['p14-apart','p14-joined'],
  ['p22-метафора','p22-метонимия'],['p22-анафора','p22-эпифора'],['p22-гипербола','p22-литота']]
export function distinguish(history:Attempt[]){
  const a=history.at(-3)
  const tags=new Set<string>()
  if(a&&!a.correct)for(const m of a.mistakes)for(const pair of partners)
    if(pair.includes(m.tag))for(const other of pair)if(other!==m.tag)tags.add(other)
  return tags
}

// A repeated difficulty is a reason to test a prerequisite, never proof of a gap.
export const basics:Record<string,string>={
  'p12-verb':'Спряжение глаголов','p9-root':'Чередующиеся корни',
  intro:'Вводные слова',false:'Вводные слова',relative:'Типы придаточных',sub:'Типы придаточных',
  junction:'Союзы',double:'Союзы',ssp:'Союзы',single:'Союзы','p24-logic':'Типы речи',
  'p1-pron':'Разряды местоимений','p1-prep':'Предлоги','p1-part':'Частицы','p1-conj':'Союзы',
  'p8-case':'Предлоги','p1-adv':'Разряды наречий','p1-intro':'Вводные слова'
}
export function prerequisite(history:Attempt[]){
  const misses=new Map<string,Set<string>>()
  const closed=new Set<string>()
  for(const a of history.slice(-24).reverse()){
    for(const tag of a.tags){
      const label=basics[tag]??(a.task===22?'Средства выразительности':a.task===5?'Паронимы':undefined)
      if(!label||closed.has(label))continue
      if(a.correct&&!a.hintUsed){closed.add(label);continue}
      if(!a.mistakes.some(m=>m.tag===tag))continue
      const cards=misses.get(label)??new Set<string>()
      cards.add(a.id)
      misses.set(label,cards)
      if(cards.size>=2)return label
    }
  }
}
