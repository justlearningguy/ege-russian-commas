import { useId, useState } from 'react'
import { ChevronLeft, ChevronRight, Flame, Info } from 'lucide-react'
import { calendar, dayDate, type Activity } from '../engine/activity'
import { plural } from '../engine/model'

const formatDay = (day: number) => dayDate(day).toLocaleDateString('ru-RU', {day:'numeric',month:'short'})
const days = (n:number) => plural(n,['день','дня','дней'])

export function ActivityPanel({daily,streak}: {daily: Activity; streak: Activity}) {
  const {today,first,practiced} = daily
  const [metric,setMetric]=useState<'count'|'attempts'|'firstRight'>('count')
  const count=daily[metric]
  const amount=(n:number)=>metric==='attempts'?plural(n,['проверка','проверки','проверок']):plural(n)
  const [showInfo,setShowInfo] = useState(false)
  const infoId = useId()
  const [month,setMonth] = useState(false)
  const [cursor,setCursor] = useState<number>()
  const {start,end,offset} = calendar(cursor ?? today,month)
  const dates = Array.from({length:end-start+1},(_,i) => start+i)
  const total = dates.reduce((s,d)=>s+count(d),0)
  const max = Math.max(1,...dates.map(count))
  const label = month ? dayDate(start).toLocaleDateString('ru-RU',{month:'long',year:'numeric'})
    : formatDay(start)+' – '+formatDay(end)+' '+dayDate(end).getFullYear()
  return <section className="sheet block activity">
    <div className="activity-head">
      <h2><Flame className={streak.earnedToday ? 'lit' : ''}/> Активность</h2>
      <div className="buttons">
        <button className="chip" aria-pressed={!month} onClick={()=>{setMonth(false);setCursor(undefined)}}>Неделя</button>
        <button className="chip" aria-pressed={month} onClick={()=>{setMonth(true);setCursor(undefined)}}>Месяц</button>
      </div>
    </div>
    <div className="daily-metrics">
      <div>Решено сегодня<strong>{plural(streak.solvedToday)}</strong></div>
      <div>Подряд<strong>{days(streak.current)}</strong></div>
    </div>
    <p>Счётчик за сегодня и серия обновляются сразу. Остальная статистика обновляется раз в сутки, в полночь по местному времени.</p>
    <div className="buttons">{([['count','Решено'],['attempts','Проверки'],['firstRight','С первого раза']] as const).map(([id,label])=>
      <button key={id} className="chip" aria-pressed={metric===id} onClick={()=>setMetric(id)}>{label}</button>)}</div>
    <p>Вчера<strong> {amount(count(today))}</strong></p>
    <div className="calendar-nav">
      <button className="icon" disabled={start<=first} aria-label={month?'Предыдущий месяц':'Предыдущая неделя'} onClick={()=>setCursor(start-1)}><ChevronLeft/></button>
      <b aria-live="polite">{label}</b>
      <button className="icon" disabled={end>=today} aria-label={month?'Следующий месяц':'Следующая неделя'} onClick={()=>setCursor(end+1)}><ChevronRight/></button>
    </div>
    <div className="calendar">
      {['Пн','Вт','Ср','Чт','Пт','Сб','Вс'].map(d=><small key={d}>{d}</small>)}
      {dates.map((d,i) => {
        const n = count(d)
        const text = formatDay(d) + ' · ' + (d > today ? 'нет данных' : amount(n) + (practiced(d) && !n ? ' · было занятие' : ''))
        return <div className="day"  key={d} style={{gridColumnStart:i===0?offset+1:undefined}}
          role="img" title={text} aria-label={text} aria-current={d===today+1?'date':undefined}>
          {practiced(d) && <i style={{opacity:.08+.18*n/max}}/>}
          <small>{dayDate(d).getDate()}</small>
          <strong>{d>today?'–':n}</strong>
        </div>
      })}
    </div>
    <div className="activity-head">
      <div className="activity-total">
        <b>За {month?'месяц':'неделю'} · {amount(total)}</b>
        <button className="activity-info" aria-label="Как считается активность" aria-expanded={showInfo}
          aria-controls={infoId} onClick={()=>setShowInfo(v=>!v)}
          onKeyDown={e=>{if(e.key==='Escape') setShowInfo(false)}}>
          <Info aria-hidden size={16}/>
        </button>
      </div>
      {end<today && <button className="link" onClick={()=>setCursor(undefined)}>Ко вчерашнему дню</button>}
    </div>
    <small id={infoId} hidden={!showInfo}>«Решено сегодня» учитывает каждое задание один раз за день, включая верные повторы и исправления. «Проверки» включают все попытки. «С первого раза» учитывает только верные первые ответы. В режиме «Решено» каждая карточка с верным последним ответом учитывается один раз в день первого верного решения. Если при повторении допустить ошибку, карточка временно выпадет из прогресса и календаря. После исправления она вернётся на исходную дату. Подсветка отмечает дни с любой проверкой. Для серии нужен хотя бы один верный ответ за день. Засчитываются и повторы, и верное исправление со второй попытки. В №8 и №22 пять соответствий считаются одним заданием. Даты местные.</small>
  </section>
}
