import {makeRound,roundExercise,roundId} from '../engine/stressRound'
import {stressPool} from '../engine/stress'
import {recordCheck,recordReview} from '../sync/checks'
import {revisionTracker} from '../engine/revision'
import {historyGaps,type PastAnswer} from '../engine/feedHistory'
import {PastCard} from './PastCard'
import {manualChoice,stamp,formatFor,keyVersion} from '../engine/provenance'
import type {Slide} from '../engine/feed'
import {miniTopic,wordTags} from '../engine/skillFacts'
import {autoDeck,miniProtection,samePassage,type FeedOptions} from '../engine/sharedFeed'
import {Reflection} from './Reflection'
import {WordMemory} from './WordMemory'
import {needsNotes} from '../engine/wordMemory'
import {variedTail} from '../engine/diversity'
import {type Proof,proofLabel,proofCard,unchanged,oneError,correction} from '../engine/practice'
import {ProofCard} from './ProofCard'
import type {Attachment} from '../engine/chat'
import {ChatLink} from './Gemini'
import {contextFor} from '../engine/gemini'
import {TaskInfo} from './Settings'
import {QuickCard} from './Game'
import {hintStage,retention,prerequisite} from '../engine/adaptive'
import {Recall,recallPrompt} from './Recall'
import {briefExplanation} from '../engine/brief'
import {microTasks,fragmentTopic,microSuffix,microLabel,quickPick,quickTurn,type Micro} from '../engine/micro'
import {Vocabulary,WordExercise,useVocabulary} from './Vocabulary'
import {storedCard,currentWord,nextBonus,advanceSpacing,bonusTopics,type AutoSpacing,type WordCard,type Lexicon} from '../engine/vocabulary'
import {correctPulse} from '../engine/haptics'
import {recordCorrection,recordDrill} from '../sync/drills'
import {observations,reasonFor} from '../engine/learning'
import {miniTopics,bankFor,nextMini,suffixFor,pronounLabel,type MiniCard} from '../engine/mini'
import {Dropdown} from './Dropdown'
import {lazy,Suspense} from 'react'
import {Maximize2} from 'lucide-react'
const Reader=lazy(()=>import('./Reader'))
import { Pronouns } from './Pronouns'
import { generate,type Memory,type Quiz } from '../engine/pronouns'
import { dayNumber } from '../engine/activity'
import { read, write } from '../engine/storage'
import { pairMeaning, editExample, stressNote } from '../engine/wordNotes'
const Workshop=lazy(()=>import('./Workshop').then(m=>({default:m.Workshop})))
import { paperGuide } from '../rules/reshu'
import { PaperEditor, PaperReview } from './PaperEditor'
import { incomplete,passageLength,preparePassages } from '../engine/paper'
import { TaskFilters, type Counts } from './TaskFilters'
import { Feed, instruction } from './Feed'
import { SuccessEdge } from './SuccessEdge'
import { WordAnswer } from './Paronyms'
import { StressEditor } from './Stress'
import { frameKey, moveCard, sessionSummary, type FeedState } from '../engine/feed'
import { recommend } from '../engine/recommendation'
import { useState, useEffect, useLayoutEffect, useRef, useMemo } from 'react'
import {
  Bookmark,
  Lightbulb,
  CornerDownLeft,
  CheckCircle2,
  CircleX,
  RotateCcw,
  BookOpen,
  ChevronUp, ChevronDown, ListChecks,
} from 'lucide-react'
import { SentenceEditor, KeyboardHelp } from './SentenceEditor'
import { type Exercise, type Progress, type Attempt, type Mode, titles } from '../engine/model'
import { makeDeck, compare, solution, matchingVariant } from '../engine/training'
import { byTag, topic } from '../rules'
import { breakdown, readingNotes } from '../engine/explanations'
import { Correction } from './Correction'
import { pacing,checkAction,weakNumber } from '../engine/pacing'
import { useCountdown,Countdown } from './Pacing'

export interface Session extends FeedState {
  trial?:Attempt['trial']
  returnTo?:Session
  bonus?:boolean
  bonusStart?:number
  quizzes?:Record<number,MiniCard|WordCard|Micro|Proof>
  light?:boolean
  mode: Mode
  tag: string
  review: boolean
  limit?: number
}
interface Props {
  feedOptions:FeedOptions
  minEnabled:boolean
  toggleLight:()=>void
  openChat:(task:Attachment)=>void
  quickAuto:Exercise['taskNumber'][]
  wordAuto:boolean
  autoMini:string[]
  pronounKey:string
  pool: Exercise[]
  progress: Progress
  counts: Counts
  liveCounts: Counts
  elapsed:{current:()=>number}
  state: Session
  update: (p: Partial<Session>) => void
  saved: string[]
  save: (id: string) => void
  start: (mode: Mode, tag?: string, limit?: number, review?: boolean) => void
  record: (a: Attempt) => void
  showTheory: (tag: string) => void
  openStats: () => void
  visible: boolean
}
const miniOptions=[proofLabel,...miniTopics.map(t=>t.label),...microTasks.map(fragmentTopic)].map(label=>({value:label,label}))
export function Trainer(props:Props) {
  const topicKey=props.pronounKey+'.topic'
  const [topic,setTopic]=useState(()=>miniOptions.find(t=>t.label===read<string>(topicKey,''))?.label??pronounLabel)
  const {mode}=props.state
  const book=useVocabulary(props.pronounKey)
  useEffect(()=>{
    if(mode==='pronouns'){write(topicKey,pronounLabel);setTopic(pronounLabel)}
  },[mode,topicKey])
  if(mode==='vocab')return <>
    {props.visible&&<div className="practice-toolbar"><TaskFilters mode={mode} tag="" counts={props.counts} change={props.start}/></div>}
    <Vocabulary visible={props.visible} storage={props.pronounKey} book={book}/>
  </>
  if(mode!=='mini'&&mode!=='pronouns')return <ExamTrainer {...props} book={book}/>
  const current=mode==='pronouns'?pronounLabel:topic
  return <MiniPractice {...props} key={current} topic={current} choose={label=>{
    write(topicKey,label)
    setTopic(label)
    if(mode==='pronouns')props.update({mode:'mini'})
  }}/>
}

function MiniPractice({openChat,pool,progress,visible,pronounKey,counts,start,topic,choose}:Props&{topic?:string;choose?:(s:string)=>void}){
  const task=microTasks.find(n=>fragmentTopic(n)===topic)
  const store=pronounKey+(task?microSuffix:suffixFor(topic??pronounLabel))
  const bank=bankFor(topic??'')
  const memory=()=>read<Memory>(store,{schedule:{}})
  const day=()=>dayNumber(new Date())
  function make(previous?:Quiz|Micro|Proof){
    if(topic===proofLabel)return proofCard(pool,progress.history,previous&&'proof' in previous?[previous.id]:[])!
    if(!task)return generate(memory(),day(),previous&&'target' in previous?previous.target:undefined,false,bank)
    const m=memory()
    if(previous&&'micro' in previous)m.previous=[previous.id,...m.previous??[]]
    return quickPick(m,day(),pool.filter(q=>q.taskNumber===task),progress.history,true)!
  }
  const resumeKey=store+'.resume.'+topic
  const [cards,setCards]=useState<(Quiz|Micro|Proof)[]>(()=>{
    const saved=read<Quiz|Micro|Proof|null>(resumeKey,null)
    if(saved&&typeof saved==='object'){
      if('proof' in saved&&topic===proofLabel&&Array.isArray(saved.initial)&&Array.isArray(saved.selected)&&
        pool.some(q=>q.id===saved.id&&q.origin!=='import'))return [saved]
      if('micro' in saved&&saved.task===task&&Array.isArray(saved.options))return [saved]
      if('items' in saved&&Array.isArray(saved.items)&&Array.isArray(saved.picks))return [saved]
    }
    return [make()]
  })
  const [index,setIndex]=useState(0)
  const card=cards[index]
  useEffect(()=>{write(resumeKey,card)},[resumeKey,card])
  const next=useMemo(()=>cards[index+1]??make(card),[index,cards.length,card.checked])
  const move=(direction:-1|1)=>{
    if(index+direction<0||direction===1&&!card.checked)return
    if(direction===1 && !cards[index+1])setCards([...cards,next])
    setIndex(index+direction)
  }
  useEffect(()=>{
    if(!visible)return
    const navigate=(event:KeyboardEvent)=>{
      if(!event.shiftKey||event.repeat||!['ArrowUp','ArrowDown'].includes(event.key)||
        (event.target instanceof HTMLElement && event.target.closest('input,textarea,[role=combobox],[role=option]')))return
      event.preventDefault()
      move(event.key==='ArrowUp'?-1:1)
    }
    window.addEventListener('keydown',navigate)
    return ()=>window.removeEventListener('keydown',navigate)
  })
  const render=(q:Quiz|Micro|Proof)=>'proof' in q?<ProofCard openChat={visible&&q===card?openChat:undefined} card={q} active={visible&&q===card} storage={pronounKey} next={()=>move(1)}
    change={updated=>setCards(cards.map((entry,i)=>i===index?updated:entry))}/>:'micro' in q?<QuickCard active={visible&&q===card} openChat={visible&&q===card?openChat:undefined} storage={pronounKey} card={q} next={()=>move(1)}
    change={updated=>setCards(cards.map((entry,i)=>i===index?updated:entry))}/>:<Pronouns active={visible&&q===card} storage={pronounKey} openChat={visible&&q===card?openChat:undefined} topic={topic} quiz={q} advance={()=>move(1)} change={updated=>{
    if(q!==card||card.checked)return
    if(updated.checked)recordDrill(store,updated,memory(),day())
    setCards(cards.map((entry,i)=>i===index?updated:entry))
  }}/>
  return <>
    {visible&&<div className="practice-toolbar">
      <TaskFilters mode={topic?'mini':'pronouns'} tag="" counts={counts} change={start}>
        {topic&&choose&&<Dropdown label="Тема" value={topic} options={miniOptions} change={choose}/>}
      </TaskFilters>
      <div className="desktop-only card-movement" role="group" aria-label="Переход между заданиями">
        <button className="icon" disabled={!index} aria-label="Предыдущее задание" onClick={()=>move(-1)}><ChevronUp/></button>
        <button className="icon" disabled={!card.checked} aria-label="Следующее задание" onClick={()=>move(1)}><ChevronDown/></button>
      </div>
    </div>}
    <Feed serial={index} visible={visible} move={move} previous={index>0&&render(cards[index-1])} following={card.checked&&render(next)}>
      {render(card)}
    </Feed>
  </>
}

function ExamTrainer({
  minEnabled,feedOptions,
  state: s, elapsed, quickAuto,toggleLight,openChat, autoMini, pronounKey,book,wordAuto,
  counts, liveCounts, pool, progress,
  update,
  saved,
  save,
  start,
  record,
  showTheory,
  openStats,
  visible,
}: Props & {book:Lexicon}) {
  const { mode, tag, deck, index, result, selected } = s
  const q = result && deck[index] ? matchingVariant(deck[index], selected) : deck[index]
  // Bind the five forms to this slide before the first interaction. Never
  // regenerate an open round after sync, a correction or a reload.
  useLayoutEffect(()=>{
    if(!q?.stress||q.round||result||s.second)return
    const next=deck.slice()
    const item=roundExercise(q,makeRound(q,progress.history,Date.now())) as Slide
    if(item.choice)item.choice={...item.choice,keyVersion:keyVersion(item)}
    next[index]=item
    update({deck:next,selected:[]})
  },[q,index,deck,result,s.second,progress.history])
  const gaps=useMemo(()=>historyGaps(s,pool,progress.history),
    [s.mode,s.review,s.trial,s.frames,deck,index,result,s.second,pool,progress.history])
  const [cursor,setCursor]=useState<{uid:string;serial:number}>()
  const gap=gaps.get(index)
  const position=cursor?.serial===s.serial&&gap?gap.findIndex(x=>x.attempt.uid===cursor.uid):-1
  const past=gap?.[position]
  const required=useMemo(()=>!!q&&q.taskNumber>=9&&q.taskNumber<=15&&!result&&
    weakNumber(progress.history,q.taskNumber,Date.now(),feedOptions.exposures,feedOptions.checks),[progress.history,q,result,feedOptions])
  const activeNotes=required?s.notes:undefined
  const missingNotes=required&&needsNotes(q,activeNotes??[])
  const enabled = (autoMini.length>0||wordAuto||quickAuto.length>0) && mode==='auto'
  const quizzes=s.quizzes??{}
  const memory=(label:string)=>read<Memory>(pronounKey+suffixFor(label),{schedule:{}})
  const recentKey=pronounKey+'.miniRecent'
  const day=dayNumber(new Date())
  // Only count forward moves into unseen slides, including across sessions.
  const spacingKey=pronounKey+'.autoDistance'
  const distance=()=>read<AutoSpacing>(spacingKey,0)
  const preview=useMemo(()=>{
    if(!enabled || !q || !result || index<(s.bonusStart??0) || s.quizzes?.[index] || s.frames[frameKey(deck[index+1])])return
    const {ids:protectedIds,tags}=miniProtection(pool,progress,Date.now(),feedOptions)
    const heldTopics=new Set([...tags].map(miniTopic))
    const topicsAvailable=autoMini.filter(t=>!heldTopics.has(t))
    const vocabulary=wordAuto&&tags.size?Object.fromEntries(Object.entries(book).filter(([id,entry])=>{
      const card=storedCard(id,entry)
      return !card||!wordTags(card.word,card.pos).some(t=>tags.has(t))
    })):book
    const bonusPool=pool.filter(item=>!protectedIds.has(item.id))
    const recent=read<string[]>(recentKey,[])
    return nextBonus(wordAuto?vocabulary:undefined,day,distance(),recent,read(pronounKey+'.lastWord',''),(gap,topics)=>{
      if(autoMini.includes(proofLabel)&&gap>=10&&(!topics.slice(0,3).includes(proofLabel)||gap>=20)){
        const proof=proofCard(bonusPool,progress.history,[q.id,deck[index+1]?.id].filter(Boolean))
        if(proof)return proof
      }
      const mini=nextMini(topicsAvailable,memory,day,gap,topics.filter(t=>t!==microLabel),prerequisite(progress.history))
      if(quickAuto.length&&quickTurn(progress.history,gap,topics,!!topicsAvailable.length,!!mini)){
        const fragment=quickPick(read(pronounKey+microSuffix,{schedule:{}}),day,bonusPool.filter(item=>quickAuto.includes(item.taskNumber)&&item.id!==q.id&&item.id!==deck[index+1]?.id),progress.history)
        if(fragment)return fragment
      }
      return mini
    })
  },[index,result,enabled,quickAuto,progress.history,pool,autoMini,book,wordAuto,day,pronounKey,s.frames,s.quizzes,s.bonusStart,deck,feedOptions])

  const cachedQuiz=quizzes[index]
  const removed=cachedQuiz&&'word' in cachedQuiz&&!currentWord(cachedQuiz,book[cachedQuiz.id],day)
  const bonus=enabled&&!!s.bonus&&!!cachedQuiz&&!removed
  const prior=quizzes[index-1]
  const earlier=enabled&&prior&&(!('word' in prior)||currentWord(prior,book[prior.id],day))?prior:undefined
  const [reading,setReading]=useState(false)
  const [hint, setHint] = useState(false)
  const feedback = useRef<HTMLDivElement>(null)
  const [justChecked, setJustChecked] = useState('')
  useEffect(() => {
    if (bonus || !result || !visible || !feedback.current) return
    const el = feedback.current
    const viewport = el.closest('.exercise-feed')!
    const offset = el.getBoundingClientRect().top - viewport.getBoundingClientRect().top
    const available = el.closest('.feed-slide')!.getBoundingClientRect().bottom - viewport.getBoundingClientRect().bottom
    if (offset > viewport.clientHeight - (result.correct ? 205 : 400))
      viewport.scrollBy({top:Math.max(0, Math.min(offset-100, available)), behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'})
  }, [result, visible, s.serial])
  const [inView, setInView] = useState(!document.hidden)
  const launch = useRef(0)
  const [passageState,setPassageState]=useState<'idle'|'ready'|'failed'>('idle')
  const waiting=!!q&&!!passageLength(q)
  const canSubmit = !waiting && !bonus && !!q && !result && visible
  const running = canSubmit && inView && !past
  const pace=useMemo(()=>pacing(progress.history,q,{...feedOptions,retry:!!s.second||!!result,minEnabled}),
    [progress.history,q,s.second,result,minEnabled,feedOptions])
  useEffect(() => {
    const change = () => setInView(!document.hidden)
    document.addEventListener('visibilitychange', change)
    return () => document.removeEventListener('visibilitychange', change)
  }, [])
  const banked = useRef(0)
  useLayoutEffect(() => {
    banked.current = q ? s.frames[frameKey(deck[index])]?.elapsed ?? 0 : 0
    setReading(false)
    setHint(false)
    setJustChecked('')
  }, [s.serial])
  useLayoutEffect(() => {
    if (!running) return
    launch.current = performance.now()
    return () => {
      banked.current += performance.now() - launch.current
    }
  }, [running, s.serial])
  const activeTime = () => banked.current + (running ? performance.now() - launch.current : 0)
  const revisions=useMemo(()=>q&&!result&&!s.second&&q.key!=='pending'?revisionTracker(q):undefined,
    [pronounKey,s.serial,q,result,s.second])
  useLayoutEffect(()=>{
    if(running)revisions?.observe(selected,s.draft,activeTime())
  },[running,revisions,selected,s.draft])
  const left=useCountdown(pace.minimum,running,s.serial,activeTime)
  const timerWasVisible=useRef('')
  useLayoutEffect(()=>{
    if(q&&running&&left>0&&pace.minimum)timerWasVisible.current=frameKey(q)
  },[left,running,q,pace.minimum])
  useLayoutEffect(()=>{
    elapsed.current=activeTime
    return ()=>{elapsed.current=()=>0}
  })
  const traces=useMemo(()=>retention(progress.history),[progress.history])
  const canReorder = index < deck.length && !s.frames[frameKey(deck[index+1])]
  const upcoming = useMemo(() => {
    if (!canReorder || !result) return deck
    if(q?.round&&(mode===4||mode==='mistakes')&&!s.trial){
      const used=new Set(q.round.words)
      return [...deck.slice(0,index+1),...deck.slice(index+1).filter(item=>!used.has(item.id))]
    }
    if(typeof mode==='number'&&!s.review&&!s.trial)
      return [...deck.slice(0,index+1),...variedTail(progress.history,deck.slice(index+1))]
    if(mode!=='auto')return deck
    const ranked=s.review?recommend(progress.history,deck.slice(index+1),Date.now(),[],true,[],{},q).deck
      :autoDeck(pool,progress,Date.now(),feedOptions)
    const rest=ranked.filter(item=>!s.frames[frameKey(item)]&&frameKey(item)!==frameKey(q))
    if(rest.length)rest[0]=stamp(rest[0],mode,tag)
    return [...deck.slice(0,index+1), ...rest]
  }, [mode,deck,index,progress.history,canReorder,result,pool,s.review,s.trial,q,s.frames,feedOptions])
  const linked=q&&upcoming[index+1]&&samePassage(q,upcoming[index+1])
  const quiz=enabled&&!removed ? cachedQuiz??(linked?undefined:preview) : undefined
  const locked=bonus?!quiz?.checked:!!q&&!result
  const needsText=!!(past&&passageLength(past.item))||waiting||!!(upcoming[index+1]&&passageLength(upcoming[index+1]))
  useEffect(()=>{
    if(!needsText||passageState!=='idle')return
    let cancelled=false
    preparePassages().then(()=>{if(!cancelled)setPassageState('ready')},()=>{if(!cancelled)setPassageState('failed')})
    return ()=>{cancelled=true}
  },[needsText,passageState])
  const move = (direction: -1 | 1, queue = direction === 1 ? upcoming : deck) => {
    // Browse missing answers without committing a slide, quiz or new attempt.
    if(!bonus && gap && (past||direction===-1)){
      const entry=past?gap[position+direction]:gap.at(-1)
      setCursor(entry?{uid:entry.attempt.uid,serial:s.serial}:undefined)
      if(entry||direction===1||index===0)return
    }
    if(direction===1&&locked)return
    if (bonus && !q) {
      const kept={...quizzes}
      delete kept[index]
      update({bonus:false,quizzes:kept})
      return
    }
    if (quiz && ((direction===1 && !bonus)||(direction===-1 && bonus))) {
      if(direction===1 && !quizzes[index]){
        write(spacingKey,advanceSpacing(distance(),quiz.topic))
        if('word' in quiz)write(pronounKey+'.lastWord',quiz.id)
        write(recentKey,bonusTopics(read<string[]>(recentKey,[]),quiz.topic,miniTopics.length*2+5))
      }
      update({bonus:!bonus,quizzes:{...quizzes,[index]:quiz}})
      return
    }
    const change = moveCard(s,direction,activeTime(),queue)
    if (!change) return
    const unseen=queue[index+1]?!s.frames[frameKey(queue[index+1])]:!s.frames[frameKey(deck[index])]?.result
    if(enabled && direction===1 && q && !bonus && !quizzes[index] && unseen){
      write(spacingKey,advanceSpacing(distance()))
    }
    const first=direction===1?gaps.get(change.index)?.[0]:undefined
    setCursor(first?{uid:first.attempt.uid,serial:change.serial}:undefined)
    const next={...change,bonus:direction===-1 && !!earlier}
    update(next)
  }
  useEffect(()=>{
    if(!visible)return
    const navigate=(e:KeyboardEvent)=>{
      if(reading || !window.matchMedia('(min-width: 1080px) and (hover: hover) and (pointer: fine)').matches ||
        !e.shiftKey || e.altKey || e.ctrlKey || e.metaKey || e.repeat || e.isComposing ||
        (e.key!=='ArrowUp' && e.key!=='ArrowDown') ||
        (e.target instanceof HTMLElement && e.target.closest('input,textarea,select,[contenteditable],[role=combobox],[role=option]')))return
      e.preventDefault()
      move(e.key==='ArrowUp'?-1:1)
    }
    window.addEventListener('keydown',navigate)
    return ()=>window.removeEventListener('keydown',navigate)
  })
  const trackedDeck=useMemo(()=>deck.filter(q=>q.key!=='pending'),[deck])
  const {score} = useMemo(() => sessionSummary(trackedDeck,s.frames), [trackedDeck,s.frames])
  const submit = (unknown=false) => {
    if (result) {
      move(1)
      return
    }
    if (!canSubmit || (!unknown && (unchanged(s.second,selected,s.draft) || incomplete(q,s.draft) || (q.stress && !selected.length) || ((q.paronym || q.lexical || q.grammar) && !s.draft?.trim())))) return
    if(!unknown&&missingNotes)return
    if(!inView || checkAction(pace,activeTime())==='block')return
    const {correct,mistakes}=unknown ? {correct:false,mistakes:q.ruleTags.map(tag=>({tag,kind:'missing' as const}))}:compare(q,selected,s.draft)
    const input={mode,unknown,choice:(q as Slide).choice,format:formatFor(q),short:!!s.light,
      assisted:!!s.hintUsed,timerEnabled:minEnabled,timerShown:timerWasVisible.current===frameKey(q),
      minimum:pace.minimum,worksheetUsed:!!activeNotes?.some(Boolean),recheckShown:false,keyVersion:keyVersion(q),pending:q.key==='pending',answer:{selected,draft:s.draft,notes:s.notes}}
    if(s.second){
      const original=progress.history.find(a=>a.uid===s.second!.uid)
      if(original){
        setReading(false)
        setHint(false)
        if(unknown){
          recordReview(pronounKey,original.uid)
          update({result:original,notes:original.notes,draft:s.second.draft,selected:s.second.selected,second:undefined})
        }else{
          const checked=correction(original,q,selected,s.draft)
          const correctedDay=dayNumber(new Date())
          recordCheck(pronounKey,{...input,kind:'correction',day:correctedDay,attempt:checked,
            usedHint:!!(s.hintUsed||original.hintUsed),elapsed:Math.floor(activeTime()/1000)})
          if(checked.correct)recordCorrection(pronounKey,correctedDay,original.id)
          correctPulse(checked.correct)
          setJustChecked(original.uid)
          update({result:checked,second:{...s.second,done:true}})
        }
        return
      }
    }
    if(unknown)update({draft:'',selected:[]})
    const attempt: Attempt = {
      ...(pace.minimum?{paced:true}:{}),
      ...(!unknown&&s.confidence?{confidence:s.confidence}:{}),
      ...(s.hintUsed?{hintUsed:true}:{}),
      uid: crypto.randomUUID(),
      date: Date.now(),
      task: q.taskNumber,
      id: q.round?roundId(q.round):q.id,
      ...(q.round?{stressRound:{...q.round,answer:unknown?[]:selected,unknown}}:{}),
      tags: q.ruleTags,
      ...(activeNotes?.some(Boolean)?{notes:activeNotes}:{}),
      ...observations(q,s.draft??'',unknown,activeNotes),
      correct,
      mistakes,
      seconds: Math.floor(activeTime() / 1000),
    }
    const revision=unknown?undefined:revisions?.result(activeTime())
    recordCheck(pronounKey,{...input,kind:'exam',attempt,...(revision?{revision}:{})})
    if(!correct&&!unknown&&q.key!=='pending'){
      record(attempt)
      setHint(false)
      update({second:{uid:attempt.uid,selected:[...selected],draft:s.draft}})
      return
    }
    correctPulse(correct)
    setJustChecked(attempt.uid)
    update({ result: attempt })
    setReading(false)
    setHint(false)
    if(q.key!=='pending')record(attempt)
  }
  const special = typeof mode !== 'number' && mode !== 'auto'
  const title =
    mode === 'import'
      ? 'Загруженные задания'
      : mode === 'saved'
        ? 'Сохранённые'
        : mode === 'mistakes'
          ? 'Работа над ошибками'
          : ''
  const errors = liveCounts.reduce((sum,t) => sum + t.errors, 0)
  const solved = liveCounts.reduce((sum,t) => sum + t.solved, 0)
  const normal = mode !== 'saved' && mode !== 'mistakes'
  const done = normal && solved === liveCounts.reduce((total,t)=>total+t.total,0)
  const more = !q && (mode==='auto'?autoDeck(pool,progress,Date.now(),feedOptions):makeDeck(pool,mode,tag,progress,s.limit)).length > 0
  const canReview = !q && normal && makeDeck(pool,mode,tag,progress,s.limit,true).length > 0
  const nextTask = liveCounts.find(t => t.fresh)?.task
  const heading = done && !s.review ? 'Все задания решены' : mode === 'saved'
    ? deck.length ? 'Тренировка завершена' : 'Нет сохранённых заданий'
    : mode === 'mistakes' ? errors ? 'Тренировка завершена' : 'Нет заданий с ошибками'
    : more ? 'Тренировка завершена' : 'В этой подборке нет новых заданий'
  function renderQuiz(card:MiniCard|WordCard|Micro|Proof) {
    const active=visible&&bonus&&card===quiz
    const quizChat=active?openChat:undefined
    if('proof' in card)return <ProofCard openChat={quizChat} card={card} active={active} storage={pronounKey} next={()=>move(1)}
      change={updated=>update({quizzes:{...quizzes,[index]:updated}})}/>
    if('micro' in card)return <QuickCard active={active} openChat={quizChat} card={card} storage={pronounKey} next={()=>move(1)}
      change={updated=>update({quizzes:{...quizzes,[index]:updated}})}/>
    if('word' in card)return <WordExercise active={active} storage={pronounKey} card={card} advance={()=>move(1)}
      change={updated=>update({quizzes:{...quizzes,[index]:updated}})}/>
    return <Pronouns active={active} storage={pronounKey} openChat={quizChat} topic={card.topic} quiz={card} advance={()=>move(1)} change={updated=>{
      if(updated.checked && !card.checked)recordDrill(pronounKey+suffixFor(card.topic),updated,memory(card.topic),dayNumber(new Date()))
      update({quizzes:{...quizzes,[index]:{...updated,topic:card.topic}}})
    }}/>
  }
  function renderCard(slot: number) {
    const nextItem = upcoming[slot]
    const item=nextItem?.stress&&!nextItem.round&&slot>index&&!s.frames[frameKey(nextItem)]
      ?roundExercise(nextItem,makeRound(nextItem,progress.history,Date.now())):nextItem
    if (!item) return <div className="sheet empty">Итоги тренировки</div>
    if(passageLength(item))return <div className="sheet empty" role="status">
      {passageState==='failed'?<><p>Не удалось загрузить текст. Проверьте подключение.</p>
        <button className="link" onClick={()=>setPassageState('idle')}>Повторить загрузку</button></>:'Загружаем текст…'}
    </div>
    const current = slot === index
    const active = !past && !bonus && current
    const frame = s.frames[frameKey(item)]
    const draft = (current ? s.draft : frame?.draft) ?? ''
    const selected = current ? s.selected : frame?.selected ?? []
    const result = current ? s.result : frame?.result ?? null
    const q = result ? matchingVariant(item, selected) : item
    const second=current?s.second:frame?.second
    const original=second?.done?progress.history.find(a=>a.uid===second.uid)??result:result
    const fresh = active && !!result && result.uid === justChecked
    // A hint must not identify the answer to the first letter of task 22.
    const primary = byTag.get(result?.mistakes[0]?.tag || tag || q.ruleTags[0])
    const stage=q.stress||q.taskNumber===22?0:Math.min(...q.ruleTags.map(t=>hintStage(traces.get(t))))
    const word = q.grammar ?? q.paronym
    const answerLabel = q.paper ? 'Ответ' : word ? (q.grammar ? 'Строка ' : 'Предложение ') + q.answers[0]+' · '+word.word.toLowerCase()+' →'
      : q.lexical ? (q.lexical.replace ? 'Замена' : 'Убрать')
      : q.round?'Ответ':q.stress ? 'Ударение' : q.choices ? 'Верные номера' : 'Эталон'
    const written = !!(q.paper || q.paronym || q.lexical || q.grammar)
    const Editor = q.stress ? StressEditor : SentenceEditor
    const full=active && visible && reading && !result
    const notes=(current?(result?s.notes:activeNotes):frame?.notes)??[]
    const memoryPanel=(result||current&&required)&&<WordMemory key={"memory-"+frameKey(item)} q={q} notes={notes}
      checked={!!result} change={notes=>{if(active&&!result)update({notes})}}/>
    const disabled=current&&missingNotes || unchanged(second,selected,draft) || !!q.stress && !selected.length || incomplete(q,draft) || written && !draft.trim()
    const blockedLabel=current&&missingNotes?'Заполните черновик':disabled&&(q.paper?.left&&incomplete(q,draft)
      ? 'Выбрано '+draft.replaceAll('_','').length+' из '+q.paper.left.length
      : second?'Измените ответ':'')
    const editor=q.paper ? <PaperEditor key={q.id} item={q} draft={draft} checked={!!result} submit={()=>submit()}
                    change={draft=>update({draft})}/> : written ? <WordAnswer item={q} draft={draft} change={draft=>update({draft})}
                    checked={!!result} submit={()=>submit()}/> : <Editor
                    key={q.id}
                    item={q}
                    selected={selected}
                    checked={!!result}
                    enabled={active && visible}
                    change={(selected) => update({ selected })}
                    submit={()=>submit()}
                  />
    return (
        <>
          {full&&<Suspense fallback={<p>Открываем текст…</p>}><Reader q={q} memory={memoryPanel} left={left} draft={draft} change={draft=>update({draft})} editor={editor} disabled={disabled} close={()=>setReading(false)} check={()=>submit()} unknown={()=>submit(true)} second={!!second}/></Suspense>}
          <article className="sheet exercise" data-reviewed={!!result}
            data-split={!!(q.paper?.left || (q.paper?.body && q.taskNumber!==15))}>
            <div className={'question' + (result?.correct ? ' success' : '') + (fresh ? ' reveal' : '')}>
              {result?.correct && <SuccessEdge />}
              <div className="q-head">
                <div className="section-id">№ {q.taskNumber}</div>
                <h2>{tag ? topic(tag) : titles[q.taskNumber]}</h2>
                <div className="q-tools">
                  <TaskInfo q={q} why={mode==='auto'?()=>{
                    const at=result?progress.history.findIndex(a=>a.uid===result.uid):-1
                    return (q as Slide).choice?.reason||reasonFor(q,at===-1?progress.history:progress.history.slice(0,at))
                  }:undefined}/>
                  {!result&&!q.stress&&<button className="icon" title="На весь экран" aria-label="На весь экран" onClick={()=>setReading(true)}><Maximize2/></button>}
                  {!result && <button className="icon hint-icon"
                    title={hint ? 'Скрыть подсказку' : 'Подсказка'}
                    aria-label={hint ? 'Скрыть подсказку' : 'Подсказка'} aria-expanded={hint}
                    onClick={() => {update({hintUsed:true});setHint(!hint)}}><Lightbulb /></button>}
                  <button
                    className="icon"
                    aria-label={saved.includes(q.id) ? 'Убрать из сохранённых' : 'Сохранить задание'}
                    aria-pressed={saved.includes(q.id)}
                    onClick={() => save(q.id)}
                  >
                    <Bookmark />
                  </button>
                </div>
              </div>
                {active && hint && !result && (
                  <div className="hint" role="status">
                    <strong>{stage===2?'Вспомните правило':q.taskNumber===22 ? 'Как определить приём' : primary?.title}</strong>
                    <p>{stage?recallPrompt(q.taskNumber):q.taskNumber===22 ? paperGuide[22] : q.round?'Прочитайте каждое слово вслух, затем сравните ударение с выделенной буквой':q.stress ? q.explanation.split(',')[0] + '.' : primary?.summary}</p>
                    {stage>0&&primary&&<details className="breakdown"><summary>Показать правило</summary><p>{primary.summary}</p></details>}
                    {primary && q.taskNumber!==22 && <button className="link" onClick={() => showTheory(primary.id)}>
                      <BookOpen />
                      Открыть теорию
                    </button>}
                  </div>
                )}
              <div className="task-body">
                  <p className="instruction">{instruction(q)}</p>
                  {!result && q.key === 'pending' && <small>Ответ требует сверки с ФИПИ · вне статистики</small>}
                  {(!full||q.paper) && editor}
                  {!full&&memoryPanel}
              </div>
            </div>
            {result && (
              <div
                key={result.uid}
                ref={active ? feedback : undefined}
                className={'feedback ' + (result.correct ? 'yes' : 'no')}
                aria-live="polite"
              >
                <h3>
                  {result.correct ? <CheckCircle2 /> : <CircleX />}
                  {result.correct ? 'Верно!' : 'Есть ошибки'}
                </h3>
                {!result.correct && !q.stress && !written && (
                  <div className="legend">
                    {result.mistakes.some((m) => m.kind === 'missing') && <span>Пропущено</span>}
                    {result.mistakes.some((m) => m.kind === 'extra') && (
                      <span className="redundant">Лишнее</span>
                    )}
                  </div>
                )}
                {second?.done&&<p>Вторая попытка · в статистике сохранён первый ответ.</p>}
                <p className="answer"><b>{answerLabel}</b> {solution(q)}</p>
                <p className="brief-rule">{q.round?(result.correct?'Все пять слов определены верно.':'Проверьте выделенные строки. Стрелка показывает верное ударение.'):result.correct&&second?.done
                  ? briefExplanation(matchingVariant(item,second.selected),second.selected,second.draft??'',false)
                  : briefExplanation(q,selected,draft,result.correct)}</p>
                {active&&!q.round&&!result.correct&&q.key!=='pending'&&<Recall active={visible} storage={pronounKey} item={q} result={result}/>}
                <details className="breakdown full-review" open={!!frame?.result}>
                  <summary>Подробный разбор</summary>
                  {!result.correct && !q.stress && !written && (
                    <Correction deck={upcoming} index={slot} selected={selected}
                      showTheory={showTheory}
                      practice={!canReorder ? undefined : (reordered,target) => {
                        reordered[slot+1]=manualChoice(reordered[slot+1],'followup',target)
                        move(1,reordered)
                      }}
                    />
                  )}
                  {q.positions && (
                    <p>
                      {q.key === 'official' ? 'Ответ в КИМ' : 'Номера позиций'} —{' '}
                      {q.alternative ? '1 или 2' : q.answers
                        .map((n) => q.positions!.indexOf(n) + 1)
                        .sort()
                        .join('')}
                    </p>
                  )}
                  {result.facets?.some(t=>t.startsWith('!')&&!t.includes('«'))&&<p>Проверьте в разборе {result.facets.filter(t=>t.startsWith('!')&&!t.includes('«')).map(t=>t.split(' · ')[1]).join(', ')}.</p>}
                  {q.paper && <PaperReview item={q} draft={draft} />}
                  {q.round?<ol>{q.round.words.map(id=>{
                    const word=stressPool.find(x=>x.id===id)!
                    return <li key={id}>{word.stress!.marked} · {word.explanation}</li>
                  })}</ol>:q.stress&&<p>{stressNote(q,selected)}</p>}
                  {q.paronym && <>
                    <p><b>{q.paronym.word.toLowerCase()} → {q.paronym.keys[0]}</b>. {pairMeaning(q)}</p>
                    <div className="illustration">{q.explanation}</div>
                  </>}
                  {(q.lexical || q.grammar) && <>
                    <p>{q.explanation}</p>
                    <div className="illustration"><b>После правки</b> · {editExample(q)}</div>
                  </>}
                  {!written && !q.stress && !q.explanation.startsWith('Границы в тексте') &&
                    (result.correct || (q.taskNumber !== 21 && !q.alternative)) && <p>{readingNotes[q.id] ?? q.explanation}</p>}
                  {(q.commaSlots || q.steps || q.reasons) && (
                    <div className="breakdown">
                      {breakdown(q).map(row => (
                        <section key={row.number}>
                          <strong>{row.number}. {row.verdict}</strong>
                          <div className="illustration">{row.quote}</div>
                          <p>{row.reason}</p>
                        </section>
                      ))}
                    </div>
                  )}
                  <Suspense fallback={null}><Workshop task={q.taskNumber} compact /></Suspense>
                  {(result.correct || q.stress || written) && <>
                  {!q.stress && !written && q.ruleTags.length === 1 && q.taskNumber !== 21 && <p>{primary?.summary}</p>}
                  <div className="links">
                    {q.ruleTags.map(
                      (t) => (
                        <button className="link" key={t} onClick={() => showTheory(t)}>
                          <BookOpen />
                          {topic(t)}
                        </button>
                      ),
                    )}
                  </div>
                  </>}
                </details>
                {active&&visible&&q.key!=='pending'&&original&&!original.correct&&
                  <Reflection key={result.uid} storage={pronounKey} attempt={original} openChat={openChat}
                    q={second?matchingVariant(item,second.selected):q} instruction={instruction(item)}
                    draft={second?.done?second.draft??'':draft} selected={second?.selected??selected}
                    rule={byTag.get(original.mistakes[0]?.tag)?.summary??primary?.summary??''}/>}
                {active&&visible&&q.key!=='pending'&&<ChatLink openChat={openChat} label={'Задание №'+q.taskNumber}
                  context={()=>contextFor(q,instruction(q),draft,selected,primary?.summary??'',result.correct)}/>}
              </div>
            )}
            {!full&&!result&&second&&<div className="retry-note" role="status">{oneError(q,second.selected,second.draft)?'Одна ошибка.':'Есть ошибки.'} Измените ответ или откройте разбор. Учитывается первая попытка.</div>}
            <div className={'actions' + (!result ? ' checking' : '')}>
              {active&&!full&&!result&&<Countdown left={left}/>}
              {result && (
                <button className="plain"  onClick={() => {
                  const frames = {...s.frames}
                  delete frames[frameKey(item)]
                  const retry=deck.slice()
                  retry[slot]=manualChoice(item,'repeat')
                  update({deck:retry,frames, notes:undefined,second:undefined,draft:'', confidence:undefined,hintUsed:false,result:null, selected:[], serial:s.serial+1})
                }}><RotateCcw />Повторить</button>
              )}
              {!result&&<button className="plain" disabled={active&&left>0} onClick={()=>submit(true)}>{second?'К разбору':'Не знаю'}</button>}
              <button className="primary check" disabled={!result && (disabled||active&&left>0)} onClick={e => {
                e.currentTarget.blur()
                submit()
              }}>
                {result ? (slot + 1 === upcoming.length ? 'Завершить' : 'Далее') : blockedLabel || (second?'Ещё раз':'Проверить')}
                <CornerDownLeft />
              </button>
            </div>
          </article>
          {!q.stress && !written && !result && <KeyboardHelp choices={!!q.choices} />}
        </>
    )
  }
  const canGoBack=bonus||index>0||(past?position>0:!!gap)
  function archived(entry:PastAnswer){
    return <PastCard entry={entry} next={()=>move(1)} close={()=>setCursor(undefined)}/>
  }
  const back=past?gap?.[position-1]:!bonus?gap?.at(-1):undefined
  const previous=back?archived(back):bonus?renderCard(index):earlier?renderQuiz(earlier):index>0&&renderCard(index-1)
  const ahead=past?gap?.[position+1]:!locked&&(bonus||!quiz)?gaps.get(index+1)?.[0]:undefined
  return (
    <>
      {visible && <div className="practice-toolbar">
        <TaskFilters toggleLight={toggleLight} light={s.light} mode={mode} tag={tag} counts={counts} change={start} />
        <div className="desktop-only card-movement" role="group" aria-label="Переход между заданиями">
          <button className="icon" disabled={!canGoBack} aria-label="Предыдущее задание"
            title="Предыдущее задание (Shift + ↑)" aria-keyshortcuts="Shift+ArrowUp" onClick={()=>move(-1)}><ChevronUp /></button>
          <button className="icon" disabled={!past&&(locked||!q&&!bonus)} aria-label="Следующее задание"
            title="Следующее задание (Shift + ↓)" aria-keyshortcuts="Shift+ArrowDown" onClick={()=>move(1)}><ChevronDown /></button>
        </div>
      </div>}
      <div className="coverage">
        {s.review && <span>Повторение</span>}
      </div>
      {special && !!q && (
        <div className="run">
          <b>{title}</b>
          <progress value={index + (result ? 1 : 0)} max={deck.length} aria-label="Прогресс" />
          <span>
            {index + 1} из {deck.length}
          </span>
        </div>
      )}
      <Feed serial={past?-1-position:s.serial*2+Number(bonus)} visible={visible} move={move}
        previous={previous}
        following={ahead?archived(ahead):past?renderCard(index):locked?false:!bonus && quiz?renderQuiz(quiz):bonus&&!q?renderCard(index):q && renderCard(index+1)}>
      {past?archived(past):bonus && quiz ? renderQuiz(quiz) : !q ? (
        <section className="sheet empty">
          {mode === 'saved' ? <Bookmark /> : <ListChecks />}
          <h2>{s.light?'Коротких заданий больше нет':heading}</h2>
          {mode==='auto'&&!more&&<p>Сейчас нет доступных новых заданий или повторов по расписанию.</p>}
          {s.light&&<button className="secondary" onClick={toggleLight}>Вернуться к обычной ленте</button>}
          {trackedDeck.length > 0 && <p>За тренировку верно {score} из {trackedDeck.length}</p>}
          {!done && mode === 'saved' && !deck.length && <p>Добавляйте задания в закладки, чтобы вернуться к ним позже.</p>}
          <div className="buttons">
            {enabled&&wordAuto&&<button className="secondary" onClick={()=>start('vocab')}>Мой словарик</button>}
            {enabled&&autoMini.length>0 && <button className="secondary" onClick={()=>start('mini')}>Мини-тренировки</button>}
            {!s.light && more && mode !== 'saved' && <button className="primary" onClick={() => start(mode, tag, s.limit)}>
              {mode === 'mistakes' ? 'Продолжить работу над ошибками' : s.review ? 'К новым заданиям' : 'Продолжить'}
            </button>}
            {errors > 0 && mode !== 'mistakes' && <button className="primary" onClick={() => start('mistakes')}>Работа над ошибками</button>}
            {(!more || mode === 'saved') && nextTask && <button className="secondary" onClick={() => start(nextTask)}>Перейти к №{nextTask}</button>}
            {!s.light&&canReview && <button className="secondary" onClick={() => start(mode, tag, s.limit, true)}>Повторить решённые</button>}
            <button className="secondary" onClick={openStats}>Профиль</button>
          </div>
        </section>
      ) : (
        renderCard(index)
      )}
      </Feed>
    </>
  )
}
