import { Forecast } from './Forecast'
import { keys, read, write } from '../engine/storage'
import { useState } from 'react'
import { firstAttempts } from '../engine/activity'
import {
  ALL_TASKS,
  type Progress,
  type Mode,
  titles,
} from '../engine/model'
import { accuracy, streak } from '../engine/recommendation'
import { ActivityPanel } from './ActivityPanel'
import type { Activity } from '../engine/activity'
import { topic, byTag } from '../rules'
interface Actions {
  progress: Progress
  start: (mode: Mode, tag?: string, limit?: number, review?: boolean) => void
}
const pct = (r: number) => Math.round(r * 100) + '%'
export function Stats({ progress, start, daily }: Actions & { daily: Activity }) {
  const [expanded, setExpanded] = useState(() => read<boolean>(keys.statsExpanded, true))
  const [errorsOpen,setErrorsOpen] = useState(()=>read<boolean>(keys.errorsExpanded,true))
  const [period, setPeriod] = useState(20)
  const { history } = progress
  const recent = history.slice(-period)
  const first = firstAttempts(history, period)
  const errors = new Map<string, number>()
  for (const item of recent)
    for (const m of item.mistakes) {
      const key = m.tag + '/' + m.kind
      errors.set(key, (errors.get(key) || 0) + 1)
    }
  const top = [...errors.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5)
  return (
    <div className="stack profile-body">
      <ActivityPanel daily={daily} />
      <Forecast history={history} />
      <div className="range">
        <span>Последние попытки</span>
        {[20, 50, 100].map((n) => (
          <button key={n} className="chip" aria-pressed={period === n} onClick={() => setPeriod(n)}>
            {n}
          </button>
        ))}
      </div>
      <section className="sheet block accuracy-block">
        <div className="metrics">
          {[
            ['Выполнено', recent.length],
            ['Точность', recent.length ? pct(accuracy(recent)) : '—'],
            ['Верно подряд', streak(history)],
          ].map(([name, v]) => (
            <div key={name}>
              <span>{name}</span>
              <strong>{v}</strong>
            </div>
          ))}
        </div>
        <p>Точность учитывает все попытки в выборке, включая повторы.</p>
        <details className="task-stats" open={expanded} onToggle={e => {
          const next = e.currentTarget.open
          setExpanded(next)
          write(keys.statsExpanded, next)
        }}>
        <summary>По заданиям</summary>
        <p>Верно с первой попытки из числа впервые выполненных заданий. Учитываются до {period} последних разных заданий.</p>
        {ALL_TASKS.map((t) => {
          const a = first.filter((item) => item.task === t)
          return (
            <button key={t} className="stat-row" onClick={() => start(t)}>
              <b>№{t}</b>
              <span>{titles[t]}</span>
              <span>
                {a.filter((x) => x.correct).length} из {a.length}
              </span>
              <progress max={1} value={accuracy(a)} />
              <b>{a.length ? pct(accuracy(a)) : '—'}</b>
            </button>
          )
        })}
        </details>
      </section>
      <details className="sheet block frequent-errors" open={errorsOpen} onToggle={e=>{
          setErrorsOpen(e.currentTarget.open)
          write(keys.errorsExpanded,e.currentTarget.open)
        }}>
        <summary>Частые ошибки</summary>
        {!!top.length && <p>До пяти самых частых сочетаний правила и типа ошибки за последние {period} попыток. Исправленные ошибки тоже учитываются.</p>}
        {top.length ? (
          top.map(([key, n]) => {
            const [tag, kind] = key.split('/')
            if (tag === 'outside') return (
              <button key={key} className="row" onClick={() => start('mistakes')}>
                <span>Запятая вне позиций задания<small>Лишняя отметка</small></span>
                <b>{n}</b>
              </button>
            )
            const t = byTag.get(tag)!.task
            return (
              <button className="row" key={key} onClick={() => start(t, tag)}>
                <span>
                  №{t} · {topic(tag)}
                  <small>{t === 8 || t === 22 ? 'Ошибка в соответствии' : t === 1 || t === 25 || t === 26 ? 'Неверный ответ' : t === 7 ? 'Грамматическая ошибка' : t === 6 ? 'Лексическая ошибка' : t === 5 ? 'Выбор паронима' : t === 4 ? 'Неверное ударение' : kind === 'missing' ? 'Пропуск' : 'Лишняя отметка'}</small>
                </span>
                <b>{n}</b>
              </button>
            )
          })
        ) : (
          <p>{recent.length ? 'В этой выборке ошибок нет.' : 'Здесь появятся сложные для вас правила.'}</p>
        )}
        {top.length > 0 && (
          <button className="link" onClick={() => start('mistakes')}>
            Работа над ошибками
          </button>
        )}
      </details>
    </div>
  )
}
