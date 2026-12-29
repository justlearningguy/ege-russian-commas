import {noteRows} from '../engine/wordMemory'
import {useLayoutEffect,useRef,useState} from 'react'
import {Timer} from 'lucide-react'
import {remaining,reviewAnswer} from '../engine/pacing'
import type {Exercise} from '../engine/model'
import './pacing.css'

// The trainer owns the active clock (including restored elapsed time). The
// timeout only paints the countdown, never submits or advances the card.
export function useCountdown(minimum:number,running:boolean,serial:number,activeTime:()=>number){
  const [left,setLeft]=useState(0)
  useLayoutEffect(()=>{
    if(!running || !minimum){
      setLeft(0)
      return
    }
    let timer:number
    const tick=()=>{
      const ms=activeTime()
      const next=remaining(minimum,ms)
      setLeft(next)
      if(next>0)timer=window.setTimeout(tick,1000-(ms%1000))
    }
    tick()
    return ()=>window.clearTimeout(timer)
  },[minimum,running,serial])
  return left
}

export function Countdown({left}:{left:number}){
  return left>0 ? <div className="pace-wait" role="timer">
    <Timer aria-hidden="true" size={16}/>До проверки ещё {left} с
  </div> : null
}

export function Recheck({q,selected,draft,notes,back,confirm}:{
  q:Exercise;selected:number[];draft:string;notes?:string[];back:()=>void;confirm:()=>void
}){
  const dialog=useRef<HTMLDialogElement>(null)
  useLayoutEffect(()=>{
    const el=dialog.current!
    el.showModal()
    return ()=>el.close()
  },[])
  const prompt=q.paper?.left?'Сверьте соответствия по порядку, от А до Д.'
    :q.choices||q.paper?.opts||q.taskNumber===15
    ? 'Сверьте каждую цифру. Все нужные отметки на месте?'
    : q.stress?'Произнесите слово с выбранным ударением.'
    : q.sentence && !q.paper && !q.grammar && !q.lexical && !q.paronym
      ?'Прочитайте предложение ещё раз. Все запятые на месте?'
      :'Сверьте написание ответа с условием задания.'
  let position=0
  return <dialog ref={dialog} className="pace-review" aria-label="Перепроверка"
    onCancel={back} onKeyDown={event=>{
      event.stopPropagation()
      if(event.repeat&&event.key==='Enter')event.preventDefault()
    }}>
    <h2>Перепроверьте ответ</h2>
    <p>{prompt}</p>
    <div className="pace-answer">{reviewAnswer(q,selected,draft)}</div>
    {notes?.some(Boolean)&&<div className="pace-notes">
      <strong>Ваш черновик</strong>
      {noteRows(q).map((row,i)=><div key={i}><b>{i+1}</b> {row.map(()=>notes[position++]||'…').join(' · ')}</div>)}
    </div>}
    <div className="buttons">
      <button className="secondary" onClick={back}>Изменить</button>
      <button className="primary" onClick={confirm}>Отправить</button>
    </div>
  </dialog>
}
