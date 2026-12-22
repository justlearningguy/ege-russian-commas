import { useId, useState } from 'react'
import { ChevronLeft, ChevronRight, Flame, Info } from 'lucide-react'
import { calendar, dayDate, type Activity } from '../engine/activity'
import { plural } from '../engine/model'

const formatDay = (day: number) => dayDate(day).toLocaleDateString('ru-RU', {day:'numeric',month:'short'})
const days = (n:number) => plural(n,['день','дня','дней'])

export function ActivityPanel({daily}: {daily: Activity}) {
  const {today,current,best,count,first,practiced} = daily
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
      <h2><Flame className={practiced(today) ? 'lit' : ''}/> Активность</h2>
      <div className="buttons">
        <button className="chip" aria-pressed={!month} onClick={()=>{setMonth(false);setCursor(undefined)}}>Неделя</button>
        <button className="chip" aria-pressed={month} onClick={()=>{setMonth(true);setCursor(undefined)}}>Месяц</button>
      </div>
    </div>
    <div className="daily-metrics">
      <div>Решено сегодня<strong>{plural(count(today))}</strong></div>
      <div>Подряд<strong>{days(current)}</strong></div>
      <div>Рекорд<strong>{days(best)}</strong></div>
    </div>
    {!practiced(today) && current > 0 && <p>Проверьте сегодня один ответ, чтобы продолжить серию.</p>}
    <div className="calendar-nav">
      <button className="icon" disabled={start<=first} aria-label={month?'Предыдущий месяц':'Предыдущая неделя'} onClick={()=>setCursor(start-1)}><ChevronLeft/></button>
      <b aria-live="polite">{label}</b>
      <button className="icon" disabled={end>=today} aria-label={month?'Следующий месяц':'Следующая неделя'} onClick={()=>setCursor(end+1)}><ChevronRight/></button>
    </div>
    <div className="calendar">
      {['Пн','Вт','Ср','Чт','Пт','Сб','Вс'].map(d=><small key={d}>{d}</small>)}
      {dates.map((d,i) => {
        const n = count(d)
        const text = formatDay(d) + ' · ' + (d > today ? 'впереди' : plural(n) + (practiced(d) && !n ? ' · было занятие' : ''))
        return <div className="day" key={d} style={{gridColumnStart:i===0?offset+1:undefined}}
          role="img" title={text} aria-label={text} aria-current={d===today?'date':undefined}>
          {practiced(d) && <i style={{opacity:.08+.18*n/max}}/>}
          <small>{dayDate(d).getDate()}</small>
          <strong>{d>today?'–':n}</strong>
        </div>
      })}
    </div>
    <div className="activity-head">
      <div className="activity-total">
        <b>За {month?'месяц':'неделю'} · {plural(total)}</b>
        <button className="activity-info" aria-label="Как считается активность" aria-expanded={showInfo}
          aria-controls={infoId} onClick={()=>setShowInfo(v=>!v)}
          onKeyDown={e=>{if(e.key==='Escape') setShowInfo(false)}}>
          <Info aria-hidden size={16}/>
        </button>
      </div>
      {end<today && <button className="link" onClick={()=>setCursor(undefined)}>К сегодняшнему дню</button>}
    </div>
    <small id={infoId} hidden={!showInfo}>Каждая карточка с верным последним ответом учитывается один раз в день первого верного решения. Если при повторении допустить ошибку, карточка временно выпадет из прогресса и календаря. После исправления она вернётся на исходную дату. Подсветка и серия дней учитывают любое занятие с проверкой ответа, включая ошибки и повторы. В №8 и №22 пять соответствий считаются одним заданием. Даты местные.</small>
  </section>
}
