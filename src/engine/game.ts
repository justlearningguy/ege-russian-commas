import {ALL_TASKS, type Attempt,type Exercise,type Task} from './model.ts'
import {dayNumber} from './activity.ts'
import {builtIn} from './storage.ts'
import {forecast,addFirstAnswer,windowOutlook} from './forecast.ts'

export const blocks=[
  {name:'Язык и речь',tasks:ALL_TASKS.slice(0,8)},
  {name:'Орфография',tasks:ALL_TASKS.slice(8,15)},
  {name:'Пунктуация',tasks:ALL_TASKS.slice(15,21)},
  {name:'Работа с текстом',tasks:ALL_TASKS.slice(21)},
  {name:'Вся тестовая часть',tasks:ALL_TASKS.slice()}
]
export const target=(block:number)=>block===4?26:Math.ceil(blocks[block].tasks.length*2*.85)
export function challengeDeck(pool:Exercise[],history:Attempt[],block:number,random=Math.random){
  const last=new Map(history.map(a=>[a.id,a.date]))
  const tasks=blocks[block].tasks
  const groups=tasks.map(n=>pool.filter(q=>q.taskNumber===n&&q.key!=='pending'&&q.origin!=='import')
    .map(q=>({q,date:last.get(q.id)??0,tie:random()}))
    .sort((a,b)=>a.date-b.date||a.tie-b.tie))
  return Array.from({length:block===4?1:2},(_,i)=>groups.map(group=>group[i]?.q)).flat().filter(Boolean)
}
const supply=new Map<string,number>()
for(const q of builtIn)for(const t of new Set(q.ruleTags))supply.set(t,(supply.get(t)??0)+1)
type Skill={capacity:number;samples:{id:string;ok:boolean;day:number}[];due:number;span:number;reviews:number;high:number;avg:number;last:number}
function blank(capacity=10):Skill{return {capacity,samples:[],due:0,span:0,reviews:0,high:0,avg:0,last:0}}
export function rating(s:Skill|undefined,day:number){
  const n=s?.samples.length??0
  if(!s||!n)return {rank:0,rate:0,n,due:0,risk:0}
  const rate=s.samples.filter(x=>x.ok).length/n
  // Small topics can run out of distinct examples. Only a successful,
  // unassisted recall on a later scheduled day adds evidence in that case.
  const small=n===s.capacity&&n<10
  const base=(n>=10||small&&s.reviews>=3)&&rate>=.9?(s.reviews>=(small?4:2)?5:4):
    (n>=5||small&&s.reviews>=2)&&rate>=.8?3:(n>=3||small&&s.reviews>=1)&&rate>=.6?2:1
  const late=day-s.due
  const risk=late<0?1:late>=Math.max(1,s.span/2)?3:2
  return {rank:Math.max(1,base-(risk===3?1:0)),rate,n,due:s.due,risk}
}
function observe(s:Skill,a:Attempt,ok:boolean,day:number){
  const last=s.samples.find(x=>x.id===a.id)
  const spaced=!!s.due&&day>=s.due
  if(!last||day>last.day||!ok){
    if(last)s.samples.splice(s.samples.indexOf(last),1)
    s.samples.push({id:a.id,ok,day})
    if(s.samples.length>10)s.samples.shift()
  }
  const careful=a.hintUsed||a.confidence==='unsure'
  const slow=s.avg>0&&a.seconds>s.avg*1.8
  const miss=s.samples.filter(x=>!x.ok).length
  if(!ok){
    s.span=1
    s.reviews=0
    s.due=day+(a.confidence==='sure'?0:1)
  }else if(!s.due||spaced&&day>s.last){
    if(spaced&&!careful)s.reviews++
    const factor=(careful?1:slow?1.6:2.3)/(1+miss/s.samples.length)
    s.span=Math.max(1,Math.min(60,Math.round(s.span*factor)))
    s.due=day+s.span
  }else if(careful)s.due=Math.min(s.due,day+1)
  if(a.seconds>0)s.avg=s.avg?s.avg*.8+Math.min(s.avg*3,a.seconds)*.2:a.seconds
  s.last=day
  const rank=rating(s,day).rank
  s.high=Math.max(rank,s.high)
}
const bankIds=new Set(builtIn.filter(q=>q.key!=='pending').map(q=>q.id))
const totals=new Map(ALL_TASKS.map(n=>[n,builtIn.filter(q=>q.taskNumber===n&&bankIds.has(q.id)).length]))
type Quest={fresh?:boolean;text:string;goal:number;count:number;task?:Task;errors?:boolean}
function goals(tasks:Map<Task,Skill>,day:number,errors:number,windows:Map<Task,number[]>,remaining:Map<Task,number>):Quest[]{
  const order=ALL_TASKS.map((_,i)=>ALL_TASKS[(day+i)%26])
  function priority(n:Task){
    const r=rating(tasks.get(n),day)
    return !r.n?1:2*(1-r.rate)+.3*r.risk
  }
  // One of the three goals uses the closest reachable forecast improvement.
  // Limit the daily step to three new cards, even for a longer recovery.
  const near=windowOutlook(windows).gains.find(g=>(remaining.get(g.task)??0)>=g.steps)
  const task=near?.task??order.map(task=>({task,score:priority(task)})).reduce((a,b)=>a.score>=b.score?a:b).task
  return [
    {text:'Разобрать разные задания',goal:tasks.size<4?5:12,count:0},
    near?{text:'№'+task+' · Новые задания с первого раза',task,goal:Math.min(3,near.steps),count:0,fresh:true}:
      {text:'Верно решить №'+task,task,goal:2,count:0},
    errors?{text:'Исправить прежние ошибки',goal:Math.min(3,errors),count:0,errors:true}:
      {text:'Ответить верно без подсказки',goal:3,count:0}
  ]
}
// Rebuild from the same synced attempts on every device. Never count a second
// check of the same card on the same day as a new win.
const cache=new WeakMap<Attempt[],ReturnType<typeof calculate>>()
export function journey(history:Attempt[],today:number){
  const hit=cache.get(history)
  if(hit?.today===today&&hit.length===history.length)return hit
  const game=calculate(history,today)
  cache.set(history,game)
  return game
}
function calculate(history:Attempt[],today:number){
  const tasks=new Map<Task,Skill>(),rules=new Map<string,Skill>()
  const windows=new Map<Task,number[]>(),remaining=new Map(totals)
  const previous=new Map<string,Attempt>(),wrong=new Set<string>(),fixed=new Set<string>()
  const challenges=new Map<string,{block:number;wins:number;seen:Set<string>}>()
  const passed=new Set<number>()
  const solvedTasks=new Set<Task>()
  const weekly=[0,0].map(()=>({checks:0,wins:0,fixes:0,newCards:0,newWins:0,days:new Set<number>(),byTask:new Map<Task,boolean[]>()}))
  let day=-1,quests:Quest[]=[]
  const seen=new Set<string>(),won=new Set<string>()
  const oldErrors=new Set<string>()
  function reset(d:number){
    day=d;seen.clear();won.clear()
    oldErrors.clear()
    for(const id of wrong)oldErrors.add(id)
    quests=goals(tasks,d,oldErrors.size,windows,remaining)
  }
  for(const a of history){
    const d=dayNumber(new Date(a.date))
    if(day!==d)reset(d)
    const week=weekly[Math.floor((today-d)/7)]
    const prev=previous.get(a.id),first=!seen.has(a.id)
    if(!prev){
      addFirstAnswer(windows,a)
      if(bankIds.has(a.id))remaining.set(a.task,(remaining.get(a.task)??0)-1)
    }
    const win=a.correct&&!won.has(a.id)
    const repair=win&&wrong.has(a.id)
    if(win){
      solvedTasks.add(a.task)
      won.add(a.id)
    }
    if(week&&first){
      week.days.add(d)
      if(!prev){week.newCards++;week.newWins+=Number(a.correct)}
      week.checks++
      week.wins+=Number(a.correct)
      const results=week.byTask.get(a.task)??[]
      results.push(a.correct)
      week.byTask.set(a.task,results)
    }
    if(repair){
      fixed.add(a.id)
      if(week)week.fixes++
    }
    if(!a.correct)wrong.add(a.id)
    else wrong.delete(a.id)
    quests.forEach((q,i)=>{
      if(q.count>=q.goal)return
      const qualifies=i===0?first:q.task?win&&a.task===q.task&&(!q.fresh||!prev):q.errors?repair&&oldErrors.has(a.id):win&&!a.hintUsed&&first
      if(qualifies)q.count++
    })
    const state=tasks.get(a.task)??blank()
    observe(state,a,a.correct,d)
    tasks.set(a.task,state)
    for(const tag of new Set(a.tags)){
      const failed=a.mistakes.some(m=>m.tag===tag)
      if(!failed&&a.mistakes.some(m=>m.tag==='outside'))continue
      const skill=rules.get(tag)??blank(supply.get(tag))
      observe(skill,a,!failed,d)
      rules.set(tag,skill)
    }
    if(a.trial){
      const {id,block}=a.trial
      const run=challenges.get(id)??{block,wins:0,seen:new Set<string>()}
      if(blocks[block]?.tasks.includes(a.task)&&!run.seen.has(a.id)){
        run.seen.add(a.id)
        run.wins+=Number(a.correct)
        challenges.set(id,run)
        if(run.seen.size===blocks[block].tasks.length*(block===4?1:2)&&run.wins>=target(block))passed.add(block)
      }
    }
    previous.set(a.id,a);seen.add(a.id)
  }
  if(day!==today)reset(today)
  return {length:history.length,tasks,rules,quests,weekly,passed,solvedTasks,fixes:fixed.size,today}
}
// Only a live answer can earn a calendar mark. Never infer it on import or reload.
export function recordGoalCompletion(history:Attempt[],a:Attempt){
  const today=dayNumber(new Date(a.date))
  if(journey(history,today).quests.every(q=>q.count===q.goal))return a
  return journey([...history,a],today).quests.every(q=>q.count===q.goal)?{...a,goalsWon:true as const}:a
}
export type Journey=ReturnType<typeof journey>
export function report(history:Attempt[],game:Journey){
  const points=forecast(history)
  const scores=[0,7].map(n=>points.findLast(p=>p.day<=game.today-n)?.secondary)
  const rate=(a:boolean[])=>a.filter(Boolean).length/a.length
  const [current,previous]=game.weekly
  const gain=[...current.byTask].flatMap(([task,row])=>{
    const old=previous.byTask.get(task)
    if(!old||old.length<2||row.length<2)return []
    const delta=Math.round(100*(rate(row)-rate(old)))
    return delta>0?[{task,delta}]:[]
  }).sort((a,b)=>b.delta-a.delta)[0]
  const pending=new Map<Task,Set<string>>()
  for(const a of history){
    const age=game.today-dayNumber(new Date(a.date))
    if(age<0||age>=7)continue
    const set=pending.get(a.task)??new Set<string>()
    if(a.correct)set.delete(a.id)
    else set.add(a.id)
    pending.set(a.task,set)
  }
  const focus=[...pending].filter(([,ids])=>ids.size).sort((a,b)=>b[1].size-a[1].size)[0]
  return {scores,gain,focus}
}
