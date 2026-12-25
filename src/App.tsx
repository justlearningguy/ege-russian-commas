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
export default function App({ email,userId }: { email:string; userId?:string }) {
  const cloud = useProgress(userId)
  if (!cloud.ready) return <p className="auth-loading" role="status">Восстанавливаем прогресс…</p>
  return <Workspace email={email} cloud={cloud} userId={userId} />
}
function Workspace({ email,cloud,userId }: { email:string; cloud:ReturnType<typeof useProgress>; userId?:string }) {
  const {data:raw,warning} = cloud
  const [page, setPage] = useState(currentPage)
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
  const miniKey=modeKey+'.autoMini'
  const [mini,setMini]=useState(()=>read<string[]>(miniKey,miniTopics.map(t=>t.label)
    .filter(label=>label!==pronounLabel||read(pronounKey+'.enabled',true))))
  const [wordAuto,setWordAuto]=useState(()=>read(modeKey+'.wordAuto',true))
  function changeMini(next:string[],words=wordAuto){
    write(miniKey,next)
    setMini(next)
    setSession(prev=>({...prev,bonus:prev.bonus&&(prev.quizzes?.[prev.index]?.topic===vocabLabel?words:next.includes(prev.quizzes?.[prev.index]?.topic??'')),bonusStart:prev.index,
      quizzes:Object.fromEntries(Object.entries(prev.quizzes??{}).filter(([i,c])=>Number(i)<prev.index||(c.topic===vocabLabel?words:next.includes(c.topic))))}))
  }
  const [s, setSession] = useState(() => {
    const saved = read<unknown>(modeKey, 'auto')
    const mode = saved === 'vocab' || saved === 'mini' || saved === 'pronouns' || saved === 'saved' || saved === 'mistakes' || (saved === 'import' && extra.length)
      ? saved : pool.find(q => q.taskNumber === saved)?.taskNumber ?? 'auto'
    return session(pool, progress, mode)
  })
  useEffect(() => { write(modeKey, s.mode) }, [modeKey, s.mode])
  const lastUpdate = useRef(cloud.remoteUpdate)
  useEffect(() => {
    if (lastUpdate.current === cloud.remoteUpdate) return
    lastUpdate.current = cloud.remoteUpdate
    // A slow restore should not replace a draft or remove previous cards.
    setSession(prev => {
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
            autoMini={mini}
            today={daily.count(today)} practiced={daily.practiced(today)}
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
            record={(a,ids) => commit({ ...raw, history: [...raw.history, a] },ids)}
            openStats={() => go('stats')}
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
          <Account email={email} flush={cloud.flush} />
          <Stats daily={daily} progress={progress} start={start} />
          <section className="sheet block all-progress">
            <h2>Прогресс за всё время</h2>
            <div>{counts.map(t => <span key={t.task}><b>№{t.task}</b> {t.solved}/{t.total}</span>)}</div>
            <p className="profile-total">Решено {solved} из {tracked.length} заданий</p>
          </section>
        </>}
        {page === 'saved' && (
          <Saved items={saved} remove={save} practice={(index) => {
            const deck = [...saved.slice(index), ...saved.slice(0,index)]
            setSession({...session(pool,progress,'saved'), deck, serial:s.serial+1})
            go('trainer')
          }} />
        )}
        {page === 'settings' && (
          <><details className="sheet block auto-prefs"><summary>Номера в «Авто» · {26-excluded.length} из 26</summary>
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
          <h3>Мини-тренировки · {mini.length} из {miniTopics.length}</h3>
          <p>Темы чередуются между заданиями ЕГЭ. Ошибки и повторения получают приоритет. Мини-тренировки не влияют на прогноз и статистику ЕГЭ.</p>
          <div className="buttons">{miniTopics.map(({label})=><button className="chip" key={label} aria-pressed={mini.includes(label)}
            onClick={()=>changeMini(mini.includes(label)?mini.filter(x=>x!==label):[...mini,label])}>{label}</button>)}</div>
          <button className="link" onClick={()=>changeMini(mini.length===miniTopics.length?[]:miniTopics.map(t=>t.label))}>
            {mini.length===miniTopics.length?'Отключить все мини-тренировки':'Включить все мини-тренировки'}</button></details>
          {drills.failed&&<p role="status">Словарик и прогресс мини-тренировок пока сохранены только на устройстве. Повторите синхронизацию.</p>}
          <Settings sync={userId ? async()=>{drills.retry();await cloud.sync()} : undefined} status={cloud.status} night={night} toggle={() => setNight(!night)} progress={raw}
            size={pool.length} current={s.deck[s.index]} sources={() => go('sources')}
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
