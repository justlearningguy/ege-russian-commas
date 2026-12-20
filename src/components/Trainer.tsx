import { useSwipe } from './useSwipe'
import { recommend, type Reason } from '../engine/recommendation'
import { useState, useEffect, useRef } from 'react'
import {
  Bookmark,
  Shuffle,
  History,
  SlidersHorizontal,
  ChevronDown,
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
import { rules, byTag, topic } from '../rules'
import { breakdown } from '../engine/explanations'
import { Correction } from './Correction'
import { SourceNote } from './Sources'

export interface Session {
  mode: Mode
  reason?: Reason
  tag: string
  deck: Exercise[]
  index: number
  review: boolean
  score: number
  skipped: number
  limit?: number
  selected: number[]
  result: Attempt | null
  serial: number
}
interface Props {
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
function TaskModes({ mode, tag, start, counts }: { counts: Props['counts']; mode: Mode; tag: string; start: Props['start'] }) {
  return (
    <div className="toolbar train-modes">
      <div className="numbers" role="group" aria-label="Номер задания">
        <button className="chip auto-choice" aria-pressed={mode === 'auto'} onClick={() => start('auto')}
          title="Рекомендовано решать дальше" aria-label="Авто · рекомендовано решать дальше">Авто</button>
        {counts.map(({task:t,solved,total}) => (
          <button
            className="chip"
            key={t}
            aria-label={'Задание №' + t + '. Решено ' + solved + ' из ' + total}
            aria-pressed={mode === t}
            onClick={() => start(t)}
          >
            №{t}<small>{solved}/{total}</small>
          </button>
        ))}
      </div>
      <span className="bar" />
      <div className="modes">
        <button className="chip" aria-pressed={mode === 'mix'} onClick={() => start('mix')}>
          <Shuffle />
          Микс ЕГЭ
        </button>
        <button
          aria-label="Работа над ошибками"
          className="chip"
          aria-pressed={mode === 'mistakes'}
          onClick={() => start('mistakes')}
        >
          <History />
          <span className="desktop">Мои ошибки</span>
          <span className="mobile">Ошибки</span>
        </button>
      </div>
      {typeof mode === 'number' && (
        <label className={'filter' + (tag ? ' filtered' : '')}>
          <SlidersHorizontal />
          <span>{tag ? 'По правилу' : 'Все правила'}</span>
          <ChevronDown />
          <select
            aria-label="Фильтр по правилу"
            value={tag}
            onChange={(e) => {
              start(mode, e.target.value)
              e.target.blur()
            }}
          >
            <option value="">Все правила</option>
            {rules
              .filter((r) => r.task === mode)
              .map((r) => (
                <option key={r.id} value={r.id}>
                  {r.title}
                </option>
              ))}
          </select>
        </label>
      )}
    </div>
  )
}
export function Trainer({
  state: s,
  counts, pool, progress,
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
  useEffect(() => {
    if (
      result &&
      visible &&
      feedback.current &&
      feedback.current.getBoundingClientRect().top > window.innerHeight - (result.correct ? 150 : 390)
    )
      feedback.current.scrollIntoView({ block: 'start' })
  }, [result, visible])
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
  useEffect(() => {
    setHint(false)
    setPaused(false)
  }, [s.serial])
  const banked = useRef(0)
  useEffect(() => {
    banked.current = 0
    setTick(0)
  }, [s.serial])
  useEffect(() => {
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
  const next = (skip = false, nextDeck = deck) => {
    const auto = mode === 'auto' && nextDeck === deck
      ? recommend(progress.history,deck.slice(index+1)) : undefined
    update({
      deck: auto ? [...deck.slice(0,index+1), ...auto.deck] : nextDeck,
      reason: auto?.reason,
      index: index + 1,
      serial: s.serial + 1,
      selected: [],
      result: null,
      skipped: s.skipped + Number(skip),
    })
    window.scrollTo({ top: 0, behavior: 'instant' })
  }
  const swipe = useSwipe(running, () => next(true))
  const submit = () => {
    if (result) {
      next()
      return
    }
    if (!running) return
    const { correct, mistakes } = compare(q, selected)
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
    update({ result: attempt, score: s.score + Number(correct) })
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
  const primary = byTag.get(result?.mistakes[0]?.tag || tag || q?.ruleTags[0])
  return (
    <>
      <TaskModes {...{ mode, tag, start, counts }} />
      <div className="coverage">
        <span>{s.review ? 'Повторение · ' : ''}Решено {solved} из {pool.length}</span>
        {q && errors > 0 && mode !== 'mistakes' && <button className="link" onClick={() => start('mistakes')}>Ошибки · {errors}</button>}
        {q && typeof mode === 'number' && !s.review && counts.some(t => t.task === mode && t.solved) &&
          <button className="link" onClick={() => start(mode, '', undefined, true)}>Повторить №{mode}</button>}
      </div>
      {mode === 'auto' && q && (
        <details className="auto-info" key={s.serial}>
          <summary>Рекомендовано решать дальше · №{q.taskNumber}</summary>
          <p>{!s.reason ? 'Вы выбрали похожее задание.' :
            s.reason.kind === 'repair' ? 'Раньше здесь были ошибки. Успешных закреплений после последней ошибки — ' + s.reason.wins + ' из ' + s.reason.target + '.' :
            s.reason.kind === 'new' ? 'В вашей истории ещё нет ответов по этому правилу.' :
            s.reason.kind === 'review' ? 'Вы уже справлялись с этим правилом. Пора проверить его на другом примере.' :
            'Закрепим знакомую тему на другом примере.'}</p>
          {s.reason && <p>Правило · {topic(s.reason.tag)}</p>}
          <small>После каждой проверки приоритет получают трудные правила, затем новые. Для закрепления нужны 3–5 успешных решений на разных примерах. Примерно раз в семь заданий возвращаемся к знакомой теме, если есть подходящий пример.</small>
        </details>
      )}
      {special && !!q && (
        <div className="run">
          <b>{title}{mode === 'mix' && deck.length < 6 ? ' · короткая серия' : ''}</b>
          <progress value={index + (result ? 1 : 0)} max={deck.length} aria-label="Прогресс" />
          <span>
            {index + 1} из {deck.length}
          </span>
        </div>
      )}
      {!q ? (
        <section className="sheet empty">
          {mode === 'saved' ? <Bookmark /> : <ListChecks />}
          <h2>{heading}</h2>
          {deck.length > 0 && <p>За тренировку верно {s.score} из {deck.length}
            {s.skipped > 0 && ' · Пропущено ' + s.skipped}</p>}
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
            <button className="secondary" onClick={openStats}>Статистика</button>
          </div>
        </section>
      ) : (
        <>
          <article {...swipe} className={'sheet exercise' + (running ? ' swipeable' : '')}>
            <div className="question">
              <div className="q-head">
                <div className="section-id">Задание №{q.taskNumber}</div>
                <h2>{tag ? topic(tag) : titles[q.taskNumber]}</h2>
                <div className="q-tools">
                  <button
                    className="timer"
                    disabled={!!result}
                    onClick={() => setPaused(!paused)}
                    title={paused ? 'Продолжить' : 'Приостановить'}
                    aria-label={paused ? 'Продолжить' : 'Приостановить таймер'}
                  >
                    {paused ? (
                      <Play />
                    ) : (
                      result ? <Timer /> : <Pause />
                    )}
                    {duration(result ? result.seconds : tick)}
                  </button>
                  <span className="bar" />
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
              <div className="task-body">
                <div className="task-text" inert={paused} aria-hidden={paused}>
                  <p className="instruction">
                    {q.choices
                      ? q.taskNumber === 16
                        ? 'Выберите предложения, в которых нужно поставить одну запятую.'
                        : 'Выберите предложения, в которых ' +
                          (q.sign === 'запятая' ? 'запятая(-ые) ставится(-ятся)' : q.sign + ' ставится') +
                          ' по одному и тому же правилу.'
                      : mode === 'mix'
                        ? 'Укажите позиции, на месте которых должны стоять запятые.'
                        : 'Расставьте запятые, нажимая на промежутки между словами.'}
                  </p>
                  {!result && q.key === 'school' && <small>Школково №{q.schoolIds?.join(', №')}</small>}
                  {!result && q.key === 'pending' && <small>Ответ требует сверки с ФИПИ</small>}
                  <SentenceEditor
                    key={s.serial}
                    item={q}
                    exam={mode === 'mix'}
                    selected={selected}
                    checked={!!result}
                    enabled={visible && !paused}
                    change={(selected) => update({ selected })}
                    submit={submit}
                  />
                </div>
                {paused && (
                  <div className="pause">
                    <button className="secondary" onClick={() => setPaused(false)}>
                      <Play /> Продолжить тренировку
                    </button>
                  </div>
                )}
              </div>
            </div>
            {!paused && (
              <>
                {hint && !result && (
                  <div className="hint" role="status">
                    <strong>{primary?.title}</strong>
                    <p>{primary?.summary}</p>
                    <button className="link" onClick={() => showTheory(primary!.id)}>
                      <BookOpen />
                      Открыть теорию
                    </button>
                  </div>
                )}
                {result && (
                  <div
                    ref={feedback}
                    className={'feedback ' + (result.correct ? 'yes' : 'no')}
                    aria-live="polite"
                  >
                    <h3>
                      {result.correct ? <CheckCircle2 /> : <CircleX />}
                      {result.correct ? 'Верно!' : 'Есть ошибки'}
                      {mode === 'mix' && <small>{Number(result.correct)} из 1 балла</small>}
                    </h3>
                    {!result.correct && (
                      <div className="legend">
                        {result.mistakes.some((m) => m.kind === 'missing') && <span>Пропущено</span>}
                        {result.mistakes.some((m) => m.kind === 'extra') && (
                          <span className="redundant">Лишнее</span>
                        )}
                      </div>
                    )}
                    {!result.correct && (
                      <Correction deck={deck} index={index} selected={selected}
                        showTheory={showTheory}
                        practice={mode === 'mix' ? undefined : reordered => next(false, reordered)}
                      />
                    )}
                    <p className="answer">
                      <b>{q.choices ? 'Верные номера' : 'Эталон'}</b> {solution(q)}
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
                      <details className="breakdown" key={s.serial}>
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
                    {result.correct && <>
                    {q.ruleTags.length === 1 && q.taskNumber !== 21 && <p>{primary?.summary}</p>}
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
                    <SourceNote q={q} />
                  </div>
                )}
                <div className="actions">
                  {result ? (
                    mode === 'mix' ? (
                      <span />
                    ) : (
                      <button
                        className="plain"
                        onClick={() =>
                          update({
                            result: null,
                            score: s.score - Number(result.correct),
                            serial: s.serial + 1,
                            selected: [],
                          })
                        }
                      >
                        <RotateCcw />
                        Повторить
                      </button>
                    )
                  ) : (
                    <button
                      aria-label={hint ? 'Скрыть подсказку' : 'Подсказка'}
                      className={'plain hint-btn' + (hint ? ' on' : '')}
                      onClick={() => setHint(!hint)}
                      aria-expanded={hint}
                    >
                      <Lightbulb />
                      {hint ? 'Скрыть подсказку' : 'Подсказка'}
                    </button>
                  )}
                  <div className="buttons">
                    {!result && (
                      <button
                        className="plain skip"
                        onClick={(e) => {
                          e.currentTarget.blur()
                          next(true)
                        }}
                      >
                        Пропустить
                      </button>
                    )}
                    <button
                      className="primary check"
                      onClick={(e) => {
                        e.currentTarget.blur()
                        submit()
                      }}
                    >
                      {result ? (index + 1 === deck.length ? 'Завершить' : 'Далее') : 'Проверить'}
                      <CornerDownLeft />
                    </button>
                  </div>
                </div>
              </>
            )}
          </article>
          {running && <div className="swipe-help">Смахните задание влево, чтобы пропустить</div>}
          {!result && !paused && <KeyboardHelp choices={!!q.choices} />}
        </>
      )}
    </>
  )
}
