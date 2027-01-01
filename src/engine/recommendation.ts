import {diversity} from './diversity.ts'
import {difficultyFit} from './practice.ts'
import {retention,established,distinguish} from './adaptive.ts'
import {passageId} from './paper.ts'
import {learning,load,topics,positionTopics} from './learning.ts'
import {dayNumber} from './activity.ts'

// Reproducible Gumbel noise gives close alternatives a weighted chance.
function draw(key:string){
  let x=2166136261
  for(let i=0;i<key.length;i++)x=Math.imul(x^key.charCodeAt(i),16777619)
  x=Math.imul(x^(x>>>16),0x45d9f3b)
  return Math.min(3,-Math.log(-Math.log(((x>>>0)+1)/4294967297)))
}
import type { Slide } from './feed.ts'
import { dueWords, pendingRetries } from './repetition.ts'
import { ALL_TASKS, type Attempt, type Exercise } from './model.ts'

export const accuracy = (a: Attempt[]) => (a.length ? a.filter((x) => x.correct).length / a.length : 0)
export const streak = (a: Attempt[], correct = true) =>
  a.length - 1 - a.findLastIndex((x) => x.correct !== correct)

export interface Reason {
  tag: string
  kind: 'repair' | 'new' | 'review' | 'practice'
  wins: number
  target: number
}

// Count a successful gap for the relevant rule even if another rule was missed.
// Repeating the same example cannot earn several independent successes.
function skills(history: Attempt[], now: number) {
  const samples = new Map<string, { id: string; failed: boolean; date: number; index: number }[]>()
  history.forEach((a, index) => {
    for (const tag of new Set(a.tags)) {
      const failed = a.mistakes.some(m => m.tag === tag)
      if (!failed && (a.hintUsed||a.confidence==='unsure')) continue
      if (!failed && a.mistakes.some(m => m.tag === 'outside')) continue
      const rows = samples.get(tag) ?? []
      // Do not let many immediate retries of one card evict the original error.
      const previous = rows.at(-1)
      if (!failed && previous?.id === a.id && !previous.failed) rows.pop()
      rows.push({id:a.id, failed, date:a.date, index})
      if (rows.length > 12) rows.shift()
      samples.set(tag,rows)
    }
  })
  const states = new Map<string, {wins:number; target:number; weak:boolean; priority:number; due:number}>()
  for (const [tag, rows] of samples) {
    const last = rows.at(-1)!
    const failures = rows.filter(r => r.failed).length
    const wins = new Set(rows.slice(rows.findLastIndex(r => r.failed)+1).map(r => r.id)).size
    const target = Math.min(5, 2 + failures)
    const gap = history.length - 1 - last.index
    const days = Math.max(0, now - last.date) / 86400000
    const due = (days + gap / 8) / (wins < 3 ? 1 : wins < 5 ? 3 : wins < 8 ? 7 : 14)
    const priority = 4 * failures / rows.length + (target - wins) + Math.min(5, gap) + Math.min(3, days)
    states.set(tag,{wins,target,weak:failures > 0 && wins < target,priority,due})
  }
  return states
}

// Compare active time only within one exam number. A single long interruption
// is capped, and repeat attempts never replace the first result.
export const typicalSeconds = {1:60,2:90,3:100,8:150,9:50,10:50,11:45,12:50,13:50,14:55,15:45,22:120,23:150,24:140,25:85,26:95,4:6,5:50,6:30,7:30,16:65,17:30,18:25,19:30,20:40,21:80}
function difficulty(history: Attempt[]) {
  type Sample = { failed:boolean; first:boolean; seconds:number; task:Attempt['task'] }
  const groups = new Map<string | number, Sample[]>()
  const seen = new Set<string>()
  const tried = new Map<number,number>()
  function add(key:string | number, row:Sample) {
    const group = groups.get(key) ?? []
    group.push(row)
    groups.set(key,group)
  }
  for (const a of history) {
    const row = {failed:!a.correct, first:!seen.has(a.id), seconds:a.seconds, task:a.task}
    tried.set(a.task, (tried.get(a.task) ?? 0) + 1)
    seen.add(a.id)
    add(a.task,row)
    for (const tag of new Set(a.tags)) {
      const failed = a.mistakes.some(m => m.tag === tag)
      if (failed || !a.mistakes.some(m => m.tag === 'outside')) add(tag,{...row,failed})
    }
  }
  const baseline = new Map<number,number>()
  for (const [key,rows] of groups) {
    if (typeof key !== 'number') continue
    const times = rows.filter(r => r.first && r.seconds > 0).slice(-50).map(r => r.seconds).sort((a,b)=>a-b)
    baseline.set(key, times.length >= 5 ? times[Math.floor(times.length/2)] : typicalSeconds[rows[0].task])
  }
  const weights = new Map<string | number,number>()
  const rate = (rows:Sample[]) => (1 + rows.filter(r => r.failed).length)/(3 + rows.length)
  for (const [key,rows] of groups) {
    const first = rows.filter(r => r.first).slice(-50)
    const times = first.filter(r => r.seconds > 0).slice(-12)
    const slow = times.reduce((total,r) => total + Math.min(1,Math.max(0,r.seconds / baseline.get(r.task)! - 1)),0)
    weights.set(key, 8*(rate(first)-1/3) + 5*(rate(rows.slice(-20))-1/3) + slow/(times.length+1))
  }
  return {weights, tried, seen, baseline}
}

// Answers are immutable. Reuse aggregates while swiping through the same history.
let prior:Attempt[]=[]
let aggregate:ReturnType<typeof difficulty>|undefined
function cachedDifficulty(history:Attempt[]){
  if(!aggregate||prior.length!==history.length||prior.some((a,i)=>a!==history[i])){
    prior=history.slice()
    aggregate=difficulty(history)
  }
  return aggregate
}

// Only move one item. The next choice uses the next actual answer, independent of navigation.
export function recommend(history: Attempt[], candidates: Exercise[], now = Date.now(), _legacy: Exercise[] = [], _afterAnswer = false, retryPool:Exercise[] = [], _legacyCounts={}, current?:Exercise, costAware=false) {
  const {pending,ready}=pendingRetries(history,now)
  // The session deck was created before the latest answers. Add newly eligible
  // retries to its unseen tail, leaving old slides and their feedback intact.
  if (retryPool.length) {
    candidates=candidates.filter((q:Slide)=>!q.retryKey || q.retryKey==='retry:'+pending.get(q.id)?.attempt.uid)
  }
  if (pending.size && retryPool.length) {
    const queued=new Set(candidates.map(q=>q.id))
    const additions:Slide[]=[]
    for(const q of retryPool){
      const missed=pending.get(q.id)
      if(missed && !queued.has(q.id))additions.push({...q,retryKey:'retry:'+missed.attempt.uid})
    }
    candidates=[...candidates,...additions]
  }
  const due = dueWords(history,now)
  const reviewWord = !history.slice(-6).some(a=>a.task===4 && now-a.date < 86400000)
  const {weights, tried, seen,baseline:seconds} = cachedDifficulty(history)
  // Compare only numbers with a fresh card left. Count retries as practice,
  // but keep first-answer accuracy separate in difficulty().
  const available = new Set<number>()
  for (const q of candidates)
    if (!seen.has(q.id) && q.key !== 'pending') available.add(q.taskNumber)
  const counts = [...available].map(task=>tried.get(task) ?? 0)
  const least = counts.length ? Math.min(...counts) : 0
  const spread = Math.max(least,...counts) - least
  const stressTurn = reviewWord && candidates.some(q => q.stress && due.has(q.id))
  const uneven = spread > 0 && (least === 0 || spread > Math.sqrt(least))
  const untouched = counts.filter(n=>n===0).length
  // Mix discovery with repair from the outset. Ease off as coverage catches up.
  const turn = history.length
  const manyNew = untouched > 0 && untouched * 3 >= counts.length
  const discover = manyNew ? turn % 2 === 0 : turn % 3 === 1
  const catchUp = uneven && (manyNew ? turn % 4 === 3 : turn % 3 === 2)
  const familiar = counts.filter(n=>n>0)
  const explore = (turn >= 4 || (turn === 2 && untouched > 1)) && !stressTurn && (discover || catchUp)
  const baseline = catchUp && familiar.length ? Math.min(...familiar) : least
  // Older misses go first. A scheduled stress review outranks a retry.
  const recentErrors=history.slice(-10).filter(a=>!a.correct).length
  const protectDiscovery=available.size>=10&&manyNew&&recentErrors>=6&&explore&&turn%4!==0
  const retryTurn = !stressTurn && ((ready&&!protectDiscovery) || available.size===0)
  const oldest = new Map([...pending.keys()].map((id,i)=>[id,i]))
  const recentTasks = new Set(history.slice(-6).map(a => a.task))
  const mastery=learning(history)
  const today=dayNumber(new Date(now))
  const states = skills(history,now)
  const memory=retention(history)
  const contrast=distinguish(history)
  for(const [tag,state] of states){
    const last=history.findLast(a=>a.tags.includes(tag))
    if(last?.confidence==='sure'&&last.mistakes.some(m=>m.tag===tag))state.priority+=8
    if(memory.get(tag)?.fragile)state.due+=4
  }
  const varietyOfKeys=diversity(history)
  const fit=difficultyFit(history,candidates)
  const varied=candidates.length>=30
  const seed=turn+'-'+(history.at(-1)?.uid??'start')
  const tilt=new Map(ALL_TASKS.map(t=>[t,varied?draw(seed+'-'+t)*3:0]))
  const previous=current??retryPool.find(q=>q.id===history.at(-1)?.id)
  const passage=previous&&previous.id===history.at(-1)?.id?passageId(previous):undefined
  const lastLong=previous?load(previous)>.58:false
  const dueRule=(tag:string)=>(memory.get(tag)?.interval?.due??mastery.get(tag)?.interval?.due??Infinity)<=today
  const last = history.at(-1)
  const reviewTurn = (history.length + 1) % 7 === 0
  const recent = history.slice(-3)
  const changeTopic = recent.length === 3 && recent.every(a => a.task === last?.task) &&
    (recent.every(a => a.correct) || (recent.every(a=>!a.correct)&&new Set(recent.map(a=>a.id)).size===3))
  let best = -Infinity
  let chosen = 0
  let reason: Reason | undefined
  candidates.forEach((q,i) => {
    const n=q.taskNumber
    const positions=varied?positionTopics(q):[]
    const positionError=positions.some(t=>{const x=mastery.get(t);return x?.error&&x.wins.size<2})
    const facets=varied?[...topics(q).flat(),...positions]:[]
    const weakFacet=facets.some(t=>{const x=mastery.get(t);return x?.error&&x.wins.size<2})
    const refresh=varied&&n!==4&&[...facets,...q.ruleTags].some(dueRule)
    const difficultyCost=varied?load(q)*((weights.get(n)??0)>2?3:0):0
    const variety=varied?(tilt.get(n)??0)+draw(seed+q.id)*.55-difficultyCost
      -(lastLong&&load(q)>.58?6:0)+(n===8||n===22?1:0)
      +(weakFacet?6:0)-(recentTasks.has(n)?3:0):0
    for (const tag of q.ruleTags) {
      const state = states.get(tag)
      const kind = !state ? 'new' : state.weak ? 'repair' : state.wins >= 2 ? 'review' : 'practice'
      // Reserve a periodic retrieval slot. Avoid an immediate echo of the previous example.
      const spaced = (refresh || kind === 'review' && (!varied||q.taskNumber===4)) && reviewTurn && !last?.tags.includes(tag)
      let score = spaced ? 100 : kind === 'repair' ? 70 : kind === 'new' ? 50 : kind === 'practice' ? 30 : 15
      if (kind === 'repair') score += state!.priority
      if (kind === 'review' || kind === 'practice') score += Math.min(12,state!.due)
      if (changeTopic && q.taskNumber === last?.task) score -= 38
      if (last?.task === q.taskNumber) score -= 2
      score += (weights.get(tag) ?? 0) + .65 * (weights.get(q.taskNumber) ?? 0)
      const count = tried.get(q.taskNumber) ?? 0
      const excess = Math.max(0,count - baseline)
      if (explore && !(spaced && untouched <= 1)) {
        // A fresh rule in a familiar number should not eclipse a neglected one.
        const gap = catchUp && count===0 && familiar.length ? 35 : Math.min(72,18 * excess)
        score = score * .12 - gap - (recentTasks.has(q.taskNumber) ? 22 : 0)
        if (last?.task === q.taskNumber) score -= 32
      } else if (!spaced && history.length >= 4 && uneven) {
        score -= Math.min(24, 6 * Math.log2(1 + excess / (least + 1)))
      }
      score+=variety+fit(q)
      // Bounded correction inside a practice group. Long subjects still have
      // protected turns for coverage, retrieval and targeted training.
      if(costAware)score-=Math.min(6,(seconds.get(n)??typicalSeconds[n])/30)
      if(!explore&&!spaced)score+=varietyOfKeys(q)+(positionError&&!seen.has(q.id)?3:0)
      if(refresh&&!explore)score+=Math.min(25,Math.max(0,65-score))
      if(turn>1&&varied&&last?.task===n)score-=32
      if(n!==4){
        const trace=memory.get(tag)
        if(established(trace)&&!dueRule(tag))score-=85
        else if(!explore&&!spaced){
          if(!changeTopic&&trace?.fragile&&!seen.has(q.id))score+=9
          if(contrast.has(tag)&&!last?.tags.includes(tag)&&!seen.has(q.id))score+=38
        }
      }
      const overdue = due.get(q.id)
      if (q.stress && overdue !== undefined) {
        score = (reviewWord ? 115 : -45) + Math.min(12,overdue)
      }
      const retryRank=oldest.get(q.id)
      if (retryRank!==undefined) score=retryTurn ? 108 + 4/(1+retryRank) : -110
      if(retryTurn&&retryRank!==undefined&&varied&&last?.task===n&&available.size>1)score-=34
      if (seen.has(q.id) && overdue === undefined && retryRank===undefined) score -= 400
      if (q.key === 'pending') score -= 200
      // Prefer examples concentrated on the target, without excluding mixed sentences.
      score += (q.focus && retryRank===undefined ? Object.values(q.focus).filter(t => t === tag).length / Math.max(1,Object.keys(q.focus).length) : 0)
      if(passage!==undefined&&passageId(q)===passage&&previous?.taskNumber!==n&&!stressTurn&&!(retryTurn&&pending.size)&&!seen.has(q.id))
        score=150-((n-previous!.taskNumber+4)%4)
      if (score > best) {
        best = score
        chosen = i
        reason = {tag,kind,wins:state?.wins ?? 0,target:state?.target ?? 0}
      }
    }
  })
  const deck = candidates.slice()
  if (chosen) deck.unshift(...deck.splice(chosen,1))
  return {deck,reason}
}
