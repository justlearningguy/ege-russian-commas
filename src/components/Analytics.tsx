import {mastery} from '../engine/estimate'
import type {JournalRow} from '../engine/provenance'
import {learning,statusFor} from '../engine/learning'
import { ErrorReport } from './Reflection'
import { Forecast } from './Forecast'
import { keys, read, write } from '../engine/storage'
import { useState } from 'react'
import { firstAttempts } from '../engine/activity'
import {
  ALL_TASKS,
  type Progress,
  type Mode,
  titles,
  plural,
} from '../engine/model'
import { accuracy, streak } from '../engine/recommendation'
import { ActivityPanel } from './ActivityPanel'
import type { Activity } from '../engine/activity'
import { topic, byTag } from '../rules'
interface Actions {
  checks?:JournalRow[]
  live?:Progress['history']
  storage: string
  progress: Progress
  start: (mode: Mode, tag?: string, limit?: number, review?: boolean) => void
}
const period = 50
const pct = (r: number) => Math.round(r * 100) + '%'
export function Stats({ progress, start, daily, streak: liveStreak, storage, checks=[], live }: Actions & { daily: Activity; streak: Activity }) {
  const [expanded, setExpanded] = useState(() => read<boolean>(keys.statsExpanded, true))
  const [errorsOpen,setErrorsOpen] = useState(()=>read<boolean>(keys.errorsExpanded,true))
  const [extraOpen,setExtraOpen] = useState(()=>read<boolean>(keys.extraExpanded,false))
  const { history } = progress
  const recent = history.slice(-period)
  const all = firstAttempts(history,Infinity)
  const first = all.slice(-period)
  const [detail,setDetail]=useState<number>()
  const corrected=new Set<string>(),wrong=new Set<string>()
  const selected=new Set(recent)
  for(const a of history){
    if(a.correct&&wrong.delete(a.id)&&selected.has(a))corrected.add(a.id)
    if(!a.correct)wrong.add(a.id)
  }
  const skills=learning(history)
  const rules=mastery(history,checks,daily.today)
  const subtopics=new Map<string,number>()
  for(const a of recent)for(const term of a.facets??[]){
    if(!term.startsWith('!')||term.includes('«'))continue
    const name=term.slice(1)
    subtopics.set(name,(subtopics.get(name)??0)+1)
  }
  const errors = new Map<string, number>()
  for (const item of recent)
    for (const m of item.mistakes) {
      const key = m.tag + '/' + m.kind
      errors.set(key, (errors.get(key) || 0) + 1)
    }
  const top = [...errors.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5)
  return (
    <div className="stack profile-body">
      <ActivityPanel daily={daily} streak={liveStreak} />
      <Forecast history={history} checks={checks} storage={storage} through={daily.today} start={start} live={live??history}/>
      <section className="sheet block accuracy-block">
        <h2 className="accuracy-title">Точность <strong>{first.length ? pct(accuracy(first)) : '—'}</strong></h2>
        <p>{first.length ? `Верно с первой попытки — ${first.filter(a=>a.correct).length} из ${first.length}. ` : ''}Учитываем первые ответы на последние {period} разных заданий ЕГЭ. Повторы не влияют на точность и прогноз.</p>
        <details className="rule-progress">
          <summary>Освоение правил</summary>
          <p>За последние 90 дней учитываем разные примеры и дни с подтверждённым самостоятельным ответом. Для устойчивого освоения нужна успешная проверка после недельной паузы.</p>
          {!rules.length&&<p>Начните с любого номера, чтобы увидеть первые наблюдения.</p>}
          {rules.map(r=><button className="row" key={r.tag} onClick={()=>r.action==='mistakes'?start('mistakes',r.tag):start(r.task,r.tag,undefined,r.action==='review')}>
            <span>№{r.task} · {topic(r.tag)}
              <small>{r.status} · верных примеров {r.examples} · дней {r.days}{r.delayed?' · после паузы ✓':''}</small>
              <small>{r.scarce?'Мало разных примеров в базе. ':r.insufficient?'Мало данных. ':''}{r.refresh?'Пора повторить. ':''}{r.action==='mistakes'?'Исправить ошибки':r.action==='review'?'Повторить знакомое':'Тренировать правило'} →</small>
            </span>
          </button>)}
        </details>
        <details className="task-stats extra-stats"  open={extraOpen} onToggle={e=>{
          setExtraOpen(e.currentTarget.open)
          write(keys.extraExpanded,e.currentTarget.open)
        }}>
          <summary>Дополнительные показатели</summary>
          <div className="metrics">
            <div>Верно подряд<strong>{streak(history)}</strong></div>
            <div>Рекорд серии<strong>{plural(daily.best,['день','дня','дней'])}</strong></div>
            <div>Исправлено<strong>{corrected.size}</strong></div>
          </div>
          <p>Серия верных ответов включает повторы. Исправленные задания считаем один раз за последние {period} проверок.</p>
        </details>
        <details className="task-stats" open={expanded} onToggle={e => {
          const next = e.currentTarget.open
          setExpanded(next)
          write(keys.statsExpanded, next)
        }}>
        <summary>По заданиям</summary>
        {ALL_TASKS.map((t) => {
          const a = first.filter((item) => item.task === t)
          const rows=detail===t?all.filter(x=>x.task===t):[]
          const trend=rows.map((_,i)=>accuracy(rows.slice(Math.max(0,i-9),i+1)))
          return (
            <div key={t}><button className="stat-row" aria-expanded={detail===t} onClick={() => setDetail(detail===t?undefined:t)}>
              <b>№{t}</b>
              <span>{titles[t]}</span>
              <span>
                {a.filter((x) => x.correct).length} из {a.length}
              </span>
              <progress max={1} value={accuracy(a)} />
              <b>{a.length ? pct(accuracy(a)) : '—'}</b>
            </button>
            {detail===t&&<div className="trend">
              {trend.length>1?<><p>Точность за всё время · окно до 10 новых карточек · сейчас {pct(trend.at(-1)!)}</p>
              <svg role="img" aria-label={'Изменение точности от '+pct(trend[0])+' до '+pct(trend.at(-1)!)} viewBox="0 0 300 60" preserveAspectRatio="none">
                <polyline points={trend.map((r,i)=>i*300/(trend.length-1)+','+(57-54*r)).join(' ')} fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke"/>
              </svg></>:<p>Для графика нужны две разные карточки.</p>}
              {[...subtopics].filter(([name])=>name.startsWith('№'+t+' · ')).sort((a,b)=>b[1]-a[1]).slice(0,4).map(([name,count])=>
                <p key={name}>{name.split(' · ')[1]} · ошибок в выборке — {count} · {statusFor(skills.get(name)!)}</p>)}
              <button className="link" onClick={()=>start(t)}>Тренировать №{t} →</button></div>}</div>
          )
        })}
        </details>
      </section>
      <details className="sheet block frequent-errors" open={errorsOpen} onToggle={e=>{
          setErrorsOpen(e.currentTarget.open)
          write(keys.errorsExpanded,e.currentTarget.open)
        }}>
        <summary>Частые ошибки</summary>
        <h3>Правила и типы ошибок</h3>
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
        <ErrorReport storage={storage} history={history}/>
      </details>
    </div>
  )
}
