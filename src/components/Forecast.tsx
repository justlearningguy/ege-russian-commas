import { useId, useMemo, useState } from 'react'
import type { Attempt,Mode } from '../engine/model'
import { dayDate, variantTime } from '../engine/activity'
import {estimate,stressRows} from '../engine/estimate'
import type {JournalRow} from '../engine/provenance'
type ChartPoint={day:number;covered:number;secondary:number;primary:number}

const date = (day:number) => dayDate(day).toLocaleDateString('ru-RU',{day:'numeric',month:'short',year:'2-digit'})

function Chart({points}:{points:ChartPoint[]}) {
  const id = useId()
  const [hover,setHover] = useState<number>()
  const last = points.length-1
  const firstDay = points[0].day
  const span = points[last].day-firstDay
  const active = Math.min(hover??last,last)
  const selected = points[active]
  const values = points.map(p=>p.secondary)
  const label=selected.secondary
  const low = Math.min(49,Math.max(0,Math.min(...values)-2))
  const high = Math.min(55,Math.max(low+6,Math.max(...values)+2))
  const x = (p:ChartPoint)=>span ? (p.day-firstDay)/span*100 : 50
  const y = (value:number)=>(high-value)/(high-low)*100
  const line = points.map(p=>x(p)+','+y(p.secondary)).join(' ')
  return <div className="score-chart">
    <div className="score-caption"><span>{date(selected.day)}</span><b>{label} втор.</b></div>
    <div className="score-plot" role="slider" tabIndex={0} aria-label="Прогноз по дням, вторичные баллы"
      aria-valuemin={0} aria-valuemax={last} aria-valuenow={active}
      aria-valuetext={date(selected.day)+' · '+(selected.covered<26?'охват '+selected.covered+' из 26':selected.primary+' первичных')+', '+label+' вторичных баллов'}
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
      <i style={{left:x(selected)+'%',top:y(selected.secondary)+'%'}}/>
    </div>
    {span>0&&<div className="score-dates"><span>{date(firstDay)}</span><span>{date(points[last].day)}</span></div>}
    {selected.covered<26&&<small>Баллы только за часть теста · {selected.covered} из 26 номеров</small>}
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

export function Forecast({history,checks,through,start}:{
  history:Attempt[];checks:JournalRow[];through:number;start:(mode:Mode)=>void
}){
  const {current,timeline:points,missing,legacy,wordEstimate}=useMemo(()=>estimate(history,checks,through),[history,checks,through])
  const {covered,seconds}=useMemo(()=>{
    const sets=stressRows(checks,through,history)
    return variantTime(history,sets.map(({a})=>a.seconds))
  },[history,checks,through])
  return <section className="sheet block forecast">
    <h2>Прогноз ЕГЭ</h2>
    <small>Без сочинения · по {date(through)}</small>
    {current&&<div className="score-pair">
      <div>Первичные<strong>{current.primary} <small>из 28</small></strong></div>
      <div>Вторичные<strong>{current.secondary} <small>из 55</small></strong></div>
    </div>}
    {!!points.length&&<Chart points={points}/>}
    {!current&&<details>
      <summary>Оценено {26-missing.length} из 26 · Что решить</summary>
      <p>Решите указанное число новых заданий без подсказок.</p>
      <div className="missing-tasks">{missing.map(({task,need})=>
        <button className="secondary" key={task} onClick={()=>start(task)}>№{task} · ещё {need}</button>)}</div>
    </details>}
    {(wordEstimate||missing.some(m=>m.task===4))&&<div className="stress-start">
      {wordEstimate&&<small>№4 оценён по отдельным словам</small>}
      <button className="link" onClick={()=>start(4)}>Пройти №4</button>
    </div>}
    <details className="variant-time">
      <summary>Время на тест <strong>{seconds===undefined?'—':duration(seconds)}</strong></summary>
      {seconds===undefined&&<p>Нужны замеры по всем номерам. Пока есть данные по {covered} из 26.</p>}
      <p>Для каждого номера берём среднее время за последние 10 первых попыток и складываем результаты. В №4 учитываем время на пять слов. Если пятёрок ещё нет, умножаем среднее время на слово на пять.</p>
    </details>
    <details><summary>Как считается прогноз</summary>
      <p>Нужно по три новых задания каждого номера за 90 дней, хотя бы одно из них за последние 30. Считаем первые ответы, исключаем подсказки и знакомые по мини-тренировкам задания. «Не знаю» даёт ноль.</p>
      <p>В №4 оцениваем всю пятёрку. Если свежих пятёрок мало, для оценки используем от 15 разных слов. За №8 и №22 можно получить от 0 до 2 баллов.</p>
      <p>Округляем сумму ожидаемых баллов. Для перевода по <a className="link" href="https://t-j.ru/perevod-ballov-ege-russkii/" target="_blank" rel="noreferrer">шкале 2026 года</a> берём ноль за сочинение.</p>
      <p>Выберите день касанием или стрелками. Рост баллов может означать, что стало больше оценённых номеров.</p>
      {legacy>0&&<p>Записей с неполными данными о подсказках или ответе за 90 дней — {legacy}.</p>}
    </details>
  </section>
}
