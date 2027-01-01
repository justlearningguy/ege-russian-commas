import {useExposure} from '../sync/exposure'
import {recordCheck,useCheckSeconds} from '../sync/checks'
import type {Attachment} from '../engine/chat'
import {ChatLink} from './Gemini'
import {useRef, useState} from 'react'
import {concise} from '../engine/brief'
import {Check,Zap} from 'lucide-react'
import type {Micro} from '../engine/micro'
import {recallAnswer,recallMatch} from '../engine/recall'
import {dayNumber} from '../engine/activity'
import {recordQuick} from '../sync/drills'
import './game.css'

export function QuickCard({active,openChat,card,storage,change,next}:{active:boolean;openChat?:(task:Attachment)=>void;card:Micro;storage:string;change:(c:Micro)=>void;next:()=>void}){
  useExposure(storage,card.id.replace(/-\d+$/,""),active&&!card.checked,"quick")
  const seconds=useCheckSeconds(active&&!card.checked)
  const [warning,setWarning]=useState(false)
  const [error,setError]=useState('')
  const input=useRef<HTMLInputElement>(null)
  const draft=card.draft??''
  const correct=card.pick===card.answer
  const writing=!card.revealed&&!card.checked
  const letters=card.letters
  const prompt=letters&&!card.revealed?'Впишите пропущенные буквы по порядку':card.prompt
  const finish=(pick?:string)=>{
    if(card.checked)return
    const checked={...card,pick,checked:true}
    recordCheck(storage,{kind:'quick',card:checked,correct:pick===card.answer,seconds:seconds()})
    recordQuick(storage,checked,dayNumber(new Date()))
    change(checked)
  }
  const submit=()=>{
    const match=recallMatch(card,draft)
    if(match===undefined){
      setError(letters?'Нужно знаков — '+letters.length+'. Для пустого места введите дефис.':
        'Не удалось распознать ответ. Уточните формулировку или откройте варианты.')
      return
    }
    input.current?.blur()
    finish(match?card.answer:undefined)
  }
  return <article className="sheet exercise quick">
    <div className="question"><div className="section-id"><Zap/> Мини · №{card.task} · вне статистики ЕГЭ</div>
      <h2>{prompt}</h2>
      <p>{card.quote.split('§').map((s,i)=>i%2?<strong key={i}>{s}</strong>:s)}</p>
      {writing&&<form className="recall-input" onSubmit={e=>{e.preventDefault();if(draft.trim())submit()}}>
        <label>Ответ по памяти
          <input ref={input} value={draft} autoComplete="off" autoCorrect="off" spellCheck={false}
            maxLength={120} enterKeyHint="done" placeholder={letters?'Без буквы — дефис':card.task===8?'Можно коротко':card.task===13?'Слово или способ написания':'Ваш ответ'}
            onChange={e=>{setWarning(false);setError('');change({...card,draft:e.target.value})}}/>
        </label>
        {error&&<small role="alert">{error}</small>}
        {warning?<div className="recall-warning">
          <p role="status">Попробуйте сначала вспомнить ответ самостоятельно. С вариантами легче угадать.</p>
          <button type="button" className="secondary" onClick={()=>{setWarning(false);input.current?.focus()}}>Ещё подумаю</button>
          <button type="button" className="link" onClick={()=>change({...card,revealed:true})}>Всё равно показать</button>
        </div>:<div className="recall-actions">
          <button type="submit" className="primary check" disabled={!draft.trim()}>Проверить</button>
          <button type="button" className="link" onClick={()=>{setError('');setWarning(true)}}>Показать варианты</button>
        </div>}
      </form>}
      {(card.revealed||card.checked&&!card.draft)&&<div className="quick-options">{card.options.map(o=>
        <button key={o} disabled={card.checked} aria-pressed={card.pick===o}
          className={card.checked?o===card.answer?'right':o===card.pick?'miss':'':''}
          onClick={()=>finish(o)}>{o}{card.checked&&o===card.answer&&<Check/>}</button>)}</div>}
      {card.checked&&<div role="status" className="recall-result">
        {!card.revealed&&card.draft&&<p>Ваш ответ — {card.draft}</p>}
        <b>{correct?'Верно! ':'Есть ошибка. '}Ответ — {card.revealed?card.answer:recallAnswer(card)}</b>
        <p>{concise(card.reason.split('\n')[0])}</p>
        {card.reason!==concise(card.reason.split('\n')[0])&&<details className="breakdown"><summary>Подробный разбор</summary><p>{card.reason}</p></details>}</div>}
      {card.checked&&openChat&&<ChatLink openChat={openChat} label={'Мини · №'+card.task} context={()=>JSON.stringify({
        номер:card.task,условие:prompt,текст:card.quote.replaceAll('§','**'),верно:correct,
        варианты:card.revealed?card.options:undefined,ответ:card.revealed?card.pick:draft,
        ключ:card.revealed?card.answer:recallAnswer(card),разбор:card.reason
      })}/>}
    </div>
    {card.checked&&<div className="actions checking"><button className="primary check" onClick={next}>Далее</button></div>}
  </article>
}
