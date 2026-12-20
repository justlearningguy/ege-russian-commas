import { TaskFilters } from './TaskFilters'
import { Feed, instruction } from './Feed'
import { SuccessEdge } from './SuccessEdge'
import { Paronyms } from './Paronyms'
import { StressEditor } from './Stress'
import { keys, write } from '../engine/storage'
import { Confetti } from './Confetti'
import { moveCard, sessionSummary, type FeedState } from '../engine/feed'
import { recommend } from '../engine/recommendation'
import { useState, useEffect, useLayoutEffect, useRef, useMemo } from 'react'
import {
  Bookmark,
  Timer,
  Lightbulb,
  CornerDownLeft,
  CheckCircle2,
  CircleX,
  RotateCcw,
  BookOpen,
  Pause,
  Play,
  ListChecks,
} from 'lucide-react'
import { SentenceEditor, KeyboardHelp } from './SentenceEditor'
import { type Exercise, type Progress, type Attempt, type Mode, duration, titles } from '../engine/model'
import { coverage, makeDeck, compare, solution, matchingVariant } from '../engine/training'
import { byTag, topic } from '../rules'
import { breakdown } from '../engine/explanations'
import { Correction } from './Correction'

export interface Session extends FeedState {
  skips: Exercise[]
  mode: Mode
  tag: string
  review: boolean
  limit?: number
}
interface Props {
  today: number
  pool: Exercise[]
  progress: Progress
  counts: ReturnType<typeof coverage>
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
export function Trainer({
  state: s,
  counts, pool, progress, today,
  update,
  saved,
  save,
  start,
  record,
  showTheory,
  openStats,
  visible,
}: Props) {
  const { mode, tag, deck, index, result, selected } = s
  const q = result && deck[index] ? matchingVariant(deck[index], selected) : deck[index]
  const [hint, setHint] = useState(false)
  const feedback = useRef<HTMLDivElement>(null)
  const [justChecked, setJustChecked] = useState('')
  const fresh = !!result && result.uid === justChecked
  useEffect(() => {
    if (!fresh || !visible || !feedback.current) return
    const el = feedback.current
    const viewport = el.closest('.exercise-feed')!
    const offset = el.getBoundingClientRect().top - viewport.getBoundingClientRect().top
    const available = el.closest('.feed-slide')!.getBoundingClientRect().bottom - viewport.getBoundingClientRect().bottom
    if (offset > viewport.clientHeight - (result.correct ? 205 : 400))
      viewport.scrollBy({top:Math.max(0, Math.min(offset-100, available)), behavior:'instant'})
  }, [result, fresh, visible])
  const [paused, setPaused] = useState(false)
  const [inView, setInView] = useState(!document.hidden)
  const launch = useRef(Date.now())
  const [tick, setTick] = useState(0)
  const running = !!q && !result && visible && inView && !paused
  useEffect(() => {
    const change = () => setInView(!document.hidden)
    document.addEventListener('visibilitychange', change)
    return () => document.removeEventListener('visibilitychange', change)
  }, [])
  useLayoutEffect(() => {
    setHint(false)
    setPaused(false)
  }, [s.serial])
  const banked = useRef(0)
  useLayoutEffect(() => {
    banked.current = q ? s.frames[q.id]?.elapsed ?? 0 : 0
    setTick(Math.floor(banked.current / 1000))
    setJustChecked('')
  }, [s.serial])
  useLayoutEffect(() => {
    if (!running) return
    launch.current = Date.now()
    const timer = window.setInterval(
      () => setTick(Math.floor((banked.current + Date.now() - launch.current) / 1000)),
      300,
    )
    return () => {
      window.clearInterval(timer)
      banked.current += Date.now() - launch.current
    }
  }, [running, s.serial])
  const canReorder = index + 1 < deck.length && !s.frames[deck[index+1].id]
  const skips = useMemo(() => mode === 'auto' && q && !result
    ? [...s.skips.filter(item => item.id !== q.id), q].slice(-12) : s.skips, [mode,q,result,s.skips])
  const upcoming = useMemo(() => {
    if (mode !== 'auto' || !canReorder) return deck
    const rest = recommend(progress.history, deck.slice(index+1), Date.now(), skips).deck
    return [...deck.slice(0,index+1), ...rest]
  }, [mode,deck,index,progress.history,canReorder,skips])
  const move = (direction: -1 | 1, queue = direction === 1 ? upcoming : deck) => {
    const elapsed = banked.current + (running ? Date.now() - launch.current : 0)
    const change = moveCard(s,direction,elapsed,queue)
    if (!change) return
    if (direction === 1 && mode === 'auto' && !result) {
      write(keys.autoSkips, skips.map(item => item.id))
      update({...change, skips})
    } else update(change)
  }
  const {score,skipped} = useMemo(() => sessionSummary(deck,s.frames), [deck,s.frames])
  const submit = () => {
    if (result) {
      move(1)
      return
    }
    if (!running || (q.stress && !selected.length) || (q.paronym && !s.draft?.trim())) return
    const { correct, mistakes } = compare(q, selected, s.draft)
    const attempt: Attempt = {
      uid: crypto.randomUUID(),
      date: Date.now(),
      task: q.taskNumber,
      id: q.id,
      tags: q.ruleTags,
      correct,
      mistakes,
      seconds: Math.floor((banked.current + Date.now() - launch.current) / 1000),
    }
    setJustChecked(attempt.uid)
    if (mode === 'auto') write(keys.autoSkips, [])
    update({ result: attempt, skips: [] })
    setHint(false)
    record(attempt)
  }
  const special = typeof mode !== 'number' && mode !== 'auto'
  const title =
    mode === 'import'
      ? 'Загруженные задания'
      : mode === 'saved'
        ? 'Сохранённые'
        : mode === 'mistakes'
          ? 'Работа над ошибками'
          : mode === 'mix'
            ? 'Микс ЕГЭ'
            : ''
  const errors = counts.reduce((sum,t) => sum + t.errors, 0)
  const solved = counts.reduce((sum,t) => sum + t.solved, 0)
  const done = solved === pool.length
  const normal = mode !== 'saved' && mode !== 'mistakes'
  const more = !q && makeDeck(pool,mode,tag,progress,s.limit).length > 0
  const canReview = !q && normal && makeDeck(pool,mode,tag,progress,s.limit,true).length > 0
  const nextTask = counts.find(t => t.fresh)?.task
  const heading = done ? 'Все задания решены' : mode === 'saved'
    ? deck.length ? 'Тренировка завершена' : 'Нет сохранённых заданий'
    : mode === 'mistakes' ? errors ? 'Тренировка завершена' : 'Нет заданий с ошибками'
    : more ? 'Тренировка завершена' : 'В этой подборке нет новых заданий'
  function renderCard(slot: number) {
    const item = upcoming[slot]
    if (!item) return <div className="sheet empty">Итоги тренировки</div>
    const active = slot === index
    const frame = s.frames[item.id]
    const draft = (active ? s.draft : frame?.draft) ?? ''
    const selected = active ? s.selected : frame?.selected ?? []
    const result = active ? s.result : frame?.result ?? null
    const q = result ? matchingVariant(item, selected) : item
    const fresh = active && !!result && result.uid === justChecked
    const restored = !!result && !fresh
    const primary = byTag.get(result?.mistakes[0]?.tag || tag || q.ruleTags[0])
    const cardPaused = active && paused
    const seconds = active ? tick : Math.floor((frame?.elapsed ?? 0) / 1000)
    const Editor = q.stress ? StressEditor : SentenceEditor
    return (
        <>
          {fresh && result.correct && <Confetti />}
          <article className="sheet exercise">
            <div className={'question' + (result?.correct ? ' success' : '') + (fresh ? ' reveal' : '')}>
              {result?.correct && <SuccessEdge />}
              <div className="q-head">
                <div className="section-id">Задание №{q.taskNumber}</div>
                <h2>{tag ? topic(tag) : titles[q.taskNumber]}</h2>
                <div className="q-tools">
                  <button
                    className="timer"
                    disabled={!!result}
                    onClick={() => setPaused(!cardPaused)}
                    title={cardPaused ? 'Продолжить' : 'Приостановить'}
                    aria-label={cardPaused ? 'Продолжить' : 'Приостановить таймер'}
                  >
                    {cardPaused ? (
                      <Play />
                    ) : (
                      result ? <Timer /> : <Pause />
                    )}
                    {duration(result ? result.seconds : seconds)}
                  </button>
                  {!result && <button className="icon hint-icon" disabled={cardPaused}
                    title={hint ? 'Скрыть подсказку' : 'Подсказка'}
                    aria-label={hint ? 'Скрыть подсказку' : 'Подсказка'} aria-expanded={hint}
                    onClick={() => setHint(!hint)}><Lightbulb /></button>}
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
                {active && hint && !cardPaused && !result && (
                  <div className="hint" role="status">
                    <strong>{primary?.title}</strong>
                    <p>{q.stress ? q.explanation.split(',')[0] + '.' : primary?.summary}</p>
                    <button className="link" onClick={() => showTheory(primary!.id)}>
                      <BookOpen />
                      Открыть теорию
                    </button>
                  </div>
                )}
              <div className="task-body">
                <div className="task-text" inert={cardPaused} aria-hidden={cardPaused}>
                  <p className="instruction">{instruction(q, mode === 'mix')}</p>
                  {!result && q.key === 'pending' && <small>Ответ требует сверки с ФИПИ</small>}
                  {q.paronym ? <Paronyms item={q} draft={draft} change={draft=>update({draft})}
                    checked={!!result} submit={submit}/> : <Editor
                    key={q.id}
                    item={q}
                    exam={mode === 'mix'}
                    selected={selected}
                    checked={!!result}
                    enabled={active && visible && !cardPaused}
                    change={(selected) => update({ selected })}
                    submit={submit}
                  />}
                </div>
                {cardPaused && (
                  <div className="pause">
                    <button className="secondary" onClick={() => setPaused(false)}>
                      <Play /> Продолжить тренировку
                    </button>
                  </div>
                )}
              </div>
            </div>
            {!cardPaused && (
              <>
                {result && (
                  <div
                    ref={active ? feedback : undefined}
                    className={'feedback ' + (result.correct ? 'yes' : 'no')}
                    aria-live="polite"
                  >
                    <h3>
                      {result.correct ? <CheckCircle2 /> : <CircleX />}
                      {result.correct ? 'Верно!' : 'Есть ошибки'}
                      {mode === 'mix' && <small>{Number(result.correct)} из 1 балла</small>}
                    </h3>
                    {!result.correct && !q.stress && !q.paronym && (
                      <div className="legend">
                        {result.mistakes.some((m) => m.kind === 'missing') && <span>Пропущено</span>}
                        {result.mistakes.some((m) => m.kind === 'extra') && (
                          <span className="redundant">Лишнее</span>
                        )}
                      </div>
                    )}
                    {!result.correct && !q.stress && !q.paronym && (
                      <Correction deck={upcoming} index={slot} selected={selected}
                        showTheory={showTheory}
                        practice={mode === 'mix' || !canReorder ? undefined : reordered => move(1, reordered)}
                      />
                    )}
                    <p className="answer">
                      <b>{q.paronym ? 'Предложение '+q.answers[0]+' · '+q.paronym.word.toLowerCase()+' →' : q.stress ? 'Ударение' : q.choices ? 'Верные номера' : 'Эталон'}</b> {solution(q)}
                    </p>
                    {q.positions && (
                      <p>
                        {q.key === 'official' ? 'Ответ в КИМ' : 'Номера позиций'} —{' '}
                        {q.alternative ? '1 или 2' : q.answers
                          .map((n) => q.positions!.indexOf(n) + 1)
                          .sort()
                          .join('')}
                      </p>
                    )}
                    {!q.explanation.startsWith('Границы в тексте') &&
                      (result.correct || (q.taskNumber !== 21 && !q.alternative)) && <p>{q.explanation}</p>}
                    {(q.commaSlots || q.steps || q.reasons) && (
                      <details className="breakdown" key={q.id} open={restored}>
                        <summary>{q.choices ? 'Разбор каждого предложения' : 'Разбор по позициям'}</summary>
                        {breakdown(q).map(row => (
                          <section key={row.number}>
                            <strong>{row.number}. {row.verdict}</strong>
                            <div className="illustration">{row.quote}</div>
                            <p>{row.reason}</p>
                          </section>
                        ))}
                      </details>
                    )}
                    {(result.correct || q.stress || q.paronym) && <>
                    {!q.stress && !q.paronym && q.ruleTags.length === 1 && q.taskNumber !== 21 && <p>{primary?.summary}</p>}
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
                  </div>
                )}
                <div className={'actions' + (!result ? ' checking' : '')}>
                  {result && mode !== 'mix' && (
                    <button className="plain" onClick={() => {
                      const frames = {...s.frames}
                      delete frames[q.id]
                      update({frames, draft:'', result:null, selected:[], serial:s.serial+1})
                    }}><RotateCcw />Повторить</button>
                  )}
                  <button className="primary check" disabled={!result && (!!q.stress && !selected.length || !!q.paronym && !draft.trim())} onClick={e => {
                    e.currentTarget.blur()
                    submit()
                  }}>
                    {result ? (slot + 1 === deck.length ? 'Завершить' : 'Далее') : 'Проверить'}
                    <CornerDownLeft />
                  </button>
                </div>
              </>
            )}
          </article>
        {typeof mode === 'number' && !s.review && counts.some(t => t.task === mode && t.solved) &&
          <button className="link repeat-number" onClick={() => start(mode, '', undefined, true)}>Повторить №{mode}</button>}
          {!q.stress && !q.paronym && !result && !cardPaused && <KeyboardHelp choices={!!q.choices} />}
        </>
    )
  }
  return (
    <>
      {visible && <TaskFilters today={today} openStats={openStats} mode={mode} tag={tag} counts={counts} change={start} />}
      <div className="coverage">
        {s.review && <span>Повторение</span>}
      </div>
      {special && !!q && (
        <div className="run">
          <b>{title}{mode === 'mix' && deck.length < 6 ? ' · короткая серия' : ''}</b>
          <progress value={index + (result ? 1 : 0)} max={deck.length} aria-label="Прогресс" />
          <span>
            {index + 1} из {deck.length}
          </span>
        </div>
      )}
      <Feed serial={s.serial} visible={visible} move={move}
        previous={index > 0 && renderCard(index-1)}
        following={q && renderCard(index+1)}>
      {!q ? (
        <section className="sheet empty">
          {mode === 'saved' ? <Bookmark /> : <ListChecks />}
          <h2>{heading}</h2>
          {deck.length > 0 && <p>За тренировку верно {score} из {deck.length}
            {skipped > 0 && ' · Пропущено ' + skipped}</p>}
          {done && <p>Всего попыток — {progress.history.length}. Точность за всё время — {Math.round(100 * progress.history.filter(a => a.correct).length / progress.history.length)}%.</p>}
          {!done && mode === 'saved' && !deck.length && <p>Добавляйте задания в закладки, чтобы вернуться к ним позже.</p>}
          {!done && errors > 0 && <p>Заданий с ошибками — {errors}.</p>}
          <div className="buttons">
            {more && mode !== 'saved' && <button className="primary" onClick={() => start(mode, tag, s.limit)}>
              {mode === 'mistakes' ? 'Продолжить работу над ошибками' : s.review ? 'К новым заданиям' : 'Продолжить'}
            </button>}
            {errors > 0 && mode !== 'mistakes' && <button className="primary" onClick={() => start('mistakes')}>Работа над ошибками</button>}
            {(!more || mode === 'saved') && nextTask && <button className="secondary" onClick={() => start(nextTask)}>Перейти к №{nextTask}</button>}
            {canReview && <button className="secondary" onClick={() => start(mode, tag, s.limit, true)}>Повторить решённые</button>}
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
