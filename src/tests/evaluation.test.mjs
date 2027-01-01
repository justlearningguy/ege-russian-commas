import test from 'node:test'
import assert from 'node:assert/strict'
import * as evaluation from '../../scripts/evaluation.mjs'

function row(day,score,task=1,extra={}){
  return {day,date:day*86400000,id:String(day),uid:String(day),score,task,...extra}
}
function series(scores,task){
  return scores.map((x,i)=>row(i+1,x,task))
}
const replay=(rows,options)=>evaluation.replay(rows,{fromDay:1,...options})
const close=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-10,actual+' != '+expected)

test('Replay takes the first card before filtering, isolates assistance and never promotes repeats',()=>{
  const history=[row(1,1,1,{help:true}),row(2,1,1,{id:'1'}),row(3,1,1,{invalid:true}),
    row(4,1,1,{id:'3'}),row(5,1,4),row(6,1,4,{fullSet:true}),row(7,0),row(7,0)]
  assert.deepEqual(replay(history.reverse()).map(x=>x.score),[1,0])
  assert.deepEqual(replay(history,{help:'zero'}).map(x=>x.score),[0,1,0])
  assert.equal(replay(history,{help:'confirmed'}).length,0)
  assert.deepEqual(replay([row(1,1,5,{help:false})],{help:'confirmed'}).map(x=>x.score),[1])
})

test('Closed days, ties and frozen reference do not leak same-day or future answers',()=>{
  const history=[row(1,0),row(2,1),row(2,1,1,{date:2*86400000+1,id:'3',uid:'3'}),
    row(2,0,1,{date:2*86400000+1,id:'4',uid:'4'})]
  const opts={fromDay:2}
  assert.deepEqual(replay(history,opts).map(x=>x.models.personal[1]),[0,0,0])
  const online=replay(history,{...opts,clock:'answer'})
  assert.deepEqual(online.map(x=>x.models.personal[1]),[0,0.5,0.5])
  assert.deepEqual(online.map(x=>x.models.fixed[1]),[0,0,0])
  assert.deepEqual(replay(history,{...opts,untilDay:2}),[])
})

test('Legacy thresholds, partial points, ten-card eviction and sample minimum',()=>{
  const multi=replay(series([2,2,2,1,1,2],8))
  assert.deepEqual(multi[4].models.threshold,[1,0,0])
  assert.deepEqual(multi[5].models.threshold,[0,0,1])
  assert.deepEqual(multi[5].models.share10,[0,2/5,3/5])
  assert.deepEqual(multi[5].models.site,[1/8,3/8,4/8])
  assert.deepEqual(replay(series([0,0,0,1,1,1,1,1,1,1,1,1])).at(-1).models.threshold,[0,1])
  assert.equal(replay(series([1,1,1,1,1]),{minimum:5}).length,0)
  assert.equal(replay(series([1,1,1,1,1,0]),{minimum:5})[0].models.threshold[1],1)
})

test('90-day shrinkage excludes single-word drills, full sets and two-point tasks from personal baseline',()=>{
  const history=[row(1,1),row(2,0),row(3,1,2),row(4,2,8),row(5,1,4,{fullSet:true}),row(92,1)]
  const p=replay(history).at(-1).models
  close(p.site[1],2.5/6)
  close(p.personal[1],2/3)
  close(p.smooth5[1],0.5)
  const long=replay(series([0,0,1,1,1,1,1,1,1,1,1,1,1])).at(-1).models
  close(long.site[1],10/12)
  close(long.share10[1],1)
  close(long.smooth20[1],11/14)
  close(long.smooth5[1],6/7)
  close(long.shrink10[1],(10+10*10/12)/20)
})

test('Half-life, recent performance and experience use only observed past',()=>{
  const history=[row(1,1),row(4,0),row(5,0),row(6,0),row(7,0),row(8,0),row(9,0),row(50,0)]
  const p=replay(history)
  close(p[1].models.decay3[1],1.5/2.5)
  close(p.at(-1).models.recent[1],0)
  assert.ok(p.at(-1).models.experience[1]<p.at(-1).models.personal[1])
})

test('Binary and multiclass Brier, point bias, empty data and calibration',()=>{
  const rows=replay(series([2,1,0,2],22),{fromDay:4})
  const m=evaluation.metrics(rows,'site')
  close(m.brier,2/3)
  close(m.mae,1)
  close(m.bias,-1)
  assert.equal(evaluation.metrics([],'site'),null)
  const observations=replay(series([1,1,1,1,1,0]),{fromDay:6})
  const summary=evaluation.metrics(observations,'threshold')
  assert.equal(summary.brier,1)
  assert.equal(summary.calibration.at(-1).actual,0)
  assert.equal(summary.calibration.at(-1).predicted,1)
})

test('Reweight by task, passage and day inside each profile, then give equal weight to profiles',()=>{
  const first=replay([row(1,0,1,{passage:0}),row(1,0,1,{passage:0,id:'b',uid:'b'}),row(2,1,2)])
  const second=replay([row(1,1)])
  for(const by of ['task','day','passage'])close(evaluation.metrics(first,'threshold',by).brier,0.5)
  const summary=evaluation.compare([first,second,[]],'site','threshold')
  close(summary.students.reference.brier,2/3)
  close(summary.attempts.reference.brier,0.5)
  close(summary.tasks.reference.brier,0.75)
  assert.equal(summary.nProfiles,2)
  assert.equal(evaluation.compare([first],'site','threshold').interval,null)
  assert.deepEqual(summary.interval,evaluation.compare([first,second],'site','threshold').interval)
  assert.ok(summary.interval[0]<summary.interval[1])
})

test('Optional historical periods are evaluated without borrowing modern partial credit',()=>{
  const history=series([1,1,1,1,1,2],8)
  for(const [formula,expected] of [['tenths',0],['1/10',0],['5/10',0],['none',null]]){
    const p=replay(history.map(x=>({...x,formula})))[1]
    assert.equal(p.historical,expected)
  }
  assert.equal(replay(series([2,2,2,2,1,2],8).map(x=>({...x,formula:'tenths'}))).at(-1).historical,0.8)
  assert.equal(replay([row(1,1),row(2,0,1,{formula:'1/10'})]).at(-1).historical,1)
})

test('Profile groups use pre-period activity, independent of later success or gaps',()=>{
  const early=series([1,1,1,1,1,1,1,1,0,0])
  const baseline={fromDay:11}
  assert.deepEqual(evaluation.stratum(early,baseline),{level:'high',regularity:'regular'})
  assert.deepEqual(evaluation.stratum([...early,row(40,0)],baseline),{level:'high',regularity:'regular'})
  assert.deepEqual(evaluation.stratum([],baseline),{level:'unknown',regularity:'unknown'})
})

test('Raw proportions abstain without data, comparisons take the intersection, invalid outcomes rejected',()=>{
  const rows=replay(series([1,0,0]))
  assert.equal(evaluation.paired(rows,['threshold','share10']).length,2)
  assert.equal(evaluation.compare([rows],'fixed','personal'),null)
  assert.throws(()=>evaluation.metrics(rows,'fixed'))
  assert.throws(()=>replay([row(1,2)]))
  assert.throws(()=>replay([row(1,1)],{clock:'future'}))
  assert.throws(()=>replay([row(1,1)],{help:'maybe'}))
})

test('Weighting by day also reweights calibration within a populated bin',()=>{
  const rows=replay([row(1,0),row(1,0,1,{id:'x',uid:'x'}),row(2,1)])
  close(evaluation.metrics(rows,'threshold','day').calibration[0].actual,0.5)
  close(evaluation.metrics(rows,'threshold').calibration[0].actual,1/3)
})
