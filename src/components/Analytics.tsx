import { useState } from 'react'
import { Download, BarChart3 } from 'lucide-react'
import {
  TASKS,
  type Progress,
  type Mode,
  titles,
  duration,
} from '../engine/model'
import { accuracy, streak } from '../engine/recommendation'
import { ActivityPanel } from './ActivityPanel'
import type { Activity } from '../engine/activity'
import { download, mergeProgress } from '../engine/storage'
import { topic, byTag } from '../rules'
import { UploadFile } from './Sources'
interface Actions {
  progress: Progress
  start: (mode: Mode, tag?: string, limit?: number, review?: boolean) => void
}
const pct = (r: number) => Math.round(r * 100) + '%'
export function Stats({ progress, start, commit, daily }: Actions & { daily: Activity; commit: (p: Progress) => void }) {
  const [period, setPeriod] = useState(20)
  const { history } = progress
  const recent = history.slice(-period)
  const errors = new Map<string, number>()
  for (const item of recent)
    for (const m of item.mistakes) {
      const key = m.tag + '/' + m.kind
      errors.set(key, (errors.get(key) || 0) + 1)
    }
  const top = [...errors.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5)
  return (
    <div className="stack">
      <ActivityPanel daily={daily} />
      <div className="range">
        <span>Последние задания</span>
        {[20, 50, 100].map((n) => (
          <button key={n} className="chip" aria-pressed={period === n} onClick={() => setPeriod(n)}>
            {n}
          </button>
        ))}
      </div>
      <section className="sheet block">
        <div className="metrics">
          {[
            ['Выполнено', recent.length],
            ['Точность', recent.length ? pct(accuracy(recent)) : '—'],
            [
              'Среднее время',
              recent.length
                ? duration(Math.round(recent.reduce((s, a) => s + a.seconds, 0) / recent.length))
                : '—',
            ],
            ['Верно подряд', streak(history)],
          ].map(([name, v]) => (
            <div key={name}>
              <span>{name}</span>
              <strong>{v}</strong>
            </div>
          ))}
        </div>
        <h3>Динамика точности</h3>
        {recent.length ? (
          <>
            <div className="chart">
              {recent.map((a, i) => {
                const v = pct(accuracy(recent.slice(Math.max(0, i - 4), i + 1)))
                const label = 'Попытка ' + (i + 1) + ', №' + a.task + ' · ' + v
                return (
                  <div key={a.uid} title={label} role="img" aria-label={label}>
                    <i style={{ height: v }} />
                  </div>
                )
              })}
            </div>
            <small>
              Слева направо от ранних попыток к новым. Высота столбца показывает точность за последние пять
              ответов на тот момент.
            </small>
          </>
        ) : (
          <p className="blank">
            <BarChart3 />
            После первой проверки здесь появится график.
          </p>
        )}
        <h3>По заданиям</h3>
        {TASKS.map((t) => {
          const a = recent.filter((item) => item.task === t)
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
      </section>
      <section className="sheet block">
        <h2>Частые ошибки</h2>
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
                  <small>{kind === 'missing' ? 'Пропуск' : 'Лишняя отметка'}</small>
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
      </section>
      <section className="sheet block">
        <h2>Перенос прогресса</h2>
        <p>
          История и закладки хранятся в этом браузере. При импорте новые попытки добавляются к существующим
          без повторов.
        </p>
        <div className="buttons">
          <button className="secondary" onClick={() => download(progress, 'zapyataya-progress')}>
            <Download />
            Экспорт JSON
          </button>
          <UploadFile
            label="Импорт JSON"
            load={(s) => {
              const p = mergeProgress(progress, JSON.parse(s))
              commit(p)
              return 'Добавлено попыток — ' + (p.history.length - history.length)
            }}
          />
        </div>
      </section>
    </div>
  )
}
