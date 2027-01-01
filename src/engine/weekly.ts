import {dayNumber} from './activity.ts'
import {estimate,orderedAttempts} from './estimate.ts'
import type {JournalRow} from './provenance.ts'
import {byTag} from '../rules/index.ts'
import type {Attempt} from './model.ts'

export type DrillCounts=Record<number,Record<string,[number,number]>>
export function addDrill(log:DrillCounts,day:number,label:string,correct:boolean){
  for(const d of Object.keys(log))if(+d<day-6)delete log[+d]
  const bucket=log[day]??={}
  const count=bucket[label]??=[0,0]
  count[0]+=Number(correct)
  count[1]++
  return log
}
export function weeklyData(history:Attempt[],today:number,log:DrillCounts={},journal:JournalRow[]=[]){
  const last=new Map<string,number>(),days=new Set<number>()
  const rows=new Map<number,number[]>(),errors=new Map<string,number>()
  let checks=0,sure=0,reviews=0,wins=0
  for(const a of orderedAttempts(history)){
    const d=dayNumber(new Date(a.date)),age=today-d
    if(age<0)continue
    const previous=last.get(a.id)
    last.set(a.id,d)
    if(age>=14)continue
    const r=rows.get(a.task)??[0,0,0,0,0,0,0]
    rows.set(a.task,r)
    if(previous===undefined){
      const i=age<7?0:2
      r[i]+=Number(a.correct)
      r[i+1]++
    }
    if(age>=7)continue
    days.add(d)
    checks++
    r[4]++
    r[5]+=Number(!a.correct)
    r[6]+=Number(!!a.hintUsed)
    if(previous!==undefined&&d-previous>=3&&!a.hintUsed){
      reviews++
      wins+=Number(a.correct)
    }
    if(a.correct)continue
    sure+=Number(a.confidence==='sure')
    const labels=new Set<string>()
    for(const f of a.facets??[]){
      if(!f.startsWith('!')||f.includes('«'))continue
      const name=f.split(' · ')[1]
      if(name&&name.length<=40)labels.add(name)
    }
    if(!labels.size)for(const m of a.mistakes){
      const name=m.tag==='outside'?'Лишняя запятая':byTag.get(m.tag)?.title
      if(name)labels.add(name)
    }
    for(const label of labels){
      const key=a.task+' '+label
      errors.set(key,(errors.get(key)??0)+1)
    }
  }
  const mini:Record<string,[number,number]>={}
  for(const [day,bucket] of Object.entries(log))if(+day>=today-6&&+day<=today)
    for(const [label,[ok,n]] of Object.entries(bucket)){
      const pair=mini[label]??=[0,0]
      pair[0]+=ok
      pair[1]+=n
    }
  if(!checks&&!Object.keys(mini).length)return ''
  const {current:point,missing}=estimate(history,journal,today)
  const tasks=Object.fromEntries([...rows].filter(([,r])=>r[4]||r[3]))
  return JSON.stringify({днейЕГЭ:days.size,проверок:checks,
    '№ [верно впервые,новых,верно ранее,новых ранее,проверок,ошибок,с подсказкой]':tasks,
    'темы ошибочных ответов':Object.fromEntries([...errors].sort((a,b)=>b[1]-a[1]).slice(0,10)),
    уверенныхОшибок:sure,'повторы без помощи через 3+ дня [верно,всего]':[wins,reviews],
    ...(point?{'прогноз теста [первичные из 28,вторичные по шкале 2026]':[point.primary,point.secondary]}:
      {'не хватает проверок':missing.map(m=>m.task)}),
    ...(Object.keys(mini).length?{'мини на устройстве [верно,всего]':mini}:{})})
}
