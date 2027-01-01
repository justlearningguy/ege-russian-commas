// Local research only. One replay per pupil. Input: main attempts with canonical
// id, uid, task, date (ms), day (local calendar ordinal), score in exam points.
// Mark excluded keys, exposed examples and unreliable scores as invalid.
// help = true / false / undefined; fullSet = true only for a five-word task 4.
// Optional fields: format, passage (shared text key), formula, version.
// Never log replay rows: they retain grouping fields supplied by the caller.
const mean = xs => xs.reduce((a,b)=>a+b,0)/xs.length
const maximum = task => task===8 || task===22 ? 2 : 1
const binary = p => [1-p,p]
const rate = rows => mean(rows.map(x=>x.score))
const stage = n => n<5 ? 0 : n<20 ? 1 : 2

function probabilities(rows,max,prior=0,weight=()=>1){
  const counts=Array(max+1).fill(prior)
  for(const x of rows)counts[x.score]+=weight(x)
  const total=counts.reduce((a,b)=>a+b)
  return total ? counts.map(n=>n/total) : null
}

function predict(x,past,fixed,clock){
  const max=maximum(x.task)
  const task=past.filter(y=>y.task===x.task)
  const window=task.slice(-10)
  const passes=window.length>0 && window.reduce((s,y)=>s+y.score,0)*5>=4*window.length*max
  const threshold=passes && window.length>=5 ? max : 0
  const historical={
    none:null,
    tenths:window.filter(y=>y.score===max).length*max/10,
    '1/10':passes ? max : 0,
    '5/10':threshold
  }[x.formula]??null
  const age=y=>clock==='day' ? x.day-y.day : (x.date-y.date)/86400000
  // A closed-day snapshot includes the 90 complete days preceding today.
  const inWindow=y=>x.day-y.day<=(clock==='day'?90:89)
  const recentTask=task.filter(inWindow)
  const models={
    threshold:Array.from({length:max+1},(_,i)=>Number(i===threshold)),
    share10:probabilities(window,max),
    shareAll:probabilities(task,max),
    smoothAll:probabilities(task,max,1),
    site:probabilities(recentTask,max,1)
  }
  for(const size of [5,10,20])models['smooth'+size]=probabilities(task.slice(-size),max,1)
  for(const half of [3,7])models['decay'+half]=probabilities(task,max,1,y=>2**(-age(y)/half))
  if(max===1 && x.task!==4){
    const singles=past.filter(y=>maximum(y.task)===1 && y.task!==4)
    const base=singles.length ? rate(singles) : 0.5
    const recent=singles.filter(inWindow)
    const shrink=(rows,p,k)=>binary((rows.reduce((s,y)=>s+y.score,0)+k*p)/(rows.length+k))
    const format=singles.filter(y=>y.format===x.format)
    // Pool outcomes from the same experience band in each format and task.
    // This permits deterioration as well as improvement.
    const peers=singles.filter(y=>y.taskStage===stage(task.length) && y.formatStage===stage(format.length))
    const byExperience=shrink(peers,base,5)[1]
    models.fixed=fixed
    models.personal=binary(base)
    models.recent=singles.length ? binary(rate(singles.slice(-5))) : null
    models.shrink10=shrink(window,base,10)
    models.site=shrink(recentTask,recent.length ? rate(recent) : 0.5,5)
    models.experience=shrink(task.filter(y=>y.taskStage===stage(task.length)),byExperience,5)
    x.formatStage=stage(format.length)
  }
  return {models,historical,prior:task.length,taskStage:stage(task.length)}
}

// fromDay inclusive, untilDay exclusive. Supply a fixed boundary chosen before
// the evaluation period. "include" filters training AND evaluation after firsts.
export function replay(history,{fromDay,untilDay=Infinity,clock='day',minimum=0,
    help='exclude',include=()=>true}={}){
  if(!['exclude','confirmed','zero'].includes(help))throw Error('Invalid assistance filter')
  if(!Number.isInteger(fromDay)||!['day','answer'].includes(clock))throw Error('Invalid evaluation boundary')
  const cards=new Set(),uids=new Set(),rows=[]
  for(const raw of history.slice().sort((a,b)=>a.date-b.date)){
    if(!raw.id||!raw.uid||!Number.isFinite(raw.date)||!Number.isInteger(raw.day))throw Error('Invalid event')
    if(uids.has(raw.uid))continue
    uids.add(raw.uid)
    if(cards.has(raw.id))continue
    cards.add(raw.id)
    if(raw.invalid||raw.day>=untilDay||!include(raw)||raw.task===4&&!raw.fullSet)continue
    if(help==='confirmed'&&raw.help!==false || raw.help===true&&help!=='zero')continue
    const score=raw.help===true ? 0 : raw.score
    if(!Number.isInteger(raw.task)||raw.task<1||raw.task>26||
      !Number.isInteger(score)||score<0||score>maximum(raw.task))throw Error('Invalid task or score')
    rows.push({...raw,score})
  }
  const base=rows.filter(x=>x.day<fromDay&&maximum(x.task)===1&&x.task!==4)
  const fixed=base.length ? binary(rate(base)) : null
  const past=[],result=[]
  const time=x=>clock==='day' ? x.day : x.date
  for(const x of rows){
    while(past.length<rows.length && time(rows[past.length])<time(x))past.push(rows[past.length])
    const prediction=predict(x,past,fixed,clock)
    x.taskStage=prediction.taskStage
    if(x.day>=fromDay && prediction.prior>=minimum)result.push({...x,...prediction})
  }
  return result
}

function scores(x,model){
  const probabilities=x.models[model]
  const expected=probabilities.reduce((s,p,i)=>s+p*i,0)
  const bias=expected-x.score
  const brier=probabilities.length===2 ? bias**2 :
    probabilities.reduce((s,p,i)=>s+(p-Number(x.score===i))**2,0)
  return {brier,mae:Math.abs(bias),bias,predicted:expected,actual:x.score}
}
const metricsKeys=['brier','mae','bias','predicted','actual']
function average(rows,weight=()=>1){
  const total=rows.reduce((s,x)=>s+weight(x),0)
  return Object.fromEntries(metricsKeys.map(k=>[k,rows.reduce((s,x)=>s+x[k]*weight(x),0)/total]))
}

// A missing prediction is not a zero. Restrict all models to their common
// cohort with paired() before calling metrics for a multi-model table.
export function paired(rows,models){
  return rows.filter(x=>models.every(m=>x.models[m]))
}

export function metrics(rows,model,by){
  if(!rows.length)return null
  if(rows.some(x=>!x.models[model]))throw Error('Missing model prediction')
  const groups=by ? [...Map.groupBy(rows,x=>x[by]??x).values()] : [rows]
  const result=average(groups.map(xs=>average(xs.map(x=>scores(x,model)))))
  if(rows.every(x=>maximum(x.task)===1)){
    const bins=Array.from({length:5},()=>[])
    for(const group of groups){
      for(const x of group)bins[Math.min(4,Math.floor(x.models[model][1]*5))]
        .push({...scores(x,model),weight:1/group.length})
    }
    result.calibration=bins.map(xs=>xs.length ? {n:xs.length,...average(xs,x=>x.weight)} : null)
  }
  return {n:rows.length,...result}
}

// Paired percentile bootstrap on pupils, not answers. The reported interval
// concerns the difference in Brier (candidate minus reference).
function interval(differences){
  const n=differences.length
  if(n<2)return null
  let seed=42
  const samples=Array.from({length:2000},()=>{
    let sum=0
    for(let i=0;i<n;i++){
      seed=(1664525*seed+1013904223)>>>0
      sum+=differences[Math.floor(n*seed/2**32)]
    }
    return sum/n
  }).sort((a,b)=>a-b)
  return [samples[49],samples[1949]]
}

export function compare(profiles,candidate,reference){
  const data=profiles.map(rows=>paired(rows,[candidate,reference])).filter(rows=>rows.length)
  if(!data.length)return null
  const summary=(groups,by)=>{
    const a=groups.map(rows=>metrics(rows,candidate,by))
    const b=groups.map(rows=>metrics(rows,reference,by))
    return {candidate:average(a),reference:average(b)}
  }
  const delta=data.map(rows=>metrics(rows,candidate).brier-metrics(rows,reference).brier)
  return {nProfiles:data.length,n:data.flat().length,students:summary(data),
    attempts:summary([data.flat()]),tasks:summary(data,'task'),
    days:summary(data,'day'),passages:summary(data,'passage'),interval:interval(delta)}
}

// Optional pre-period strata. Never derive a group from the evaluation period.
// Require ten eligible binary tasks for a starting level. Regular attendance
// means at least four active days during the seven days preceding the cutoff.
export function stratum(history,{fromDay,...options}){
  const rows=replay(history,{...options,fromDay:Number.MIN_SAFE_INTEGER,minimum:0,untilDay:fromDay})
  const binary=rows.filter(x=>maximum(x.task)===1 && x.task!==4)
  const active=new Set(rows.filter(x=>x.day>=fromDay-7).map(x=>x.day)).size
  return {level:binary.length<10 ? 'unknown' : rate(binary)>=0.8 ? 'high' : rate(binary)>=0.5 ? 'middle' : 'low',
    regularity:!rows.length ? 'unknown' : active>=4 ? 'regular' : 'infrequent'}
}
