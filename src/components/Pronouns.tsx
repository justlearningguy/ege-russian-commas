import {useSkillContact} from '../sync/exposure'
import {recordCheck,useCheckSeconds} from '../sync/checks'
import type {Attachment} from '../engine/chat'
import {ChatLink} from './Gemini'
import {adverbLabel,pronounLabel} from '../engine/mini'
import { matches,type Quiz } from '../engine/pronouns'

export function Pronouns({active,storage,openChat,quiz:q,change,advance,topic}:{active:boolean;storage:string;openChat?:(task:Attachment)=>void;topic?:string;quiz:Quiz;change:(q:Quiz)=>void;advance:()=>void}){
  useSkillContact(storage,active&&!q.checked,topic??pronounLabel)
  const prompt=topic===adverbLabel?'Найдите все наречия '+q.target.replace('Наречие ',''):topic&&topic!==pronounLabel?'Выберите все примеры — '+q.target:'Выберите '+q.target+' местоимения'
  const correct=q.items.every((_,i)=>matches(q,i))
  const seconds=useCheckSeconds(active&&!q.checked)
  const submit=()=>{
    if(q.checked)return advance()
    recordCheck(storage,{kind:'quiz',card:q,topic:topic??pronounLabel,correct,seconds:seconds()})
    change({...q,checked:true})
  }
  return <article className="sheet exercise pronouns">
    <div className="question">
      <div className="section-id">{topic||pronounLabel} · вне ЕГЭ</div>
      <h2>{prompt}</h2>
      <div className="pronoun-grid">
        {q.items.map((w,i)=>{
          const picked=q.picks.includes(i)
          const right=w.group===q.target
          return <button key={w.id} disabled={q.checked} aria-pressed={picked}
            className={q.checked?(matches(q,i)?right?'hit':'':'miss'):picked?'picked':''}
            onClick={()=>change({...q,picks:picked?q.picks.filter(x=>x!==i):[...q.picks,i]})}>
            <span>{q.checked?(i+1)+'. ':null}{w.before}<b>{w.word}</b>{w.after}</span>
            {q.checked&&<small>{right?(picked?'✓ ':'Пропущено · '):picked?'Лишнее · ':''}{w.group}</small>}
          </button>
        })}
      </div>
      {q.checked&&<p role="status"><b>{correct?'Верно!':'Есть ошибки.'}</b> Верные варианты — {q.items.flatMap((w,i)=>w.group===q.target?[i+1]:[]).join(', ')}.</p>}
      {q.checked&&openChat&&<ChatLink openChat={openChat} label={topic||pronounLabel} context={()=>JSON.stringify({
        условие:prompt,верно:correct,ответ:q.picks.map(i=>i+1),
        ключ:q.items.flatMap((w,i)=>w.group===q.target?[i+1]:[]),
        варианты:q.items.map((w,i)=> (i+1)+'. '+w.before+'['+w.word+']'+w.after+' — '+w.group)
      })}/>}
    </div>
    <div className="actions checking"><button className="primary check" disabled={!q.picks.length} onClick={submit}>{q.checked?'Далее':'Проверить'}</button></div>
  </article>
}
