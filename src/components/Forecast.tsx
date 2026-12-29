import { useId, useMemo, useState } from 'react'
import type { Attempt } from '../engine/model'
import { dayDate, variantTime } from '../engine/activity'
import { minimumCards, forecast, outlook, sampleSize, type ScorePoint } from '../engine/forecast'

const date = (day:number) => dayDate(day).toLocaleDateString('ru-RU',{day:'numeric',month:'short',year:'2-digit'})

function Chart({points}:{points:ScorePoint[]}) {
  const id = useId()
  const [hover,setHover] = useState<number>()
  const last = points.length-1
  const firstDay = points[0].day
  const span = points[last].day-firstDay
  const active = Math.min(hover??last,last)
  const selected = points[active]
  const values = points.map(p=>p.secondary)
  const low = Math.min(49,Math.max(0,Math.min(...values)-2))
  const high = Math.min(55,Math.max(low+6,Math.max(...values)+2))
  const x = (p:ScorePoint)=>span ? (p.day-firstDay)/span*100 : 50
  const y = (p:ScorePoint)=>(high-p.secondary)/(high-low)*100
  const line = points.map(p=>x(p)+','+y(p)).join(' ')
  return <div className="score-chart">
    <div className="score-caption"><span>{date(selected.day)}</span><b>{selected.secondary} втор.</b></div>
    <div className="score-plot" role="slider" tabIndex={0} aria-label="Прогноз по дням, вторичные баллы"
      aria-valuemin={0} aria-valuemax={last} aria-valuenow={active}
      aria-valuetext={date(selected.day)+' · '+selected.secondary+' вторичных баллов'}
      onKeyDown={e=>{
        const target:Record<string,number>={ArrowLeft:active-1,ArrowDown:active-1,ArrowRight:active+1,ArrowUp:active+1,Home:0,End:last}
        if(Object.hasOwn(target,e.key)){e.preventDefault();setHover(Math.max(0,Math.min(last,target[e.key])))}
      }}
      onBlur={()=>setHover(undefined)}
      onPointerLeave={e=>{if(e.pointerType==='mouse')setHover(undefined)}}
      onPointerMove={pick} onPointerDown={pick}>
      {[high,Math.round((high+low)/2),low].map(v=>
        <span key={v} style={{top:(high-v)/(high-low)*100+'%'}}>{v}</span>)}
      <svg aria-hidden viewBox="0 0 100 100" preserveAspectRatio="none">
        <defs><linearGradient id={id} x2="0%" y2="100%">
          <stop stopColor="currentColor" stopOpacity=".22"/>
          <stop offset="1" stopColor="currentColor" stopOpacity=".015"/>
        </linearGradient></defs>
        {span>0&&<>
          <polygon points={'0,100 '+line+' 100,100'} fill={'url(#'+id+')'}/>
          <polyline points={line} stroke="currentColor" strokeWidth="2.5" vectorEffect="non-scaling-stroke" strokeLinejoin="round" fill="none"/>
        </>}
      </svg>
      <i style={{left:x(selected)+'%',top:y(selected)+'%'}}/>
    </div>
    <div className="score-dates">{span?<><span>{date(firstDay)}</span><span>{date(points[last].day)}</span></>:<span>Первая точка · линия появится в следующий день занятий</span>}</div>
  </div>

  function pick(e:React.PointerEvent<HTMLDivElement>){
    const box=e.currentTarget.getBoundingClientRect()
    const day=firstDay+span*(e.clientX-box.left)/box.width
    setHover(points.reduce((best,p,i)=>Math.abs(p.day-day)<Math.abs(points[best].day-day)?i:best,0))
  }
}

function duration(seconds:number) {
  const minutes=Math.round(seconds/60)
  if (!minutes) return seconds+' с'
  if (minutes<60) return minutes+' мин'
  return Math.floor(minutes/60)+' ч'+(minutes%60?' '+minutes%60+' мин':'')
}

export function Forecast({history}:{history:Attempt[]}) {
  const {covered,seconds}=useMemo(()=>variantTime(history),[history])
  const points=useMemo(()=>forecast(history),[history])
  const {incomplete}=useMemo(()=>outlook(history),[history])
  const now=points.at(-1)
  return <section className="sheet block forecast">
    <h2>Прогноз ЕГЭ</h2>
    <p>Тестовая часть · без сочинения</p>
    <details className="variant-time">
      <summary>Среднее время варианта №1–26 <strong>{seconds===undefined
        ? `Данные по ${covered} из 26` : duration(seconds)}</strong></summary>
      <p>Для каждого номера берём до 10 последних разных заданий и считаем среднее время первой попытки. Учитываем и верные ответы, и ошибки. Повторы пропускаем. Для №4 умножаем среднее время на 5, потому что в варианте пять слов. Затем складываем время всех 26 заданий. {seconds===undefined&&'Оценка появится, когда будет время по всем 26 номерам.'}</p>
    </details>
    {now ? <>
      <div className="score-pair">
        <div>Первичные<strong>{now.primary} <small>из 28</small></strong></div>
        <div>Вторичные<strong>{now.secondary} <small>из 55</small></strong></div>
      </div>
      <Chart points={points}/>
      <p>{now.filled<sampleSize?'Предварительно · ':'Полная выборка · '}{now.filled} из {sampleSize} карточек</p>
      {!!incomplete.length&&<details><summary>Мало данных по {incomplete.length} из 26 номеров</summary>
        <p>Меньше десяти первых ответов по № {incomplete.join(', ')}. Прогноз по этим номерам может резко меняться.</p></details>}
    </> : <p>Проверьте первый ответ, чтобы увидеть прогноз.</p>}
    <details><summary>Как считается прогноз</summary>
      <p>Для зачёта номера нужно дать первые ответы на {minimumCards} разных карточек или больше и набрать не менее 80% возможных баллов. Это 2 балла за №8 и №22 и 1 балл за любой другой номер. До десяти карточек сохраняется пометка «Мало данных».</p>
      <p>Берём первые ответы на последние 10 разных карточек каждого номера. Если решили меньше, учитываем только решённые. Например, 4 верных ответа из 5 в №16 дают ровно 80% и 1 балл в прогнозе.</p>
      <p>В №8 и №22 за пять верных соответствий начисляем 2 балла, за три или четыре — 1, за остальные ответы — 0. Для порога учитываем и частичные баллы. Например, 16 из 20 достаточно для 2 баллов в прогнозе.</p>
      <p>Сумму переводим по <a className="link" href="https://t-j.ru/perevod-ballov-ege-russkii/" target="_blank" rel="noreferrer">шкале 2026 года</a> при нуле за сочинение.</p>
      <p>На графике показаны вторичные баллы на конец каждого дня с новыми карточками за всё время. Выберите точку касанием или стрелками.</p>
    </details>
  </section>
}
