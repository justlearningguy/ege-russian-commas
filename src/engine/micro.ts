import {paperPool,paperReview,passageLength} from './paper.ts'
import {titles,type Attempt,type Exercise,type Task} from './model.ts'
import type {Memory} from './pronouns.ts'
export const microLabel='Быстрые задания'
export const microTasks:Task[]=[8,9,10,11,12,13,14,15,22]
export const fragmentTopic=(task:Task)=>'№'+task+' · '+titles[task]
export const microSuffix='.quick'
export const fragments=paperPool.flatMap(q=>{
  if(!microTasks.includes(q.taskNumber)||q.taskNumber===15&&(!q.paper?.body||passageLength(q)||q.paper.body.length>500))return []
  const p=q.paper!
  const length=q.taskNumber===15?p.body!.match(/\(\d\)/g)!.length:p.left?.length??p.opts!.length
  return Array.from({length},(_,i)=>({id:q.id+'-'+i,q,i}))
})
export type Micro={topic:string;micro:true;id:string;task:Task;prompt:string;quote:string;options:string[];answer:string;reason:string;pick?:string;checked:boolean;letters?:string;draft?:string;revealed?:boolean}
function shuffle<T>(items:T[]){
  for(let i=items.length-1;i>0;i--){
    const j=Math.floor(Math.random()*(i+1))
    ;[items[i],items[j]]=[items[j],items[i]]
  }
  return items
}
export function fragment(q:Exercise,i:number):Micro{
  const p=q.paper!,task=q.taskNumber,key=p.keys[0]
  const r=paperReview(q,'')[i]
  let prompt='',quote='',options:string[]=[],answer='',reason=r.note
  if(task===8||task===22){
    const choices=task===8?p.left!:p.opts!
    prompt=task===8?'Какая ошибка допущена?':'Какой приём использован?'
    quote=task===8?p.opts![+key[i]-1]:p.left![i]
    answer=task===8?choices[i]:choices[+key[i]-1]
    options=shuffle([answer,...shuffle([...new Set(choices.filter(x=>x!==answer))]).slice(0,3)])
  }else if(task===15){
    prompt='Что пишется на месте пропуска?'
    answer=key.includes(String(i+1))===p.ask.includes('НН')?'НН':'Н'
    options=['Н','НН']
    quote=p.body!.replace(/\((\d)\)/g,(_,d)=>+d===i+1?'§…§':key.includes(d)===p.ask.includes('НН')?'нн':'н')
    reason=r.quote.replaceAll('§','')+' — '+r.note
  }else{
    quote=p.opts![i]
    prompt=task===13?'Как раскрыть скобки?':task===14?'Все выделенные слова пишутся '+(p.ask.includes('ДЕФИС')?'через дефис':p.ask.includes('СЛИТНО')?'слитно' :'раздельно')+'?':'На месте всех пропусков одна и та же буква?'
    options=task===13?['Слитно','Раздельно']:['Да','Нет']
    answer=options[task===13?Number(key.includes(String(i+1))!==p.ask.includes('СЛИТНО')):Number(!key.includes(String(i+1)))]
    reason=[r.quote.replaceAll('§',''),r.note,...(r.notes??[])].join('\n')
  }
  return {topic:microLabel,micro:true,id:q.id+'-'+i,task,prompt,quote,options,answer,reason,checked:false,letters:p.fill?.[i]}
}
export function quickPick(memory:Memory,day:number,pool:Exercise[],history:Attempt[],manual=false){
  const allowed=new Set(pool.map(q=>q.id))
  const previous=new Set(memory.previous)
  const done=new Map(history.map(a=>[a.id,a.correct]))
  const missed=new Set(history.slice(-12).filter(a=>!a.correct).map(a=>a.task))
  let best=-Infinity, choice:typeof fragments[number]|undefined
  for(const f of fragments){
    const row=memory.schedule[f.id]
    if(!allowed.has(f.q.id)||!manual&&row&&row.due>day)continue
    const score=(row?row.level<0?8:row.due<=day?5:-5:0)+(missed.has(f.q.taskNumber)?1:0)
      +(done.get(f.q.id)===false?1:0)-(previous.has(f.id)?20:0)+3*Math.random()
    if(score>best){choice=f;best=score}
  }
  return choice&&fragment(choice.q,choice.i)
}
export function quickGap(h:Attempt[]){
  const sample=h.filter(a=>microTasks.includes(a.task)).slice(-20)
  return 8+Math.floor(sample.filter(a=>a.correct&&!a.hintUsed).length*.8)
}

// A new mini topic may only be eligible after 12–29 cards. A shorter blitz
// interval must not keep resetting that counter before the topic gets a turn.
export function quickTurn(history:Attempt[],distance:number,recent:string[],miniEnabled:boolean,miniReady:boolean){
  if(distance<8)return false
  const gap=quickGap(history)
  const since=recent.indexOf(microLabel)
  if(miniEnabled&&since>=0&&since<Math.floor(gap/5))return !miniReady&&distance>=30
  return miniReady||distance>=gap
}
