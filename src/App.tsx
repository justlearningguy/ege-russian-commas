import {orderedAttempts} from './engine/estimate'
import {stamp,exposureIndex,type JournalRow} from './engine/provenance'
import type {FeedOptions} from './engine/sharedFeed'
import {archiveWarning,readChecks} from './sync/archive'
import {alignAuto,autoDeck,encodeFilters,readFilters,type Filters} from './engine/sharedFeed'
import {keyCode} from './auth/transferLink'
import {automaticWords} from './engine/automaticWords'
import {cardCorrections,saveWord,vocabulary,useDrillSync} from './sync/drills'
import {Loading} from './components/Loading'
import {proofLabel} from './engine/practice'
import {checkpoint,restore} from './engine/resume'
import {GeminiChat,GeminiProvider} from './components/Gemini'
import {chatKey,readChat,saveChat} from './engine/chat'
import {shortCard} from './engine/adaptive'
import {frameKey,reconcileDeck,untouched} from './engine/feed'
import {fragmentTopic,microTasks} from './engine/micro'
import {vocabLabel} from './engine/vocabulary'
import {miniTopics,pronounLabel} from './engine/mini'
import './desktop.css'
import { TaskRail } from './components/TaskRail'
import { useProgress } from './sync/useProgress'
import { useSyncExternalStore,lazy,Suspense,useEffect, useState, useMemo, useRef } from 'react'
import { Account } from './auth/AuthGate'
import { BookOpen, PencilLine, MessageCircle, Bookmark, UserRound, Settings as Gear, ArrowLeft } from 'lucide-react'
import { Settings } from './components/Settings'
import { Saved } from './components/Saved'
import { ALL_TASKS,titles,type Page, type Progress, type Mode, type Task, type Exercise } from './engine/model'
import { keys, read, write, builtIn, uniqueImports } from './engine/storage'
import { makeDeck, coverage } from './engine/training'
import { byTag } from './rules'
import { Trainer, type Session } from './components/Trainer'
const Theory=lazy(()=>import('./components/Theory').then(m=>({default:m.Theory})))
import { recommend } from './engine/recommendation'
import { activity, archivedCorrections, completedHistory, dayNumber } from './engine/activity'
import { Stats } from './components/Analytics'
import { Sources } from './components/Sources'

import './mobile.css'

const nav = [
  ['theory', 'Теория', BookOpen],
  ['saved', 'Закладки', Bookmark],
  ['trainer', 'Тренажёр', PencilLine],
  ['chat', 'ИИ-чат', MessageCircle],
  ['stats', 'Профиль', UserRound],
  ['settings', 'Настройки', Gear],
] as const
const pageText: Record<Page, [string, string]> = {
  trainer: ['Тренажёр', ''],
  chat: ['ИИ-чат', ''],
  theory: ['Теория', ''],
  stats: ['Профиль', ''],
  saved: ['Закладки', 'Сохранённые задания'],
  settings: ['Настройки', 'Оформление, источники и перенос прогресса'],
  sources: ['Источники и база', 'Источники, проверка ответов и импорт заданий'],
}
function subscribeTheme(refresh: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === keys.theme) refresh()
  }
  window.addEventListener('storage', onStorage)
  window.addEventListener('pageshow', refresh)
  window.addEventListener('theme-change', refresh)
  return () => {
    window.removeEventListener('storage', onStorage)
    window.removeEventListener('pageshow', refresh)
    window.removeEventListener('theme-change', refresh)
  }
}

function readTheme() {
  return read(keys.theme, document.documentElement.dataset.theme === 'night') === true
}

function toggleTheme() {
  write(keys.theme, !readTheme())
  window.dispatchEvent(new Event('theme-change'))
}

function currentPage(): Page {
  const id = location.hash.slice(1)
  if (keyCode(location.hash)) return 'settings'
  if (id === 'map') return 'theory'
  return Object.hasOwn(pageText, id) ? (id as Page) : 'trainer'
}
function buildSession(pool: Exercise[], p: Progress, mode: Mode, tag = '', limit?: number, review = false,options:FeedOptions={}): Session {
  const regular=mode==='auto'&&!review
  const deck = regular?autoDeck(pool,p,Date.now(),options):makeDeck(pool, mode, tag, p, limit, review)
  return {
    mode,
    tag,
    limit,
    review,
    deck: (mode==='auto'&&review?recommend(p.history,deck).deck:deck).map((q,i)=>!regular||i===0?stamp(q,mode,tag):q),
    index: 0,
    selected: [],
    result: null,
    serial: 0,
    frames: {},
  }
}
export default function App({ email,userId,scope }: { email:string; userId?:string;scope?:string }) {
  const cloud = useProgress(userId)
  if (!cloud.ready) return <Loading>Восстанавливаем прогресс…</Loading>
  return <GeminiProvider key={scope??userId} scope={scope}><Workspace email={email} cloud={cloud} userId={userId} /></GeminiProvider>
}
function Workspace({ email,cloud,userId }: { email:string; cloud:ReturnType<typeof useProgress>; userId?:string }) {
  const archiveError=useSyncExternalStore(subscribeArchive,archiveWarning,archiveWarning)
  const {data:raw,warning} = cloud
  const [page, setPage] = useState(currentPage)
  const [chat,setChat]=useState(()=>readChat(userId))
  const [unsaved,setUnsaved]=useState(false)
  const savedChat=useRef(chat)
  useEffect(()=>{
    function syncChat(event:StorageEvent){
      if(event.key!==chatKey(userId))return
      const latest=readChat(userId)
      savedChat.current=latest
      setChat(latest)
      setUnsaved(false)
    }
    window.addEventListener('storage',syncChat)
    return ()=>window.removeEventListener('storage',syncChat)
  },[userId])
  useEffect(()=>{
    if(chat===savedChat.current)return
    savedChat.current=chat
    setUnsaved(!saveChat(chat,userId))
  },[chat,userId])
  const night = useSyncExternalStore(subscribeTheme, readTheme)
  const [today, setToday] = useState(() => dayNumber(new Date()))
  useEffect(() => {
    let timer: number
    const refresh = () => {
      window.clearTimeout(timer)
      const now = new Date()
      setToday(dayNumber(now))
      const midnight = new Date(now.getFullYear(),now.getMonth(),now.getDate()+1)
      timer = window.setTimeout(refresh, midnight.getTime()-now.getTime())
    }
    refresh()
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [])
  const importKey=userId?keys.pool+'.'+userId:keys.pool
  const [extra, setExtra] = useState<Exercise[]>(() => uniqueImports(read(importKey, [])))
  const pool = useMemo(() => [...builtIn, ...extra], [extra])
  const tracked=useMemo(()=>pool.filter(q=>q.key!=='pending'),[pool])
  const progress=useMemo(()=>{
    const pending=new Set(pool.filter(q=>q.key==='pending').map(q=>q.id))
    const ordered=orderedAttempts(raw.history)
    return {...raw,history:ordered.filter(a=>!pending.has(a.id))}
  },[pool,raw])
  const pronounKey = 'zap.pronouns.' + (userId ?? 'local')
  const {correctionDays,...drills}=useDrillSync(pronounKey,userId)
  const yesterday = today - 1
  const reportHistory = useMemo(() => completedHistory(progress.history,today), [progress.history,today])
  const [archived,setArchived]=useState<JournalRow[]>([])
  const [legacy,setLegacy]=useState(()=>read<boolean>(pronounKey+'.legacyFeed',false)===true)
  const exposures=useMemo(()=>exposureIndex(archived),[archived])
  const feedOptions=useMemo(()=>({legacy,exposures,checks:archived}),[legacy,exposures,archived])
  useEffect(()=>{
    let active=true
    const mark=(event:Event)=>{
      const {profile,row}=(event as CustomEvent).detail
      if(profile===pronounKey)setArchived(old=>[...old,row])
    }
    window.addEventListener('learning-contact',mark)
    void readChecks(pronounKey).then(rows=>{
      if(!active)return
      // A local answer can finish while IndexedDB is reading the snapshot.
      setArchived(old=>{
        const merged=new Map([...old,...rows].map(r=>[r.uid,r]))
        return [...merged.values()].sort((a,b)=>a.date-b.date)
      })
    })
    return ()=>{active=false;window.removeEventListener('learning-contact',mark)}
  },[page,pronounKey,today])
  const corrected=useMemo(()=>{
    const markers=cardCorrections(pronounKey)
    return [...markers,...archivedCorrections(archived,markers)]
  },[pronounKey,correctionDays,archived])
  const daily = useMemo(() => activity(reportHistory,yesterday,tracked,correctionDays,corrected), [reportHistory,yesterday,tracked,correctionDays,corrected])
  const modeKey = 'zap.trainer.mode.' + (userId ?? 'local')
  const [minEnabled,setMin]=useState(()=>read(pronounKey+'.minimum',true))
  const [wordWarning,setWordWarning]=useState(false)
  const miniKey=modeKey+'.miniTopics'
  const labels=[proofLabel,...miniTopics.map(t=>t.label)]
  const fragments=microTasks.map(fragmentTopic)
  const options=[...labels,...fragments]
  const shared=useMemo(()=>userId?readFilters(raw.skips,options):undefined,[raw.skips,userId])
  const [localExcluded,setExcluded]=useState(()=>read<Task[]>(modeKey+'.excluded',[]))
  const excluded=shared?.excluded??localExcluded
  function share(filters:Filters){
    if(userId)cloud.commit(raw,encodeFilters(raw.skips,filters))
  }
  const parked=useRef<Session|undefined>(undefined)
  const shortDeck=useRef<Session|undefined>(undefined)
  function session(items:Exercise[],p:Progress,mode:Mode,tag='',limit?:number,review=false){
    const allowed=mode==='auto'?items.filter(q=>q.key!=='pending'&&!excluded.includes(q.taskNumber)):items
    return buildSession(allowed,p,mode,tag,limit,review,feedOptions)
  }
  function configure(next:Task[]){
    share({excluded:next,mini,wordAuto})
    setExcluded(next)
    write(modeKey+'.excluded',next)
    if(s.mode!=='auto')return
    const fresh=buildSession(tracked.filter(q=>!next.includes(q.taskNumber)&&(!s.light||shortCard(q))),progress,'auto','',undefined,false,feedOptions)
    setSession(prev=>alignAuto(prev,fresh.deck))
  }
  const [localMini,setMini]=useState(()=>read<string[]>(miniKey,[
    ...read<string[]>(modeKey+'.autoMini',labels.filter(label=>label!==pronounLabel||read(pronounKey+'.enabled',true))),
    ...(read(modeKey+'.quick',true)?fragments:[])
  ]).filter(x=>options.includes(x)))
  const mini=shared?.mini??localMini
  const quick=useMemo(()=>microTasks.filter(n=>mini.includes(fragmentTopic(n))),[mini])
  const short=useMemo(()=>mini.filter(x=>!x.startsWith('№')),[mini])
  const [localWordAuto,setWordAuto]=useState(()=>read(modeKey+'.wordAuto',true))
  const wordAuto=shared?.wordAuto??localWordAuto
  useEffect(()=>{
    // Migrate existing custom filters only after reading the account snapshot.
    if(userId&&cloud.synced&&!shared&&(excluded.length||mini.length!==options.length||!wordAuto))
      share({excluded,mini,wordAuto})
  },[userId,cloud.synced,shared])
  function changeMini(next:string[],words=wordAuto){
    share({excluded,mini:next,wordAuto:words})
    write(miniKey,next)
    setMini(next)
    const enabled=(c:NonNullable<Session['quizzes']>[number])=>
      'micro' in c?next.includes(fragmentTopic(c.task)):c.topic===vocabLabel?words:next.includes(c.topic)
    const filterMini=(prev:Session)=>{
      const current=prev.quizzes?.[prev.index]
      return {...prev,bonus:prev.bonus&&!!current&&enabled(current),bonusStart:prev.index,
        quizzes:Object.fromEntries(Object.entries(prev.quizzes??{}).filter(([,c])=>enabled(c)))}
    }
    setSession(filterMini)
    if(away.current)away.current=filterMini(away.current)
    if(parked.current)parked.current=filterMini(parked.current)
    if(shortDeck.current)shortDeck.current=filterMini(shortDeck.current)
  }
  const resumeKey=modeKey+'.resume'
  const autoKey=resumeKey+'.auto'
  const away=useRef<Session|undefined>(undefined)
  function refreshAuto(prev:Session){
    if(prev.mode!=='auto'||prev.review||prev.trial)return prev
    const items=tracked.filter(q=>!excluded.includes(q.taskNumber)&&(!prev.light||shortCard(q)))
    const ranked=autoDeck(items,progress,Date.now(),feedOptions)
    if(ranked.length)ranked[0]=stamp(ranked[0],'auto')
    return alignAuto(prev,ranked)
  }
  function resumeAuto(){
    const stored=away.current??restore(read(autoKey,null),'auto',pool,progress.history,
      (m,t,limit,review)=>session(pool,progress,m,t,limit,review))
    return stored&&refreshAuto(stored)
  }
  const [s, setSession] = useState(() => {
    const saved = read<unknown>(modeKey, 'auto')
    const mode = saved === 'vocab' || saved === 'mini' || saved === 'pronouns' || saved === 'saved' || saved === 'mistakes' || (saved === 'import' && extra.length)
      ? saved : pool.find(q => q.taskNumber === saved)?.taskNumber ?? 'auto'
    const restored=restore(read(resumeKey,null),mode,pool,progress.history,
      (m,t,limit,review)=>session(pool,progress,m,t,limit,review))
    const previous=restored?.trial?restored.returnTo:restored
    return previous?refreshAuto(previous):session(pool,progress,mode)
  })
  useEffect(()=>{setSession(prev=>refreshAuto(prev))},[feedOptions])
  const autoPool=useMemo(()=>tracked.filter(q=>!excluded.includes(q.taskNumber)&&(!s.light||shortCard(q))),[tracked,excluded,s.light])
  const elapsed=useRef<()=>number>(()=>0)
  useEffect(()=>{
    function save(){
      if(s.light)return
      const snapshot=checkpoint(s,elapsed.current())
      write(resumeKey,snapshot??null)
    }
    save()
    const hide=()=>{if(document.hidden)save()}
    document.addEventListener('visibilitychange',hide)
    window.addEventListener('pagehide',save)
    return ()=>{
      document.removeEventListener('visibilitychange',hide)
      window.removeEventListener('pagehide',save)
    }
  },[s,resumeKey])
  useEffect(() => { write(modeKey, s.mode) }, [modeKey, s.mode])
  const lastUpdate = useRef(cloud.remoteUpdate)
  useEffect(() => {
    if (lastUpdate.current === cloud.remoteUpdate) return
    lastUpdate.current = cloud.remoteUpdate
    // A slow restore should not replace a draft or remove previous cards.
    setSession(prev => {
      if(prev.mode==='auto'&&!prev.review)return refreshAuto(prev)
      const fresh = session(pool,progress,prev.mode,prev.tag,prev.limit,prev.review)
      if (untouched(prev))
        return {...fresh,serial:prev.serial+1}
      const deck = reconcileDeck(prev,fresh.deck,prev.mode==='saved'||prev.mode==='mistakes')
      return {...prev,deck}
    })
  },[cloud.remoteUpdate,pool,progress,excluded])
  const [theory, setTheory] = useState<Task|'pronouns'>(typeof s.mode === 'number' || s.mode==='pronouns' ? s.mode : 17)
  const [focus, setFocus] = useState('')
  useEffect(()=>{
    if(page==='settings'&&focus==='gemini')
      document.getElementById('gemini-settings')?.scrollIntoView({block:'center'})
  },[page,focus])
  useEffect(() => {
    document.documentElement.dataset.theme = night ? 'night' : 'day'
    document.querySelector('meta[name=theme-color]')?.setAttribute('content',night?'#1a1c19':'#faf8f2')
  }, [night])
  useEffect(() => {
    const pop = () => {
      setPage(currentPage())
      setFocus('')
    }
    window.addEventListener('popstate', pop)
    return () => window.removeEventListener('popstate', pop)
  }, [])
  const go = (next: Page, f = '') => {
    if (page !== next) history.pushState({}, '', '#' + next)
    setPage(next)
    setFocus(f)
    if (!f) window.scrollTo({ top: 0, behavior: 'instant' })
  }
  const start = (mode: Mode, tag = '', limit?: number, review = false) => {
    if(mode==='auto'&&s.mode==='auto'&&s.deck[s.index]&&!review&&page==='trainer'){
      if(s.light)toggleLight()
      return
    }
    if(mode!=='auto') leaveAuto()
    const previous=mode==='auto' && s.mode!=='auto' && !review ? resumeAuto() : undefined
    const next=previous??session(pool, progress, mode, tag, limit, review)
    setSession({...next,serial:s.serial+1})
    if (typeof mode === 'number' || mode==='pronouns') setTheory(mode)
    go('trainer')
  }
  function currentSession(){
    const item=s.deck[s.index]
    return item?{...s,frames:{...s.frames,[frameKey(item)]:{
      notes:s.notes,second:s.second,draft:s.draft,selected:s.selected,result:s.result,elapsed:elapsed.current(),
      hintUsed:s.hintUsed,confidence:s.confidence
    }}}:s
  }
  function leaveAuto(){
    if(s.mode!=='auto')return
    away.current=s.deck[s.index]?currentSession():undefined
    // Keep the regular session on disk even if the short feed is active.
    const regular=s.light?parked.current:away.current
    const frame=regular?.deck[regular.index] && regular.frames[frameKey(regular.deck[regular.index])]
    write(autoKey,regular?checkpoint(regular,frame?.elapsed)??null:null)
  }
  function toggleLight(){
    const current=currentSession()
    const target=s.light?parked:shortDeck
    if(s.light)shortDeck.current=current
    else{
      parked.current=current
      write(resumeKey,checkpoint(current,elapsed.current())??null)
    }
    const hold=parked.current
    const activeId=hold?.deck[hold.index]?.id
    const items=tracked.filter(q=>!excluded.includes(q.taskNumber)&&(s.light||shortCard(q)&&q.id!==activeId))
    const fresh=buildSession(items,progress,'auto','',undefined,false,feedOptions)
    const saved=target.current
    const next=saved?alignAuto(saved,fresh.deck):fresh
    setSession({...next,light:!s.light,serial:s.serial+1})
  }
  const commit = (next:Progress) => {
    cloud.commit(next)
    setToday(dayNumber(new Date()))
  }
  const save = (id: string) => {
    const next = {
      ...raw,
      saved: progress.saved.includes(id) ? progress.saved.filter((k) => k !== id) : [...progress.saved, id],
    }
    commit(next)
    if (s.mode === 'saved' && !s.trial) {
      const fresh = session(pool, {...progress, saved: next.saved}, 'saved')
      if (page === 'saved' && s.deck[s.index]?.id === id) {
        setSession({...fresh, serial: s.serial + 1})
      } else {
        setSession({...s, deck: reconcileDeck(s, fresh.deck, true)})
      }
    }
  }
  const saved = page === 'saved' ? makeDeck(pool, 'saved', '', progress) : []
  const counts = useMemo(() => coverage(tracked,reportHistory), [reportHistory,tracked])
  const liveCounts = useMemo(() => coverage(tracked,progress.history), [progress.history,tracked])
  const solved = counts.reduce((total, t) => total + t.solved, 0)
  const totalKey=modeKey+'.allProgress'
  const [totalOpen,setTotalOpen]=useState(()=>read(totalKey,true))
  const active = page === 'sources' ? 'settings' : page
  return (
    <>
      <main data-page={page} className={page === 'trainer' ? 'training-page' : undefined}>
        {page === 'sources' && (
          <button className="link back-settings" onClick={() => go('settings')}><ArrowLeft /> Настройки</button>
        )}
        {page !== 'trainer' && <div className={'heading heading-' + page}>
          <div>
            <h1>{pageText[page][0]}</h1>
            {pageText[page][1] && <p>{pageText[page][1]}</p>}
          </div>
        </div>}
        {(warning||archiveError) && <p role="alert">{warning||archiveError}</p>}
        {wordWarning&&<p role="alert">Не удалось пополнить словарик. Проверьте свободное место на устройстве.</p>}
        <div className="trainer-root" hidden={page !== 'trainer'}>
          <Trainer
            feedOptions={feedOptions}
            pronounKey={pronounKey}
            wordAuto={wordAuto}
            autoMini={short}
            quickAuto={quick}
            minEnabled={minEnabled}
            toggleLight={toggleLight}
            liveCounts={liveCounts}
            elapsed={elapsed}
            state={s}
            visible={page === 'trainer'}
            update={(p) => setSession((prev) => ({ ...prev, ...p }))}
            pool={s.mode==='auto'?autoPool:pool}
            progress={progress}
            counts={counts}
            saved={progress.saved}
            save={save}
            start={start}
            record={a=>{
              commit({...raw,history:[...raw.history,a]})
              if(a.task===9&&a.notes){
                for(const word of automaticWords(progress.history,a,vocabulary(pronounKey))){
                  if(!saveWord(pronounKey,word.word+':'+word.pos,{level:-1,due:today},word))setWordWarning(true)
                }
              }
            }}
            openChat={pending=>{setChat(current=>({...current,pending}));go('chat')}}
            openStats={() => go('stats')}
            showTheory={(tag) => {
              setTheory(byTag.get(tag)!.task)
              go('theory', tag)
            }}
          />
        </div>
        <GeminiChat chat={chat} setChat={setChat} visible={page==='chat'} unsaved={unsaved}
          settings={()=>go('settings','gemini')}/>
        {page === 'theory' && (
          <Suspense fallback={<p>Загружаем теорию…</p>}><Theory key={theory}
            task={theory}
            counts={counts}
            pick={(n) => {
              setTheory(n)
              setFocus('')
            }}
            focus={focus}
            start={start}
          /></Suspense>
        )}
        {page === 'stats' && <>
          <Stats checks={archived} live={progress.history} daily={daily} streak={activity(progress.history,today,tracked,correctionDays,corrected)} progress={{...progress,history:reportHistory}} start={start} storage={pronounKey} />
          <details className="sheet block all-progress" open={totalOpen} onToggle={e=>{
            setTotalOpen(e.currentTarget.open)
            write(totalKey,e.currentTarget.open)
          }}>
            <summary>Прогресс за всё время</summary>
            <div>{counts.map(t => <span key={t.task}><b>№{t.task}</b> {t.solved}/{t.total}</span>)}</div>
            <p className="profile-total">Решено {solved} из {tracked.length} заданий</p>
          </details>
        </>}
        {page === 'saved' && (
          <Saved items={saved} remove={save} practice={(index) => {
            leaveAuto()
            const deck = [...saved.slice(index), ...saved.slice(0,index)]
            setSession({...session(pool,progress,'saved'), deck, serial:s.serial+1})
            go('trainer')
          }} />
        )}
        {page === 'settings' && (
          <>
          <Account email={email} flush={cloud.flush} />
          <details className="sheet block auto-prefs"><summary>Номера в «Авто» · {26-excluded.length} из 26</summary>
          <p>Выберите номера для ленты. {userId&&'Номера, темы мини-тренировок и показ словарика синхронизируются с аккаунтом.'} Вручную доступны все задания.</p>
          <div className="buttons">{ALL_TASKS.map(t=><button className="chip" key={t} title={titles[t]} aria-pressed={!excluded.includes(t)}
            disabled={excluded.length===25&&!excluded.includes(t)}
            onClick={()=>configure(excluded.includes(t)?excluded.filter(x=>x!==t):[...excluded,t])}>№{t}</button>)}</div>
          <button className="link" onClick={()=>configure([])}>Включить все номера</button>
          <button role="switch" className="setting" aria-checked={wordAuto} onClick={()=>{
            write(modeKey+'.wordAuto',!wordAuto)
            setWordAuto(!wordAuto)
            changeMini(mini,!wordAuto)
          }}><BookOpen/><span>Мой словарик<small>Показывать слова, которые пора повторить</small></span><i aria-hidden="true"/></button>
          <h3>Мини-тренировки · {mini.length} из {options.length}</h3>
          <p>Темы чередуются между заданиями ЕГЭ. Ошибки и повторения получают приоритет. Мини-тренировки не влияют на прогноз и статистику ЕГЭ.</p>
          <div className="buttons">{options.map(label=><button className="chip" key={label} aria-pressed={mini.includes(label)}
            onClick={()=>changeMini(mini.includes(label)?mini.filter(x=>x!==label):[...mini,label])}>{label}</button>)}</div>
          <button className="link" onClick={()=>changeMini(mini.length===options.length?[]:options)}>
            {mini.length===options.length?'Отключить все мини-тренировки':'Включить все мини-тренировки'}</button></details>
          {drills.failed&&<p role="status">Словарик и прогресс мини-тренировок пока сохранены только на устройстве. Повторите синхронизацию.</p>}
          <Settings syncedAt={cloud.syncedAt} storage={pronounKey} minEnabled={minEnabled} legacy={legacy}
            toggleLegacy={()=>{write(pronounKey+'.legacyFeed',!legacy);setLegacy(!legacy)}}
            toggleMin={()=>{write(pronounKey+'.minimum',!minEnabled);setMin(!minEnabled)}}
            sync={userId ? async()=>{drills.retry();await cloud.sync()} : undefined} status={cloud.status} night={night} toggle={toggleTheme} progress={raw}
            size={pool.length} sources={() => go('sources')}
            commit={p => {
              commit(p)
              setSession({...session(pool, p, s.mode, s.tag, s.limit), serial:s.serial + 1})
            }}
          /></>
        )}
        {page === 'sources' && (
          <Sources
            extra={extra}
            practice={() => start('import')}
            commit={(next) => {
              if (!write(importKey, next))
                throw Error('Нет места для импорта. Попробуйте файл меньшего размера.')
              setExtra(next)
              setSession({
                ...session([...builtIn, ...next], progress, s.mode, s.tag, s.limit),
                serial: s.serial + 1,
              })
            }}
          />
        )}
      </main>
      <div className="workspace-rail">
      <nav className="dock" aria-label="Основное меню">
        {nav.map(([key,label,Icon]) => (
          <a href={'#'+key} key={key} title={label} aria-label={label}
            className={key === 'trainer' ? 'dock-trainer' : undefined}
            aria-current={active === key ? 'page' : undefined}
            onClick={e => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
              e.preventDefault()
              go(key)
            }}>
            <Icon aria-hidden="true" /><span className="desktop-only">{label}</span>
          </a>
        ))}
      </nav>
      {(page==='trainer'||page==='theory') && <TaskRail counts={counts} theory={page==='theory'}
        mode={page==='theory'?theory:s.mode} choose={mode=>{
          if(page==='theory' && (typeof mode==='number'||mode==='pronouns')){
            setFocus('')
            setTheory(mode)
            window.scrollTo({top:0,behavior:'instant'})
          } else start(mode)
        }} />}
      <button className="rail-progress" onClick={()=>go('stats')}>
        <span>Решено <b>{solved} из {tracked.length}</b></span>
        <progress value={solved} max={tracked.length} />
      </button>
      </div>
    </>
  )
}

function subscribeArchive(update:()=>void){
  window.addEventListener('archive-warning',update)
  return ()=>window.removeEventListener('archive-warning',update)
}
