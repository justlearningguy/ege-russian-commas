import {useState} from 'react'
import {Sparkles} from 'lucide-react'
import {read,write} from '../engine/storage'
import type {Attempt,Exercise} from '../engine/model'
import {reasons,diagnosis,transferMismatch,summaryOfCauses,type Labels,type Cause} from '../engine/reflection'
import {spellingSummary} from '../engine/automaticWords'
import {wordResults} from '../engine/wordMemory'
import type {Attachment} from '../engine/chat'
import './reflection.css'

const choices=Object.keys(reasons) as Cause[]
export function Reflection({storage,attempt,q,instruction,draft,selected,rule,openChat}:{
  storage:string;attempt:Attempt;q:Exercise;instruction:string;draft:string;selected:number[]
  rule:string;openChat:(attachment:Attachment)=>void
}){
  const key=storage+'.causes'
  const [cause,setCause]=useState<Cause|undefined>(()=>read<Labels>(key,{})[attempt.uid])
  const [failed,setFailed]=useState(false)
  function mark(value:Cause){
    const labels={...read<Labels>(key,{})}
    if(cause===value)delete labels[attempt.uid]
    else labels[attempt.uid]=value
    const ok=write(key,labels)
    setFailed(!ok)
    if(ok)setCause(labels[attempt.uid])
  }
  return <div className="reflection">
    {transferMismatch(q,attempt.notes??[],draft)&&<p>В первом черновике все слова записаны верно. Проверьте, как вы перенесли цифры в ответ.</p>}
    <details>
      <summary>{cause?reasons[cause]:'Почему ошибся?'} · по желанию</summary>
      <div className="buttons">
        {choices.map(value=><button className="chip" key={value} aria-pressed={cause===value}
          onClick={()=>mark(value)}>{reasons[value]}</button>)}
      </div>
      {failed&&<small role="alert">Не удалось сохранить метку на устройстве.</small>}
    </details>
    <button className="link" onClick={()=>openChat(diagnosis(q,instruction,draft,selected,rule,cause,wordResults(q,attempt.notes??[])))}>
      <Sparkles size={17}/>Разобрать ход решения с ИИ
    </button>
  </div>
}

export function ErrorReport({storage,history}:{storage:string;history:Attempt[]}){
  const counts=summaryOfCauses(history,read<Labels>(storage+'.causes',{}))
  const words=spellingSummary(history)
  return <details className="sheet block reflection-report">
    <summary>Причины ошибок и трудные слова</summary>
    <p>Ваши метки сохраняются на этом устройстве и входят в экспорт JSON.</p>
    {choices.filter(c=>counts[c]).map(c=><div key={c}>{reasons[c]} <b>{counts[c]}</b></div>)}
    {!Object.keys(counts).length&&<small>После разбора можно отметить, что помешало решить задание.</small>}
    <h3>Ошибки в черновике</h3>
    {!words.length?<small>Пока нет ошибок в заполненных словах.</small>:<>
      <p>До 10 слов с наибольшим числом ошибок. Учитываются только заполненные позиции.</p>
      {words.slice(0,10).map(({word,pos,task,expected,wrong,total})=>
        <div key={task+':'+word+':'+pos}>
          <span>№{task} · {task===13||task===14?word:<>
            {word.slice(0,pos)}<strong>{expected}</strong>{word.slice(pos+(expected==='·'?0:expected.length))}
          </>}</span>
          <b>{wrong} из {total}</b>
        </div>)}
      {words.slice(0,10).some(w=>w.expected==='·')&&<small>Знак «·» означает, что буква не нужна.</small>}
    </>}
  </details>
}
