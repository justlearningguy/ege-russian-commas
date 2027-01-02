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
  storage: string
  progress: Progress
  start: (mode: Mode, tag?: string, limit?: number, review?: boolean) => void
}
const period = 50
const pct = (r: number) => Math.round(r * 100) + '%'
function ruleAdvice(rule:ReturnType<typeof mastery>[number]){
  if(rule.scarce)return 'Мало примеров в базе. '
  if(rule.insufficient)return rule.examples<2?'Нужны разные примеры. ':'Повторите в другой день. '
  return rule.refresh?'Пора повторить. ':''
}
export function Stats({ progress, start, daily, streak: liveStreak, storage, checks=[] }: Actions & { daily: Activity; streak: Activity }) {
  const [expanded, setExpanded] = useState(() => read<boolean>(keys.statsExpanded, false))
  const [errorsOpen,setErrorsOpen] = useState(()=>read<boolean>(keys.errorsExpanded,false))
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
      <Forecast history={history} checks={checks} through={daily.today} start={start}/>
      <section className="sheet block accuracy-block">
        <h2 className="accuracy-title">Точность <strong>{first.length ? pct(accuracy(first)) : '—'}</strong></h2>
        <small>{first.length ? `С первой попытки верно ${first.filter(a=>a.correct).length} из ${first.length}` : 'Появится после первых ответов'}</small>
        <details className="rule-progress">
          <summary>Освоение правил</summary>
          {rules.length?<p>За 90 дней считаем верные ответы на разные примеры без отмеченной подсказки. В старых записях подсказки могли не сохраниться. Для устойчивого освоения нужен успех после недельной паузы.</p>
            :<p>Начните с любого номера.</p>}
          {rules.map(r=><button className="row" key={r.tag} onClick={()=>r.action==='mistakes'?start('mistakes',r.tag):start(r.task,r.tag,undefined,r.action==='review')}>
            <span>№{r.task} · {topic(r.tag)}
              <small>{r.status} · {plural(r.examples,['верный пример','верных примера','верных примеров'])} · {plural(r.days,['день','дня','дней'])}{r.delayed?' · после паузы ✓':''}</small>
              <small>{ruleAdvice(r)}{r.action==='mistakes'?'Исправить ошибки':r.action==='review'?'Повторить знакомое':'Тренировать правило'} →</small>
            </span>
          </button>)}
        </details>
        <details className="task-stats extra-stats"  open={extraOpen} onToggle={e=>{
          setExtraOpen(e.currentTarget.open)
          write(keys.extraExpanded,e.currentTarget.open)
        }}>
          <summary>Серии и исправления</summary>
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
        <p>Точность по последним {period} разным заданиям. Повторы не учитываются.</p>
        {ALL_TASKS.map((t) => {
          const a = first.filter((item) => item.task === t)
          const rows=detail===t?all.filter(x=>x.task===t):[]
          const latest=rows.slice(-10)
          const previous=rows.slice(-20,-10)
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
              {latest.length>1&&<p>Последние {latest.length} · {pct(accuracy(latest))}
                {previous.length>0&&` · ранее за ${previous.length} — ${pct(accuracy(previous))}`}</p>}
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
        {!!top.length && <p>За последние {period} попыток, включая исправленные ошибки.</p>}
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
