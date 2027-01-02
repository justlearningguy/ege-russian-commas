import {CheckCircle2,CircleX} from 'lucide-react'
import type {PastAnswer} from '../engine/feedHistory'
import {titles} from '../engine/model'
import {solution} from '../engine/training'
import {instruction} from './Feed'

// Synced attempts contain the first verdict, not the student's original input.
export function PastCard({entry,next,close}:{entry:PastAnswer;next:()=>void;close:()=>void}){
  const {item:q,attempt}=entry
  const paper=q.paper
  const choices=paper?.opts??q.choices
  const date=new Date(attempt.date).toLocaleString('ru-RU',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})
  return <article className="sheet exercise" data-reviewed="true" data-split="false">
    <div className="question">
      <div className="q-head"><div className="section-id">№ {q.taskNumber}</div><h2>{titles[q.taskNumber]}</h2><small>{date}</small></div>
      <div className="task-body">
        <p className="instruction">{instruction(q)}</p>
        {paper?.body&&<p>{paper.body.replaceAll('§','')}</p>}
        {q.round&&<ol>{q.round.forms.map(form=><li key={form}>{form}</li>)}</ol>}
        {!q.round&&q.sentence&&<p>{q.sentence}</p>}
        {paper?.left?.map((text,i)=><p key={i}>{'АБВГД'[i]}) {text.replaceAll('§','')}</p>)}
        {choices&&<ol>{choices.map((text,i)=><li key={i}>{text.replaceAll('§','')}</li>)}</ol>}
      </div>
    </div>
    <div className={'feedback '+(attempt.correct?'yes':'no')}>
      <h3>{attempt.correct?<CheckCircle2/>:<CircleX/>}{attempt.correct?'Верно':'Первый ответ с ошибкой'}</h3>
      <p className="answer"><b>Правильный ответ</b> {solution(q)}</p>
      {!q.round&&q.explanation&&<p>{q.explanation.replaceAll('§','')}</p>}
    </div>
    <div className="actions">
      <button className="plain" onClick={close}>К заданию</button>
      <button className="primary check" onClick={next}>Далее</button>
    </div>
  </article>
}
