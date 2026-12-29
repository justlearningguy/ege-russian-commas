import {useLayoutEffect,useMemo,useRef,useState,type ReactNode} from 'react'
import {Minimize2} from 'lucide-react'
import {hyphenateSync} from 'hyphen/ru'
import type {Exercise} from '../engine/model'
import {instruction} from './Feed'
import {PaperEditor} from './PaperEditor'
import {Countdown} from './Pacing'

const offsets=new Map<string,number>()
export default function Reader({q,close,check,unknown,second,draft,change,editor,disabled,memory,left}:{
  memory?:ReactNode;left:number
  q:Exercise;close:()=>void;check:()=>void;unknown:()=>void;second:boolean;draft:string;change:(draft:string)=>void;editor:ReactNode;disabled:boolean
}){
  const dialog=useRef<HTMLDialogElement>(null),rail=useRef<HTMLDivElement>(null),text=useRef<HTMLElement>(null)
  const [answers,setAnswers]=useState(false)
  const source=useMemo(()=>{
    const p=q.paper
    const lines=p?.left&&q.taskNumber===22?p.left:p?.left?p.opts:p?.body?[p.body]:p?.opts??q.choices??[q.sentence??'']
    return lines?.map((s,i)=><p key={i}>{lines.length>1&&(q.taskNumber===22?'АБВГД'[i]+') ':(i+1)+'. ')}{s.split('§').map((part,j)=>j%2?<strong key={j}>{hyphenateSync(part)}</strong>:hyphenateSync(part))}</p>)
  },[q])
  useLayoutEffect(()=>{
    const el=dialog.current!,page=text.current!
    el.showModal()
    page.scrollTop=offsets.get(q.id)??document.querySelector<HTMLElement>('.feed-slide:not(.preview) .passage div')?.scrollTop??0
    return ()=>{
      offsets.set(q.id,page.scrollTop)
      const original=document.querySelector<HTMLElement>('.feed-slide:not(.preview) .passage div')
      if(original)original.scrollTop=page.scrollTop
      el.close()
    }
  },[q.id])
  function go(right:boolean){
    const el=rail.current!
    el.scrollTo({left:right?el.clientWidth:0,behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'instant':'smooth'})
  }
  return <dialog ref={dialog} className="reader" lang="ru" aria-label="Полноэкранное чтение" onCancel={close}
    onKeyDown={e=>{if(e.target instanceof HTMLInputElement || (e.target instanceof Element&&e.target.closest("[data-slot]")))return
      if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();e.stopPropagation();go(e.key==='ArrowRight')}}}>
    <header><b>№{q.taskNumber}</b>
      <button aria-pressed={!answers} onClick={()=>go(false)}>Текст</button>
      <button aria-pressed={answers} onClick={()=>go(true)}>Ответы</button>
      <button className="icon" aria-label="Выйти из полноэкранного режима" onClick={close}><Minimize2/></button>
    </header>
    <div className="reader-rail" ref={rail} onScroll={e=>setAnswers(e.currentTarget.scrollLeft>e.currentTarget.clientWidth/2)}>
      <section ref={text} tabIndex={0} aria-label="Чтение"><small>{instruction(q)}</small>{source}
        <button className="link" onClick={()=>go(true)}>К ответам →</button></section>
      <section tabIndex={0} aria-label="Ответы"><p>{instruction(q)}</p>
        {q.paper?<PaperEditor answersOnly item={q} checked={false} draft={draft} change={change} submit={check}/>:editor}
        {memory}
        {second&&<p role="status">Есть ошибка. Исправьте ответ или откройте разбор. В статистике останется первый ответ.</p>}
        <div className="actions checking">
          <Countdown left={left}/>
          <button className="plain" disabled={left>0} onClick={unknown}>{second?'К разбору':'Не знаю'}</button>
          <button className="primary check" onClick={check} disabled={disabled||left>0}>{second?'Ещё раз':'Проверить'}</button>
        </div>
      </section>
    </div>
  </dialog>
}
