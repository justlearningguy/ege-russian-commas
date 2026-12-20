import { useState } from 'react'
import { Download, BarChart3, CheckCircle2, Route as Trail } from 'lucide-react'
import {
  TASKS,
  type Task,
  type Progress,
  type Exercise,
  type Mode,
  titles,
  plural,
  duration,
} from '../engine/model'
import { accuracy, streak, recommend } from '../engine/recommendation'
import { outstanding } from '../engine/training'
import { download, mergeProgress } from '../engine/storage'
import { topic, byTag } from '../rules'
import { UploadFile } from './Sources'
interface Actions {
  progress: Progress
  start: (mode: Mode, tag?: string, limit?: number, review?: boolean) => void
}
const pct = (r: number) => Math.round(r * 100) + '%'
export function Stats({ progress, start, commit }: Actions & { commit: (p: Progress) => void }) {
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

export function Route({ progress, start, pool }: Actions & { pool: Exercise[] }) {
  const plan = recommend(progress.history, pool)
  const seen = new Set(progress.history.map(a => a.id))
  const fresh = pool.filter(q => !seen.has(q.id))
  const next = recommend(progress.history, fresh)[0]
  const errors = outstanding(progress.history)
  const hasErrors = pool.some(q => errors.has(q.id))
  const stats = (r: typeof next) =>
    r.count
      ? 'Точность ' +
        pct(r.rate) +
        ' · ' +
        plural(r.count, ['попытка', 'попытки', 'попыток']) +
        ' · ' +
        plural(r.misses, ['ошибка', 'ошибки', 'ошибок']) +
        ' подряд'
      : 'Ещё нет попыток'
  const run = (t: Task, id: string) => start(t, id, 5)
  return (
    <div className="stack">
      {!next ? <section className="sheet block next">
        <h2>{hasErrors ? 'Осталось исправить ошибки' : 'Все задания решены'}</h2>
        <button className="primary" onClick={() => start(hasErrors ? 'mistakes' : 'mix', '', undefined, !hasErrors)}>
          {hasErrors ? 'Работа над ошибками' : 'Повторить микс ЕГЭ'}
        </button>
      </section> : <section className="sheet block next">
        <strong className="link">
          <Trail />
          Следующий шаг
        </strong>
        <h2>
          №{next.rule.task} · {next.rule.title}
        </h2>
        <p>
          {stats(next)}
          {next.days !== null
            ? ' · ' + (next.days ? plural(next.days, ['день', 'дня', 'дней']) + ' назад' : 'сегодня')
            : ''}
        </p>
        <p>{next.rule.summary}</p>
        <button className="primary" onClick={() => run(next.rule.task, next.rule.id)}>
          Начать · {plural(next.size)}
        </button>
      </section>}
      <section className="sheet block">
        <details>
          <summary>Как рассчитан приоритет</summary>
          <p>
            Из 100 баллов приоритета до 65 даёт доля ошибок по теме за последние 20 попыток, до 25 —
            давность повторения (максимум через 14 дней), ещё 10 — вес задания. Все номера 16–21 дают по 1
            первичному баллу, поэтому их вес одинаков.
          </p>
          <p>
            Для новой темы берём половину баллов за ошибки и давность. При равенстве выбираем тему с большей
            подборкой. Если ошибка относится только к одному из нескольких правил, остальные засчитываются
            как верные.
          </p>
          <p>
            Сначала идут темы, по которым ещё нет 85% точности хотя бы за 10 попыток. Одна тренировка
            включает до пяти разных заданий.
          </p>
        </details>
      </section>
      {[false, true].map((ready) => (
        <section key={String(ready)} className="sheet block">
          <h2>{ready ? 'Готово к следующему уровню' : 'Порядок повторения'}</h2>
          {!plan.some((r) => r.ready === ready) && (
            <p>
              {ready
                ? 'Для каждой темы нужно не меньше 10 попыток и 85% верных ответов.'
                : 'Все темы освоены.'}
            </p>
          )}
          {plan
            .filter((r) => r.ready === ready)
            .map((r) => (
              <button key={r.rule.id} className="row" onClick={() => run(r.rule.task, r.rule.id)}>
                <span>
                  №{r.rule.task} · {r.rule.title}
                  <small>{stats(r)}</small>
                </span>
                {ready ? <CheckCircle2 /> : <b>Приоритет {Math.round(r.score)}</b>}
              </button>
            ))}
        </section>
      ))}
    </div>
  )
}
