import { useEffect, useState, useMemo } from 'react'
import { createRoot } from 'react-dom/client'
import { BookOpen, PencilLine, Bookmark, UserRound, Settings as Gear, ArrowLeft } from 'lucide-react'
import { Settings } from './components/Settings'
import { Saved } from './components/Saved'
import '@fontsource-variable/onest'
import './style.css'
import { type Page, type Progress, type Mode, type Task, type Exercise } from './engine/model'
import { keys, read, write, base, uniqueImports, migrateProgress } from './engine/storage'
import { makeDeck, coverage } from './engine/training'
import { byTag } from './rules'
import { Trainer, type Session } from './components/Trainer'
import { Theory } from './components/Theory'
import { lexicalPool } from './engine/lexicon'
import { paronymPool } from './engine/paronyms'
import { stressPool } from './engine/stress'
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
function session(pool: Exercise[], p: Progress, mode: Mode, tag = '', limit?: number, review = false): Session {
  const deck = makeDeck(pool, mode, tag, p, limit, review)
  const ids = mode === 'auto' ? read<string[]>(keys.autoSkips, []) : []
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
function App() {
  const [page, setPage] = useState(currentPage)
  const [night, setNight] = useState(() => read(keys.theme, false))
  const [progress, setProgress] = useState<Progress>(() => migrateProgress(read(keys.progress, { history: [], saved: [] })))
  const [today, setToday] = useState(() => dayNumber(new Date()))
  useEffect(() => {
    const refresh = () => setToday(dayNumber(new Date()))
    const timer = window.setInterval(refresh, 30000)
    window.addEventListener('focus', refresh)
    return () => { clearInterval(timer); window.removeEventListener('focus', refresh) }
  }, [])
  const daily = useMemo(() => activity(progress.history,today), [progress.history,today])
  const [extra, setExtra] = useState<Exercise[]>(() => uniqueImports(read(keys.pool, [])))
  const pool = [...base, ...stressPool, ...paronymPool, ...lexicalPool, ...extra]
  const [s, setSession] = useState(() => session(pool, progress, 17))
  const [theory, setTheory] = useState<Task>(17)
  const [focus, setFocus] = useState('')
  const [warning, warn] = useState('')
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
  useEffect(() => {
    document.title = pageText[page][0] + ' · Запятая'
  }, [page])
  const go = (next: Page, f = '') => {
    if (page !== next) history.pushState({}, '', '#' + next)
    setPage(next)
    setFocus(f)
    if (!f) window.scrollTo({ top: 0, behavior: 'instant' })
  }
  const start = (mode: Mode, tag = '', limit?: number, review = false) => {
    setSession({ ...session(pool, progress, mode, tag, limit, review), serial: s.serial + 1 })
    if (typeof mode === 'number') setTheory(mode)
    go('trainer')
  }
  const commit = (next: Progress) => {
    if (!write(keys.progress, next)) warn('Браузер не смог сохранить прогресс. Скачайте JSON в настройках.')
    setToday(dayNumber(new Date()))
    setProgress(next)
  }
  const save = (id: string) =>
    commit({
      ...progress,
      saved: progress.saved.includes(id) ? progress.saved.filter((k) => k !== id) : [...progress.saved, id],
    })
  const saved = page === 'saved' ? makeDeck(pool, 'saved', '', progress) : []
  const counts = useMemo(() => coverage([...base, ...stressPool, ...paronymPool, ...lexicalPool, ...extra],progress.history), [progress.history,extra])
  const solved = counts.reduce((total, t) => total + t.solved, 0)
  const active = page === 'sources' ? 'settings' : page
  return (
    <>
      <main className={page === 'trainer' ? 'training-page' : undefined}>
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
            today={daily.count(today)}
            state={s}
            visible={page === 'trainer'}
            update={(p) => setSession((prev) => ({ ...prev, ...p }))}
            pool={pool}
            progress={progress}
            counts={counts}
            saved={progress.saved}
            save={save}
            start={start}
            record={(a) => commit({ ...progress, history: [...progress.history, a] })}
            openStats={() => go('stats')}
            showTheory={(tag) => {
              setTheory(byTag.get(tag)!.task)
              go('theory', tag)
            }}
          />
        </div>
        {page === 'theory' && (
          <Theory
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
          <Stats daily={daily} progress={progress} start={start} />
          <p className="profile-total">Решено {solved} из {pool.length} заданий</p>
        </>}
        {page === 'saved' && (
          <Saved items={saved} remove={save} practice={(index) => {
            const deck = [...saved.slice(index), ...saved.slice(0,index)]
            setSession({...session(pool,progress,'saved'), deck, serial:s.serial+1})
            go('trainer')
          }} />
        )}
        {page === 'settings' && (
          <Settings night={night} toggle={() => setNight(!night)} progress={progress}
            size={pool.length} current={s.deck[s.index]} sources={() => go('sources')}
            commit={p => {
              commit(p)
              setSession({...session(pool, p, s.mode, s.tag, s.limit), serial:s.serial + 1})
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
                ...session([...base, ...stressPool, ...paronymPool, ...lexicalPool, ...next], progress, s.mode, s.tag, s.limit),
                serial: s.serial + 1,
              })
            }}
          />
        )}
      </main>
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
            <Icon aria-hidden="true" />
          </a>
        ))}
      </nav>
    </>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
