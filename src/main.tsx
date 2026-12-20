import comma from './comma.svg'
import quill from './quill.png'
import { useEffect, useState, useMemo } from 'react'
import { createRoot } from 'react-dom/client'
import {
  BookOpen,
  ChartNoAxesColumn,
  PencilLine,
  Flame,
  Bookmark,
  Moon,
  Sun,
  Database,
  Info,
} from 'lucide-react'
import '@fontsource-variable/inter'
import '@fontsource-variable/lora'
import './style.css'
import { type Page, type Progress, type Mode, type Task, type Exercise } from './engine/model'
import { keys, read, write, base, uniqueImports, migrateProgress } from './engine/storage'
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
  ['trainer', 'Тренажёр', PencilLine],
  ['stats', 'Статистика', ChartNoAxesColumn],
] as const
const pageText: Record<Page, [string, string]> = {
  trainer: ['Тренажёр', 'Пунктуация в заданиях ЕГЭ по русскому языку'],
  theory: ['Теория', 'Правила и примеры для заданий №16–21'],
  stats: ['Статистика', 'Ваш прогресс в заданиях №16–21'],
  sources: ['Источники и база', 'Источники, проверка ответов и импорт заданий'],
}
function currentPage(): Page {
  const id = location.hash.slice(1)
  return Object.hasOwn(pageText, id) ? (id as Page) : 'trainer'
}
function session(pool: Exercise[], p: Progress, mode: Mode, tag = '', limit?: number, review = false): Session {
  const deck = makeDeck(pool, mode, tag, p, limit, review)
  return {
    mode,
    tag,
    limit,
    review,
    ...(mode === 'auto' ? recommend(p.history, deck) : {deck}),
    index: 0,
    selected: [],
    result: null,
    serial: 0,
    score: 0,
    skipped: 0,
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
  const pool = [...base, ...extra]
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
    if (!write(keys.progress, next)) warn('Браузер не смог сохранить прогресс. Скачайте JSON в статистике.')
    setToday(dayNumber(new Date()))
    setProgress(next)
  }
  const save = (id: string) =>
    commit({
      ...progress,
      saved: progress.saved.includes(id) ? progress.saved.filter((k) => k !== id) : [...progress.saved, id],
    })
  const q = s.deck[s.index]
  return (
    <>
      <header className="top">
        <div className="top-inner">
          <a
            className="brand"
            href="#trainer"
            onClick={(e) => {
              e.preventDefault()
              go('trainer')
            }}
          >
            <img src={comma} alt="" />
            Запятая
          </a>
          <nav>
            {nav.map(([key, label, Icon]) => (
              <a
                href={'#' + key}
                key={key}
                aria-current={page === key ? 'page' : undefined}
                onClick={(e) => {
                  e.preventDefault()
                  go(key)
                }}
              >
                <Icon />
                <span>
                  {label}
                  {key === 'theory' && <span className="theory-range"> (16–21)</span>}
                </span>
              </a>
            ))}
          </nav>
          <div className="utilities">
            <button className="flame" onClick={() => go('stats')}
              title="Активность по дням" aria-label={`Сегодня выполнено заданий — ${daily.count(today)}. Дней подряд — ${daily.current}. Открыть календарь`}>
              <Flame key={daily.count(today)} className={daily.count(today) ? 'lit' : ''} />
              <span>Сегодня</span> {daily.count(today)}
            </button>
            <button
              className="icon"
              title="Сохранённые задания"
              aria-label="Сохранённые задания"
              aria-pressed={s.mode === 'saved' && page === 'trainer'}
              onClick={() => start('saved')}
            >
              <Bookmark />
            </button>
            <span className="bar" />
            <button
              className="icon"
              aria-label={night ? 'Светлая тема' : 'Тёмная тема'}
              title={night ? 'Светлая тема' : 'Тёмная тема'}
              onClick={() => setNight(!night)}
            >
              {night ? <Sun /> : <Moon />}
            </button>
          </div>
        </div>
      </header>
      <main>
        <div className={'heading heading-' + page}>
          <div>
            <h1>{pageText[page][0]}</h1>
            <p>{pageText[page][1]}</p>
          </div>
          <img src={quill} alt="" className="quill" />
        </div>
        {warning && <p role="alert">{warning}</p>}
        <div hidden={page !== 'trainer'}>
          <Trainer
            state={s}
            visible={page === 'trainer'}
            update={(p) => setSession((prev) => ({ ...prev, ...p }))}
            pool={pool}
            progress={progress}
            counts={coverage(pool, progress.history)}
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
            pick={(n) => {
              setTheory(n)
              setFocus('')
            }}
            focus={focus}
            start={start}
          />
        )}
        {page === 'stats' && <Stats daily={daily} progress={progress} start={start} commit={p => {
          commit(p)
          setSession({...session(pool, p, s.mode, s.tag, s.limit), serial:s.serial + 1})
        }} />}
        {page === 'sources' && (
          <Sources
            extra={extra}
            practice={() => start('import')}
            commit={(next) => {
              if (!write(keys.pool, next))
                throw Error('Нет места для импорта. Попробуйте файл меньшего размера.')
              setExtra(next)
              setSession({
                ...session([...base, ...next], progress, s.mode, s.tag, s.limit),
                serial: s.serial + 1,
              })
            }}
          />
        )}
      </main>
      <footer>
        <button className="foot-source" onClick={() => go('sources')}>
          <Database />
          Источники и база · 2026–2027
        </button>
        <button className="foot-state" onClick={() => go('sources')}>
          <Info />
          {page === 'trainer' && q?.key === 'pending'
            ? 'Ответ требует сверки'
            : page === 'trainer' && q?.key === 'text'
              ? 'Упражнение по тексту ФИПИ'
              : page === 'trainer' && q?.key === 'school' ? 'Ключ Школково' : page === 'trainer' && q?.key === 'official' ? 'Ключ ФИПИ' : base.length + ' упражнений'}
        </button>
      </footer>
    </>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
