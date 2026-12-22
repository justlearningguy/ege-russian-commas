import './desktop.css'
import { TaskRail } from './components/TaskRail'
import { useProgress } from './sync/useProgress'
import { useEffect, useState, useMemo, useRef } from 'react'
import { Account } from './auth/AuthGate'
import { BookOpen, PencilLine, Bookmark, UserRound, Settings as Gear, ArrowLeft } from 'lucide-react'
import { Settings } from './components/Settings'
import { Saved } from './components/Saved'
import { type Page, type Progress, type Mode, type Task, type Exercise } from './engine/model'
import { keys, read, write, builtIn, uniqueImports } from './engine/storage'
import { reconcileDeck } from './engine/feed'
import { makeDeck, coverage } from './engine/training'
import { byTag } from './rules'
import { Trainer, type Session } from './components/Trainer'
import { Theory } from './components/Theory'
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
function session(pool: Exercise[], p: Progress & {skips?:string[]}, mode: Mode, tag = '', limit?: number, review = false): Session {
  const deck = makeDeck(pool, mode, tag, p, limit, review)
  const ids = mode === 'auto' ? p.skips ?? [] : []
  const skips = Array.isArray(ids) ? ids.slice(-12).flatMap(id => pool.find(q => q.id === id) ?? []) : []
  return {
    skips,
    mode,
    tag,
    limit,
    review,
    deck: mode === 'auto' ? recommend(p.history, deck, Date.now(), skips).deck : deck,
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
  const {data:progress,warning} = cloud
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
  const daily = useMemo(() => activity(progress.history,today,pool), [progress.history,today,pool])
  const modeKey = 'zap.trainer.mode.' + (userId ?? 'local')
  const pronounKey = 'zap.pronouns.' + (userId ?? 'local')
  const [pronouns,setPronouns] = useState(()=>read(pronounKey+'.enabled',false))
  const [s, setSession] = useState(() => {
    const saved = read<unknown>(modeKey, 'auto')
    const mode = saved === 'pronouns' || saved === 'saved' || saved === 'mistakes' || (saved === 'import' && extra.length)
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
      ...progress,
      saved: progress.saved.includes(id) ? progress.saved.filter((k) => k !== id) : [...progress.saved, id],
    })
  const saved = page === 'saved' ? makeDeck(pool, 'saved', '', progress) : []
  const counts = useMemo(() => coverage(pool,progress.history), [progress.history,pool])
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
            pronouns={pronouns}
            today={daily.count(today)} practiced={daily.practiced(today)}
            state={s}
            visible={page === 'trainer'}
            update={(p) => setSession((prev) => ({ ...prev, ...p }))}
            pool={pool}
            progress={progress}
            counts={counts}
            saved={progress.saved}
            save={save}
            start={start}
            remember={ids => commit(progress,ids)}
            record={(a,ids) => commit({ ...progress, history: [...progress.history, a] },ids)}
            openStats={() => go('stats')}
            showTheory={(tag) => {
              setTheory(byTag.get(tag)!.task)
              go('theory', tag)
            }}
          />
        </div>
        {page === 'theory' && (
          <Theory key={theory}
            task={theory}
            counts={counts}
            pick={(n) => {
              setTheory(n)
              setFocus('')
            }}
            focus={focus}
            start={start}
          />
        )}
        {page === 'stats' && <>
          <Account email={email} flush={cloud.flush} />
          <Stats daily={daily} progress={progress} start={start} />
          <section className="sheet block all-progress">
            <h2>Прогресс за всё время</h2>
            <div>{counts.map(t => <span key={t.task}><b>№{t.task}</b> {t.solved}/{t.total}</span>)}</div>
            <p className="profile-total">Решено {solved} из {pool.length} заданий</p>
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
          <Settings pronouns={pronouns} togglePronouns={()=>{
            write(pronounKey+'.enabled',!pronouns)
            setPronouns(!pronouns)
            setSession(prev=>({...prev,bonus:false,bonusStart:prev.index,quizzes:{}}))
          }} sync={userId ? cloud.sync : undefined} status={cloud.status} night={night} toggle={() => setNight(!night)} progress={progress}
            size={pool.length} current={s.deck[s.index]} sources={() => go('sources')}
            commit={p => {
              commit(p)
              setSession({...session(pool, {...p,skips:progress.skips}, s.mode, s.tag, s.limit), serial:s.serial + 1})
            }}
          />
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
        <span>Решено <b>{solved} из {pool.length}</b></span>
        <progress value={solved} max={pool.length} />
      </button>
      </div>
    </>
  )
}
