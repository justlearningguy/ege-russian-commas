import { useId, useMemo, useState } from 'react'
import type { Attempt,Mode } from '../engine/model'
import { dayDate, variantTime } from '../engine/activity'
import {StressCheck} from './StressCheck'
import {estimate,stressRows} from '../engine/estimate'
import type {JournalRow} from '../engine/provenance'
type ChartPoint={day:number;covered:number;low:number;high:number;primary?:number}

const date = (day:number) => dayDate(day).toLocaleDateString('ru-RU',{day:'numeric',month:'short',year:'2-digit'})

function Chart({points}:{points:ChartPoint[]}) {
  const id = useId()
  const [hover,setHover] = useState<number>()
  const last = points.length-1
  const firstDay = points[0].day
  const span = points[last].day-firstDay
  const active = Math.min(hover??last,last)
  const selected = points[active]
  const values = points.flatMap(p=>[p.low,p.high])
  const label=selected.low===selected.high?selected.low:selected.low+'–'+selected.high
  const low = Math.min(49,Math.max(0,Math.min(...values)-2))
  const high = Math.min(55,Math.max(low+6,Math.max(...values)+2))
  const x = (p:ChartPoint)=>span ? (p.day-firstDay)/span*100 : 50
  const y = (value:number)=>(high-value)/(high-low)*100
  const line = points.map(p=>x(p)+','+y(p.low)).join(' ')
  const upper = points.slice().reverse().map(p=>x(p)+','+y(p.high)).join(' ')
  return <div className="score-chart">
    <div className="score-caption"><span>{date(selected.day)}</span><b>{label} втор.</b></div>
    <div className="score-plot" role="slider" tabIndex={0} aria-label="Прогноз по дням, вторичные баллы"
      aria-valuemin={0} aria-valuemax={last} aria-valuenow={active}
      aria-valuetext={date(selected.day)+' · '+(selected.primary===undefined?'охват '+selected.covered+' из 26':selected.primary+' первичных')+', '+label+' вторичных баллов'}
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
          <polygon points={line+' '+upper} fill={'url(#'+id+')'}/>
          <polyline points={upper} stroke="currentColor" strokeWidth="2" fill="none" vectorEffect="non-scaling-stroke"/>
          <polyline points={line} stroke="currentColor" strokeWidth="2.5" vectorEffect="non-scaling-stroke" strokeLinejoin="round" fill="none"/>
        </>}
      </svg>
      {[...new Set([selected.low,selected.high])].map(value=><i key={value} style={{left:x(selected)+'%',top:y(value)+'%'}}/>)}
    </div>
    <div className="score-dates">{span?<><span>{date(firstDay)}</span><span>{date(points[last].day)}</span></>:<span>Первая точка · линия появится в следующий день занятий</span>}</div>
    {points.some(p=>p.covered<26)&&<p>За выбранный день достаточно данных по {selected.covered} из 26 номеров. Границы показывают результат при нуле и максимуме за недостающие номера. Это не интервал вероятности.</p>}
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

export function Forecast({history,checks,through,storage,start,live}:{
  history:Attempt[];checks:JournalRow[];through:number;storage:string;start:(mode:Mode)=>void;live:Attempt[]
}){
  const {current,timeline:points,missing,legacy}=useMemo(()=>estimate(history,checks,through),[history,checks,through])
  const {covered,seconds}=useMemo(()=>{
    const sets=stressRows(checks,through)
    return variantTime(history,sets.map(({a})=>a.seconds))
  },[history,checks,through])
  return <section className="sheet block forecast">
    <h2>Прогноз ЕГЭ</h2>
    <p>Тестовая часть · №1–26 · по {date(through)}</p>
    {current?<div className="score-pair">
      <div>Первичные<strong>{current.primary} <small>из 28</small></strong></div>
      <div>Вторичные<strong>{current.secondary} <small>из 55</small></strong></div>
    </div>:<>
      <p>Для прогноза нужны новые задания без подсказок. Достаточно данных по {26-missing.length} из 26 номеров.</p>
      <details><summary>Каких проверок не хватает</summary>
        <p>Номер и сколько ещё нужно решить. Для №4 считаем только пятёрки. Если новых заданий нет, прогноз подождёт пополнения базы.</p>
        <div className="missing-tasks">{missing.map(({task,need})=>task===4?<span key={task}>№4 · ещё {need}</span>:
          <button className="secondary" key={task} onClick={()=>start(task)}>№{task} · ещё {need}</button>)}</div>
      </details>
    </>}
    {!!points.length&&<>{!current&&<p>История по дням</p>}<Chart points={points}/></>}
    <p>Вторичные баллы условны при нуле за сочинение. <a className="link" href="https://t-j.ru/perevod-ballov-ege-russkii/" target="_blank" rel="noreferrer">Шкала 2026 года</a>.</p>
    <StressCheck storage={storage} history={live}/>
    <details className="variant-time">
      <summary>Среднее время варианта №1–26 <strong>{seconds===undefined
        ? `Данные по ${covered} из 26` : duration(seconds)}</strong></summary>
      <p>Складываем среднее активное время до десяти последних первых попыток каждого номера. Для №4 берём время пятёрки, пока их нет — время одного слова, умноженное на пять.</p>
    </details>
    <details><summary>Как считается прогноз</summary>
      <p>По каждому номеру нужны три разных задания за 90 дней, из них хотя бы одно за 30 дней. Первая попытка с подсказкой исключается, «Не знаю» без помощи даёт ноль. Знакомые по мини-тренировкам примеры пропускаем.</p>
      <p>При небольшой выборке оценка номера ближе к вашей общей точности. В №4 оценивается вся пятёрка. За №8 и №22 возможны 0, 1 или 2 балла. Складываем ожидаемые баллы и округляем один раз. Переводим по шкале 2026 года без сочинения.</p>
      <p>График показывает вторичные баллы на конец дней с новыми заданиями с учётом охвата на каждую дату. Выберите точку касанием или стрелками.</p>
      <p>Тренировка отличается от экзамена, в том числе свободной расстановкой запятых и подбором сложных тем. Записей с неполными сведениями о помощи или форме ответа за 90 дней — {legacy}.</p>
    </details>
  </section>
}
