import {useState} from 'react'
import {Sparkles} from 'lucide-react'
import {read,write} from '../engine/storage'
import type {Attempt,Exercise} from '../engine/model'
import {reasons,causesOf,toggleCause,diagnosis,transferMismatch,summaryOfCauses,type Labels,type Cause} from '../engine/reflection'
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
  const [causes,setCauses]=useState(()=>causesOf(read<Labels>(key,{})[attempt.uid]))
  const [failed,setFailed]=useState(false)
  function mark(value:Cause){
    const labels=toggleCause(read<Labels>(key,{}),attempt.uid,value)
    const ok=write(key,labels)
    setFailed(!ok)
    if(ok)setCauses(causesOf(labels[attempt.uid]))
  }
  return <div className="reflection">
    {transferMismatch(q,attempt.notes??[],draft)&&<p>В первом черновике все слова записаны верно. Проверьте, как вы перенесли цифры в ответ.</p>}
    <fieldset>
      <legend>Почему ошибся? <small>Можно выбрать несколько причин</small></legend>
      <div className="buttons">
        {choices.map(value=><button className="chip" type="button" key={value} aria-pressed={causes.includes(value)}
          onClick={()=>mark(value)}>{reasons[value]}</button>)}
      </div>
      {failed&&<small role="alert">Не удалось сохранить метку на устройстве.</small>}
    </fieldset>
    <button className="link" onClick={()=>openChat(diagnosis(q,instruction,draft,selected,rule,causes,wordResults(q,attempt.notes??[])))}>
      <Sparkles size={17}/>Разобрать ход решения с ИИ
    </button>
  </div>
}

export function ErrorReport({storage,history}:{storage:string;history:Attempt[]}){
  const counts=summaryOfCauses(history,read<Labels>(storage+'.causes',{}))
  const words=spellingSummary(history)
  return <section className="reflection-report">
    <h3>Причины ошибок</h3>
    <p>Метки за всё время на этом устройстве. Они входят в экспорт JSON.</p>
    {choices.filter(c=>counts[c]).map(c=><div key={c}>{reasons[c]} <b>{counts[c]}</b></div>)}
    {!Object.keys(counts).length&&<small>После разбора можно отметить, что помешало решить задание.</small>}
    <h3>Трудные слова</h3>
    {!words.length?<small>Пока нет ошибок в заполненных словах.</small>:<>
      <p>До 10 слов с наибольшим числом ошибок в черновике за всё время. Учитываются только заполненные позиции.</p>
      {words.slice(0,10).map(({word,pos,task,expected,wrong,total})=>
        <div key={task+':'+word+':'+pos}>
          <span>№{task} · {task===13||task===14?word:<>
            {word.slice(0,pos)}<strong>{expected}</strong>{word.slice(pos+(expected==='·'?0:expected.length))}
          </>}</span>
          <b>{wrong} из {total}</b>
        </div>)}
      {words.slice(0,10).some(w=>w.expected==='·')&&<small>Знак «·» означает, что буква не нужна.</small>}
    </>}
  </section>
}
