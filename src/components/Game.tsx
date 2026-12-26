import {concise} from '../engine/brief'
import {Check,Zap} from 'lucide-react'
import type {Micro} from '../engine/micro'
import {dayNumber} from '../engine/activity'
import {recordQuick} from '../sync/drills'
import './game.css'

export function QuickCard({card,storage,change,next}:{card:Micro;storage:string;change:(c:Micro)=>void;next:()=>void}){
  const correct=card.pick===card.answer
  return <article className="sheet exercise quick">
    <div className="question"><div className="section-id"><Zap/> Мини · №{card.task} · вне статистики ЕГЭ</div>
      <h2>{card.prompt}</h2>
      <p>{card.quote.split('§').map((s,i)=>i%2?<strong key={i}>{s}</strong>:s)}</p>
      <div className="quick-options">{card.options.map(o=><button key={o} disabled={card.checked} aria-pressed={card.pick===o}
        className={card.checked?o===card.answer?'right':o===card.pick?'miss':'':''}
        onClick={()=>{
          if(card.checked)return
          const checked={...card,pick:o,checked:true}
          recordQuick(storage,checked,dayNumber(new Date()))
          change(checked)
        }}>{o}{card.checked&&o===card.answer&&<Check/>}</button>)}</div>
      {card.checked&&<div role="status"><b>{correct?'Верно!':'Ответ — '+card.answer}</b><p>{concise(card.reason.split('\n')[0])}</p>
        {card.reason!==concise(card.reason.split('\n')[0])&&<details className="breakdown"><summary>Подробный разбор</summary><p>{card.reason}</p></details>}</div>}
    </div>
    {card.checked&&<div className="actions checking"><button className="primary check" onClick={next}>Далее</button></div>}
  </article>
}
