import {checkpoint,restore} from './engine/resume'
import {GeminiProvider} from './components/Gemini'
import {GameSummary} from './components/Game'
import {journey,challengeDeck,recordGoalCompletion} from './engine/game'
import {fragmentTopic,microTasks} from './engine/micro'
import {vocabLabel} from './engine/vocabulary'
import {miniTopics,pronounLabel} from './engine/mini'
import {useDrillSync} from './sync/drills'
import './desktop.css'
import { TaskRail } from './components/TaskRail'
import { useProgress } from './sync/useProgress'
import { lazy,Suspense,useEffect, useState, useMemo, useRef } from 'react'
import { Account } from './auth/AuthGate'
import { BookOpen, PencilLine, Bookmark, UserRound, Settings as Gear, ArrowLeft } from 'lucide-react'
import { Settings } from './components/Settings'
import { Saved } from './components/Saved'
import { ALL_TASKS,titles,type Page, type Progress, type Mode, type Task, type Exercise } from './engine/model'
import { keys, read, write, builtIn, uniqueImports } from './engine/storage'
import { reconcileDeck } from './engine/feed'
import { makeDeck, coverage } from './engine/training'
import { byTag } from './rules'
import { Trainer, type Session } from './components/Trainer'
const Theory=lazy(()=>import('./components/Theory').then(m=>({default:m.Theory})))
import { recommend } from './engine/recommendation'
import { activity, dayNumber } from './engine/activity'
import { Stats } from './components/Analytics'
import { Sources } from './components/Sources'

const nav = [
  ['theory', 'Теория', BookOpen],
  ['saved', 'Закладки', Bookmark],
  ['trainer', 'Тренажёр', PencilLine],
  ['stats', 'Профиль', UserRound],
  ['settings', 'Настройки', Gear],
] as const
const pageText: Record<Page, [string, string]> = {
  trainer: ['Тренажёр', ''],
  theory: ['Теория', ''],
  stats: ['Профиль', ''],
  saved: ['Закладки', 'Сохранённые задания'],
  settings: ['Настройки', 'Оформление, источники и перенос прогресса'],
  sources: ['Источники и база', 'Источники, проверка ответов и импорт заданий'],
}
function currentPage(): Page {
  const id = location.hash.slice(1)
  return Object.hasOwn(pageText, id) ? (id as Page) : 'trainer'
}
function buildSession(pool: Exercise[], p: Progress & {skips?:string[]}, mode: Mode, tag = '', limit?: number, review = false,skipCounts={}): Session {
  const deck = makeDeck(pool, mode, tag, p, limit, review)
  const ids = mode === 'auto' ? p.skips ?? [] : []
  const skips = Array.isArray(ids) ? ids.slice(-12).flatMap(id => pool.find(q => q.id === id) ?? []) : []
  return {
    skips,
    mode,
    tag,
    limit,
    review,
    deck: mode === 'auto' ? recommend(p.history, deck, Date.now(), skips,false,[],skipCounts).deck : deck,
    index: 0,
    selected: [],
    result: null,
    serial: 0,
    frames: {},
  }
}
export default function App({ email,userId,scope }: { email:string; userId?:string;scope?:string }) {
  const cloud = useProgress(userId)
  if (!cloud.ready) return <p className="auth-loading" role="status">Восстанавливаем прогресс…</p>
  return <GeminiProvider key={scope??userId} scope={scope}><Workspace email={email} cloud={cloud} userId={userId} /></GeminiProvider>
}
function Workspace({ email,cloud,userId }: { email:string; cloud:ReturnType<typeof useProgress>; userId?:string }) {
  const {data:raw,warning} = cloud
  const [page, setPage] = useState(currentPage)
  const [motion,setMotion]=useState(()=>read('zap.motion',true))
  const [confidence,setConfidence]=useState(()=>read('zap.confidence',false))
  useEffect(()=>{
    document.documentElement.dataset.motion=motion?'on':'off'
    write('zap.motion',motion)
  },[motion])
  const [night, setNight] = useState(() => read(keys.theme, false))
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
  const [extra, setExtra] = useState<Exercise[]>(() => uniqueImports(read(keys.pool, [])))
  const pool = useMemo(() => [...builtIn, ...extra], [extra])
  const tracked=useMemo(()=>pool.filter(q=>q.key!=='pending'),[pool])
  const progress=useMemo(()=>{
    const pending=new Set(pool.filter(q=>q.key==='pending').map(q=>q.id))
    return {...raw,history:raw.history.filter(a=>!pending.has(a.id))}
  },[pool,raw])
  const daily = useMemo(() => activity(progress.history,today,tracked), [progress.history,today,tracked])
  const game=useMemo(()=>journey(progress.history,today),[progress.history,today])
  const modeKey = 'zap.trainer.mode.' + (userId ?? 'local')
  const pronounKey = 'zap.pronouns.' + (userId ?? 'local')
  const drills=useDrillSync(pronounKey,userId)
  const [excluded,setExcluded]=useState(()=>read<Task[]>(modeKey+'.excluded',[]))
  const autoPool=useMemo(()=>tracked.filter(q=>!excluded.includes(q.taskNumber)),[tracked,excluded])
  function session(items:Exercise[],p:Progress & {skips?:string[]},mode:Mode,tag='',limit?:number,review=false){
    const allowed=mode==='auto'?items.filter(q=>q.key!=='pending'&&!excluded.includes(q.taskNumber)):items
    return buildSession(allowed,p,mode,tag,limit,review,read(pronounKey+'.skipCounts',{}))
  }
  function configure(next:Task[]){
    setExcluded(next)
    write(modeKey+'.excluded',next)
    if(s.mode!=='auto')return
    const fresh=buildSession(tracked.filter(q=>!next.includes(q.taskNumber)),progress,'auto','',undefined,false,read(pronounKey+'.skipCounts',{}))
    const current=s.deck[s.index]
    if(!current||next.includes(current.taskNumber))setSession({...fresh,serial:s.serial+1})
    else setSession({...s,deck:reconcileDeck(s,fresh.deck,true)})
  }
  const miniKey=modeKey+'.miniTopics'
  const labels=miniTopics.map(t=>t.label)
  const fragments=microTasks.map(fragmentTopic)
  const options=[...labels,...fragments]
  const [mini,setMini]=useState(()=>read<string[]>(miniKey,[
    ...read<string[]>(modeKey+'.autoMini',labels.filter(label=>label!==pronounLabel||read(pronounKey+'.enabled',true))),
    ...(read(modeKey+'.quick',true)?fragments:[])
  ]).filter(x=>options.includes(x)))
  const quick=useMemo(()=>microTasks.filter(n=>mini.includes(fragmentTopic(n))),[mini])
  const short=useMemo(()=>mini.filter(x=>!x.startsWith('№')),[mini])
  const [wordAuto,setWordAuto]=useState(()=>read(modeKey+'.wordAuto',true))
  function changeMini(next:string[],words=wordAuto){
    write(miniKey,next)
    setMini(next)
    const enabled=(c:NonNullable<Session['quizzes']>[number])=>
      'micro' in c?next.includes(fragmentTopic(c.task)):c.topic===vocabLabel?words:next.includes(c.topic)
    setSession(prev=>{
      const current=prev.quizzes?.[prev.index]
      return {...prev,bonus:prev.bonus&&!!current&&enabled(current),bonusStart:prev.index,
        quizzes:Object.fromEntries(Object.entries(prev.quizzes??{}).filter(([,c])=>enabled(c)))}
    })
  }
  const resumeKey=modeKey+'.resume'
  const [s, setSession] = useState(() => {
    const saved = read<unknown>(modeKey, 'auto')
    const mode = saved === 'vocab' || saved === 'mini' || saved === 'pronouns' || saved === 'saved' || saved === 'mistakes' || (saved === 'import' && extra.length)
      ? saved : pool.find(q => q.taskNumber === saved)?.taskNumber ?? 'auto'
    return restore(read(resumeKey,null),mode,pool,progress.history,
      (m,t,limit,review)=>session(pool,progress,m,t,limit,review))??session(pool,progress,mode)
  })
  const elapsed=useRef<()=>number>(()=>0)
  useEffect(()=>{
    function save(){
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
  useEffect(() => { if(!s.trial)write(modeKey, s.mode) }, [modeKey, s.mode,s.trial])
  const lastUpdate = useRef(cloud.remoteUpdate)
  useEffect(() => {
    if (lastUpdate.current === cloud.remoteUpdate) return
    lastUpdate.current = cloud.remoteUpdate
    // A slow restore should not replace a draft or remove previous cards.
    setSession(prev => {
      if(prev.trial)return prev
      const fresh = session(pool,progress,prev.mode,prev.tag,prev.limit,prev.review)
      if (!prev.bonus && !prev.index && !prev.draft && !prev.selected.length && !prev.result && !Object.keys(prev.frames).length)
        return {...fresh,serial:prev.serial+1}
      const deck = reconcileDeck(prev,fresh.deck,prev.mode==='saved'||prev.mode==='mistakes')
      return {...prev,deck,skips:fresh.skips}
    })
  },[cloud.remoteUpdate,pool,progress])
  const [theory, setTheory] = useState<Task|'pronouns'>(typeof s.mode === 'number' || s.mode==='pronouns' ? s.mode : 17)
  const [focus, setFocus] = useState('')
  useEffect(() => {
    document.documentElement.dataset.theme = night ? 'night' : 'day'
    write(keys.theme, night)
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
    setSession({ ...session(pool, progress, mode, tag, limit, review), serial: s.serial + 1 })
    if (typeof mode === 'number' || mode==='pronouns') setTheory(mode)
    go('trainer')
  }
  function launchTrial(block:number){
    const deck=challengeDeck(tracked,progress.history,block)
    setSession({...buildSession([],progress,'saved'),deck,trial:{block,id:crypto.randomUUID()},returnTo:s.returnTo??s,serial:s.serial+1})
    go('trainer')
  }
  function resumeTraining(){
    if(s.deck[s.index])go('trainer')
    else start('auto')
  }
  function practice(mode:Mode,tag='',ids?:Set<string>){
    if(ids){
      const deck=tracked.filter(q=>ids.has(q.id))
      setSession({...buildSession([],progress,mode),deck,serial:s.serial+1})
      go('trainer')
      return
    }
    start(mode,tag)
    if(typeof mode!=='number')return
    const deck=tracked.filter(q=>q.taskNumber===mode&&(!tag||q.ruleTags.includes(tag)))
    const last=new Map(progress.history.map(a=>[a.id,a]))
    const priority=(q:Exercise)=>last.get(q.id)?.correct===false?0:!last.has(q.id)?1:2
    deck.sort((a,b)=>priority(a)-priority(b)||(last.get(a.id)?.date??0)-(last.get(b.id)?.date??0))
    if(deck.length)setSession({...buildSession([],progress,mode,tag),deck,serial:s.serial+1})
  }
  const commit = (next:Progress, skips?:string[]) => {
    cloud.commit(next,skips)
    setToday(dayNumber(new Date()))
  }
  const save = (id: string) =>
    commit({
      ...raw,
      saved: progress.saved.includes(id) ? progress.saved.filter((k) => k !== id) : [...progress.saved, id],
    })
  const saved = page === 'saved' ? makeDeck(pool, 'saved', '', progress) : []
  const counts = useMemo(() => coverage(tracked,progress.history), [progress.history,tracked])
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
        {warning && <p role="alert">{warning}</p>}
        <div className="trainer-root" hidden={page !== 'trainer'}>
          <Trainer
            pronounKey={pronounKey}
            wordAuto={wordAuto}
            autoMini={short}
            quickAuto={quick}
            askConfidence={confidence}
            retryTrial={deck=>setSession({...buildSession([],progress,'mistakes'),deck,serial:s.serial+1})}
            exitTrial={()=>{
              const prev=s.returnTo
              if(!prev)return start('auto')
              const deck=prev.mode==='auto'?reconcileDeck(prev,makeDeck(autoPool,'auto','',progress),true):prev.deck
              setSession({...prev,deck,serial:s.serial+1})
            }}
            today={daily.count(today)} practiced={daily.practiced(today)}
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
            remember={ids => commit(raw,ids)}
            record={(a,ids) => commit({ ...raw, history: [...raw.history, recordGoalCompletion(progress.history,a)] },ids)}
            openSettings={()=>go('settings')} openStats={() => go('stats')}
            showTheory={(tag) => {
              setTheory(byTag.get(tag)!.task)
              go('theory', tag)
            }}
          />
        </div>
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
          <GameSummary start={practice} game={game} history={progress.history} pool={tracked}
            activeBlock={s.trial?.block} resume={resumeTraining} trial={launchTrial}/>
          <Stats daily={daily} progress={progress} start={start} />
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
            const deck = [...saved.slice(index), ...saved.slice(0,index)]
            setSession({...session(pool,progress,'saved'), deck, serial:s.serial+1})
            go('trainer')
          }} />
        )}
        {page === 'settings' && (
          <>
          <Account email={email} flush={cloud.flush} />
          <details className="sheet block auto-prefs"><summary>Номера в «Авто» · {26-excluded.length} из 26</summary>
          <p>Выберите номера для ленты на этом устройстве. Вручную доступны все задания.</p>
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
          <Settings motion={motion} toggleMotion={()=>setMotion(!motion)}
            confidence={confidence} toggleConfidence={()=>{write('zap.confidence',!confidence);setConfidence(!confidence)}}
            sync={userId ? async()=>{drills.retry();await cloud.sync()} : undefined} status={cloud.status} night={night} toggle={() => setNight(!night)} progress={raw}
            size={pool.length} sources={() => go('sources')}
            commit={p => {
              commit(p)
              setSession({...session(pool, {...p,skips:progress.skips}, s.mode, s.tag, s.limit), serial:s.serial + 1})
            }}
          /></>
        )}
        {page === 'sources' && (
          <Sources
            extra={extra}
            practice={() => start('import')}
            commit={(next) => {
              if (!write(keys.pool, next))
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
      {(page==='trainer'&&!s.trial||page==='theory') && <TaskRail counts={counts} theory={page==='theory'}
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
