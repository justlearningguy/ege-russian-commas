// Offline, operator-led study. Never imported by the application.
import {createHash,randomInt} from 'node:crypto'
import {builtIn} from '../src/engine/storage.ts'
import {autoDeck,passageKey} from '../src/engine/sharedFeed.ts'
import {formatFor} from '../src/engine/provenance.ts'
import {compare} from '../src/engine/training.ts'

const day=86400000
const fingerprint=bank=>createHash('sha256').update(JSON.stringify(bank)).digest('hex')
const material=q=>passageKey(q)||q.paper?.body?.trim()||q.sentence?.trim()||q.choices?.join('\n')||q.id
const unique=xs=>[...new Set(xs)]
const mean=xs=>xs.length?xs.reduce((a,b)=>a+b,0)/xs.length:null

// Contrast pairs and shared prerequisites from adaptive.ts, including indirect links.
const related=[
  ['intro','false','p1-intro'],['single','ssp','shared','junction','double','p1-conj'],
  ['gerund','participial'],['p15-one','p15-two'],['p13-apart','p13-joined'],
  ['p14-apart','p14-joined','p14-dash'],['p22-метафора','p22-метонимия'],
  ['p22-анафора','p22-эпифора'],['p22-гипербола','p22-литота'],
  ['relative','sub'],['p8-case','p1-prep'],['pair-adjective','pair-noun','pair-verb']
]
function components(bank,links){
  const parent=new Map()
  function root(x){
    if(!parent.has(x))return x
    const r=root(parent.get(x))
    parent.set(x,r)
    return r
  }
  function join([first,...rest]){
    for(const tag of rest)if(root(tag)!==root(first))parent.set(root(tag),root(first))
  }
  for(const link of [...related,...links])join(link)
  for(const q of bank)join(['text:'+material(q),...q.ruleTags])
  return Map.groupBy(bank,q=>root('text:'+material(q)))
}

function stratum(q){
  const size=[q.paper?.body??q.sentence,...(q.paper?.opts??q.choices??[])].join(' ').length
  return [q.taskNumber,formatFor(q),q.source,Math.floor(Math.log2(1+size))].join('/')
}

export function createStudy({bank=builtIn,seed=randomInt(2**32),seen=[],links=[]}={}){
  const byId=new Map(bank.map(q=>[q.id,q]))
  if(bank.length!==byId.size||seen.some(id=>!byId.has(id)))throw Error('Проверьте ID банка и показов')
  const known=new Set(seen.map(id=>material(byId.get(id))))
  const rank=x=>createHash('sha256').update(JSON.stringify([seed,x])).digest('hex')
  const order=(a,b)=>rank(a.id).localeCompare(rank(b.id))
  const candidates=[]
  for(const [component,items] of components(bank,links)){
    const fresh=items.filter(q=>q.ruleTags.length&&q.key!=='pending'&&!known.has(material(q)))
    const buckets=Map.groupBy(fresh,q=>JSON.stringify([stratum(q),unique(q.ruleTags).sort()]))
    for(const bucket of buckets.values()){
      const cards=[...Map.groupBy(bucket,material).values()].map(xs=>xs[0]).sort(order)
      if(cards.length<3)continue
      candidates.push({component,items,cards,id:cards[0].id,stratum:stratum(cards[0])})
    }
  }
  const groups=[],used=new Set()
  for(const choices of Map.groupBy(candidates,c=>c.stratum).values()){
    choices.sort((a,b)=>b.cards.length-a.cards.length||order(a,b))
    for(const left of choices){
      if(used.has(left.component))continue
      const right=choices.find(c=>c.component!==left.component&&!used.has(c.component))
      if(!right)continue
      const pair=groups.length/2
      const count=Math.min(left.cards.length,right.cards.length)
      const flip=parseInt(rank(['arm',pair])[0],16)%2
      for(const [i,c] of [left,right].entries()){
        used.add(c.component)
        const [entry,control,...train]=c.cards.slice(0,count).map(q=>q.id)
        groups.push({pair,arm:i===flip?'old':'new',entry,control,train,stratum:c.stratum,
          tags:unique(c.items.flatMap(q=>q.ruleTags)),targets:unique(c.cards[0].ruleTags),
          members:c.items.map(q=>q.id)})
      }
    }
  }
  if(!groups.length)throw Error('Недостаточно сопоставимых независимых групп')
  return {seed,algorithm:'balanced-v4',bank:fingerprint(bank),groups,stage:'entry',events:[]}
}

function summarize(rows){
  const eligible=rows.filter(x=>x.score!==null)
  const paired=eligible.filter(x=>x.base!==null)
  const failed=paired.filter(x=>!x.base)
  const logs=rows.flatMap(x=>x.events)
  const familiar=logs.filter(x=>x.familiar&&x.attempt&&!x.help)
  return {
    planned:rows.length,checked:eligible.length,unchecked:rows.length-eligible.length,
    coverage:eligible.length/rows.length,uncoveredShare:1-eligible.length/rows.length,
    rate:mean(eligible.map(x=>x.score)),baseline:mean(paired.map(x=>x.base)),
    gain:mean(paired.map(x=>x.score-x.base)),
    returned:failed.filter(x=>!x.score).length,previousErrors:failed.length,
    interrupted:rows.filter(x=>x.contacts.length).length,
    controlUnknown:rows.filter(x=>x.unknown).length,controlHelp:rows.filter(x=>x.help).length,
    unknown:logs.filter(x=>x.unknown).length,help:logs.filter(x=>x.help).length,
    familiar:{n:familiar.length,rate:mean(familiar.map(x=>Number(x.attempt.correct)))},
    seconds:logs.filter(x=>x.stage==='train').reduce((sum,x)=>sum+(x.attempt?.seconds??x.seconds??0),0),
    details:rows.map(({events,...detail})=>detail)
  }
}

export function study(state,bank=builtIn){
  if(fingerprint(bank)!==state.bank)throw Error('Изменился банк. Нужна исходная версия')
  const {events,groups,algorithm='transfer-v3'}=state
  if(!['transfer-v3','balanced-v4'].includes(algorithm))throw Error('Неизвестный алгоритм исследования')
  const byId=new Map(bank.map(q=>[q.id,q]))
  const pending=()=>events.find(x=>x.open)
  const groupOf=id=>groups.find(g=>g.members.includes(id))
  function checkTime(date){
    if(!Number.isSafeInteger(date)||events.some(e=>e.date>date))throw Error('Нарушен порядок событий')
  }
  function contact(id,date=Date.now()){
    checkTime(date)
    if(!byId.has(id))throw Error('Неизвестное задание')
    const open=pending()
    if(open&&groupOf(open.id)===groupOf(id))open.interrupted=true
    events.push({id,date,stage:'contact'})
  }
  function row(g){
    const logs=events.filter(e=>g.members.includes(e.id))
    const entry=logs.find(x=>x.stage==='entry')
    const control=logs.find(x=>x.stage==='control')
    const practice=logs.findLast(x=>x.stage==='train'&&x.attempt)
    const contacts=practice?logs.slice(logs.indexOf(practice)+1).filter(x=>x!==control&&
      x.date>=practice.date&&(!control||x.date<=control.date)):[]
    const delay=control&&practice?(control.shown-practice.date)/day:null
    const valid=x=>x?.attempt&&!x.help&&!x.familiar&&!x.interrupted
    const base=valid(entry)?Number(entry.attempt.correct):null
    const score=valid(control)&&delay>=7&&control.date-practice.date<=14*day&&!contacts.length
      ?Number(control.attempt.correct):null
    return {pair:g.pair,targets:g.targets,events:logs,base,score,contacts:contacts.map(x=>x.date),
      help:control?.help,unknown:control?.unknown,delay,end:practice?.date,shown:control?.shown}
  }
  function show(arm,date=Date.now()){
    checkTime(date)
    const open=pending()
    if(open){
      if(open.arm!==arm)throw Error('Осталось открытое задание')
      return {...byId.get(open.id),choice:open.choice}
    }
    const selected=groups.filter(g=>g.arm===arm)
    if(!selected.length)throw Error('Неизвестная группа')
    const stage=state.stage
    let q
    if(stage==='train'){
      const pool=selected.flatMap(g=>g.train.map(id=>byId.get(id)))
      const history=events.filter(x=>x.arm===arm&&x.stage==='train'&&x.attempt).map(x=>x.attempt)
      const exposed=new Set(events.filter(x=>x.stage==='contact'||x.skipped).map(x=>x.id))
      q=autoDeck(pool,{history,saved:[]},date,{legacy:arm==='old',v3:algorithm==='transfer-v3',exposed})[0]
    }else{
      const g=selected.find(g=>{
        if(events.some(e=>e.stage===stage&&e.id===g[stage]))return false
        if(stage==='entry')return true
        const days=(date-row(g).end)/day
        return days>=7&&days<=14
      })
      if(g)q=byId.get(g[stage])
    }
    if(!q)return null
    const familiar=events.some(x=>material(byId.get(x.id))===material(q))
    events.push({id:q.id,stage,arm,shown:date,date,open:true,choice:q.choice,familiar})
    return q
  }
  function finish(date,seconds){
    checkTime(date)
    const e=pending()
    if(!e||!Number.isFinite(seconds)||seconds<0)throw Error('Проверьте открытое задание и активное время')
    Object.assign(e,{date,open:false})
    return e
  }
  function skip(date=Date.now(),seconds=0){
    Object.assign(finish(date,seconds),{skipped:true,seconds})
  }
  function answer({slots=[],draft='',help,unknown,seconds},date=Date.now()){
    if(typeof help!=='boolean'||typeof unknown!=='boolean'||!pending())throw Error('Укажите помощь и «Не знаю» для текущего задания')
    const q=byId.get(pending().id)
    const result=unknown?{correct:false,mistakes:[]}:compare(q,slots,draft)
    const e=finish(date,seconds)
    const attempt={uid:String(events.indexOf(e)),date,id:q.id,task:q.taskNumber,tags:q.ruleTags,
      mistakes:result.mistakes,correct:result.correct,hintUsed:help,seconds}
    Object.assign(e,{help,unknown,attempt})
    return attempt.correct
  }
  function advance(){
    if(pending()||state.stage==='control')throw Error('Нельзя сменить этап')
    state.stage=state.stage==='entry'?'train':'control'
  }
  function report(){
    const rows=arm=>groups.filter(g=>g.arm===arm).map(row)
    const old=summarize(rows('old')),current=summarize(rows('new'))
    const timeMatched=Math.min(old.seconds,current.seconds)>0&&
      Math.max(old.seconds,current.seconds)<=1.1*Math.min(old.seconds,current.seconds)
    const changes=[]
    for(const a of old.details){
      const b=current.details.find(x=>x.pair===a.pair)
      if([a.base,b.base,a.score,b.score].includes(null)||Math.abs(a.delay-b.delay)>1)continue
      changes.push((b.score-b.base)-(a.score-a.base))
    }
    const enough=changes.length/old.planned>=.8&&current.coverage>=old.coverage-.05
    return {old,new:current,timeMatched,pairs:changes.length,delta:timeMatched&&enough?mean(changes):null}
  }
  return {state,show,answer,skip,advance,contact,report}
}
