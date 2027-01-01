import {useExposure} from '../sync/exposure'
import {recordCheck,useCheckSeconds} from '../sync/checks'
import {contextFor} from '../engine/gemini'
import type {Attachment} from '../engine/chat'
import {ChatLink} from './Gemini'
import {SentenceEditor} from './SentenceEditor'
import {solution,compare} from '../engine/training'
import {type Proof} from '../engine/practice'
import {builtIn} from '../engine/storage'
import {dayNumber} from '../engine/activity'
import {correctPulse} from '../engine/haptics'
import {countDrill} from '../sync/drills'
import {feedbackNotes} from '../engine/feedback'

export function ProofCard({openChat,card,active,change,next,storage}:{openChat?:(task:Attachment)=>void;card:Proof;active:boolean;change:(c:Proof)=>void;next:()=>void;storage:string}){
  useExposure(storage,card.id,active&&!card.checked,"proof")
  const seconds=useCheckSeconds(active&&!card.checked)
  const item=builtIn.find(q=>q.id===card.id)!
  const prompt='Добавьте одну пропущенную запятую или уберите одну лишнюю.'
  const {correct}=compare(item,card.selected)
  const note=card.checked?feedbackNotes(item,card.initial)[0]:undefined
  const changed=card.initial.filter(x=>!card.selected.includes(x)).length+card.selected.filter(x=>!card.initial.includes(x)).length
  function check(){
    if(!active)return
    if(card.checked)return next()
    if(changed!==1)return
    recordCheck(storage,{kind:'proof',card,correct,seconds:seconds()})
    correctPulse(correct)
    countDrill(storage,dayNumber(new Date()),card.topic,correct)
    change({...card,checked:true})
  }
  return <article className="sheet exercise">
    <div className="question">
      <div className="section-id">Мини · №{item.taskNumber} · вне ЕГЭ</div>
      <h2>Найди ошибку</h2>
      <p className="instruction">{prompt}</p>
      <SentenceEditor key={item.id} item={item} checked={card.checked} enabled={active}
        selected={card.selected} change={selected=>change({...card,selected})} submit={check}/>
      {!card.checked&&changed>1&&<button className="link" onClick={()=>change({...card,selected:card.initial})}>Измените только один знак · Сбросить</button>}
    </div>
    {card.checked&&<div className={correct?'feedback yes':'feedback no'} role="status"><b>{correct?'Верно!':'Проверьте запятые'}</b>
      {note&&<p>{note.places[0].replace(/ · позиция [0-9]+/,'')}</p>}
      <p>{note?.rule??item.explanation}</p>
      <details className="breakdown"><summary>Всё предложение</summary><p>{solution(item)}</p></details></div>}
    {card.checked&&openChat&&<ChatLink openChat={openChat} label={'Мини · №'+item.taskNumber} context={()=>{
      const original=item.sentence!.split(' ').map((w,i)=>w+(card.initial.includes(i+1)?',':'')).join(' ')
      return contextFor(item,prompt+' '+original,'',card.selected,note?.rule??item.explanation,correct)
    }}/>}
    <div className="actions checking"><button className="primary check" disabled={!card.checked&&changed!==1} onClick={check}>{card.checked?'Далее':'Проверить'}</button></div>
  </article>
}
