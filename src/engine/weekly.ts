import {dayNumber} from './activity.ts'
import {titles,type Attempt} from './model.ts'

export function weeklyData(history:Attempt[],today:number){
  const seen=new Set<string>()
  const rows=new Map<number,{тема:string;новых:number;верноСразу:number;проверок:number;ошибок:number;сПодсказкой:number}>()
  let previous=0,right=0,total=0
  const days=new Set<number>()
  for(const a of history){
    const fresh=!seen.has(a.id)
    seen.add(a.id)
    const age=today-dayNumber(new Date(a.date))
    if(age<0||age>=14)continue
    if(age>=7){
      if(fresh){previous++;right+=Number(a.correct)}
      continue
    }
    days.add(age)
    total++
    const row=rows.get(a.task)??{тема:titles[a.task],новых:0,верноСразу:0,проверок:0,ошибок:0,сПодсказкой:0}
    row.проверок++
    row.ошибок+=Number(!a.correct)
    row.сПодсказкой+=Number(!!a.hintUsed)
    if(fresh){row.новых++;row.верноСразу+=Number(a.correct)}
    rows.set(a.task,row)
  }
  return total?JSON.stringify({днейЗанятий:days.size,проверок:total,поНомерам:Object.fromEntries(rows),
    предыдущиеСемьДней:{новых:previous,верноСразу:right}}):''
}
