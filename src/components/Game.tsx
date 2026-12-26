import {concise} from '../engine/brief'
import {useLayoutEffect,useRef,useState} from 'react'
import {ArrowLeft,ArrowRight,Check,ChevronRight,Lock,X,Zap,Target,ClipboardCheck} from 'lucide-react'
import {blocks,report,target,type Journey} from '../engine/game'
import type {Micro} from '../engine/micro'
import type {Exercise,Attempt,Mode} from '../engine/model'
import {dayDate,dayNumber} from '../engine/activity'
import {recordQuick} from '../sync/drills'
import {topic} from '../rules'
import './game.css'

export type Tab='Сегодня'|'Проверка по темам'
type Games={open:(tab:Tab)=>void}

// A small ink drop. Its outline stays legible on both page backgrounds.
function Dot(){
  return <svg className="inkling" viewBox="0 0 80 78" aria-hidden="true">
    <ellipse cx="40" cy="71" rx="25" ry="4" fill="currentColor" opacity=".12"/>
    <g className="hop" strokeWidth="3" stroke="#292140" strokeLinecap="round" strokeLinejoin="round">
      <path d="M13 48Q14 31 32 21Q50 13 54 5Q59 12 56 23Q70 32 68 49C66 78 10 78 13 48Z" fill="#aa97ff"/>
      <path d="M22 34Q26 28 33 26" stroke="white" opacity=".78"/>
      <path d="M17 51Q37 43 63 51Q59 66 40 66T17 51" stroke="none" fill="#c8bfff"/>
      <path className="eyes" d="M31 40v5m20-5v5" strokeWidth="5"/>
      <path d="M37 47q4 6 8 0" fill="none"/>
      <path d="M21 48h4m32 0h4" stroke="#ff979d" strokeWidth="4"/>
      <path d="M18 56Q7 58 8 49M62 55Q74 55 74 43" fill="none"/>
    </g>
  </svg>
}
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
type HubProps={
  game:Journey;tab:Tab;close:()=>void;pool:Exercise[];history:Attempt[]
  start:(mode:Mode,tag?:string,ids?:Set<string>)=>void;resume:()=>void;trial:(block:number)=>void
}
type WeeklyProps=Pick<HubProps,'game'|'history'|'start'>
function Weekly({game,history,start}:WeeklyProps){
  const {scores,gain,focus}=report(history,game)
  const [now,prev]=game.weekly
  const date=(n:number)=>dayDate(game.today-n).toLocaleDateString('ru-RU',{month:'short',day:'numeric'})
  const first=(w:typeof now)=>w.newCards?w.newWins+' / '+w.newCards:'—'
  const pct=(w:typeof now)=>w.newCards?Math.round(w.newWins*100/w.newCards)+'%':'—'
  return <details className="game-week"><summary>Итоги за 7 дней
    <small>{now.days.size?now.days.size+' из 7 дней с практикой · '+(now.newCards?'с первого раза '+first(now):'повторение'):'Пока нет проверок ЕГЭ'}</small>
  </summary>
    <small>{date(13)} – {date(7)} и {date(6)} – {date(0)}</small>
    <div><span>За неделю</span><b>Было</b><b>Стало</b>
      <span>Дней с практикой</span><b>{prev.days.size}</b><b>{now.days.size}</b>
      <span>С первого раза</span><b>{first(prev)}</b><b>{first(now)}</b>
      <span>Точность на новых</span><b>{pct(prev)}</b><b>{pct(now)}</b>
      <span>Исправлено ошибок</span><b>{prev.fixes}</b><b>{now.fixes}</b>
      <span>Прогноз ЕГЭ</span><b>{scores[1]??'—'}</b><b>{scores[0]??'—'}</b>
    </div>
    {gain&&<p>Лучший рост с учётом повторений у №{gain.task} · +{gain.delta} п. п.</p>}
    {focus?<button className="link weekly-practice" onClick={()=>start('mistakes','',focus[1])}>
      №{focus[0]} · Исправить ошибки ({focus[1].size}) <ArrowRight/></button>:
      !!now.checks&&<p>Все ошибки этой недели исправлены.</p>}
    <small>Точность учитывает только первую попытку на новых заданиях ЕГЭ. Для сравнения роста берём первую проверку каждой карточки за день. Прогноз на конец периода.</small>
  </details>
}
export function GameSummary({game,open,history,start}:Games&WeeklyProps){
  const done=game.quests.filter(q=>q.count===q.goal).length
  return <section className="sheet block game-summary">
    <button onClick={()=>open('Сегодня')}><Dot/><span>Цели дня · {done} из {game.quests.length}
      <progress aria-label="Выполнено целей" max={game.quests.length} value={done}/></span><ChevronRight/></button>
    <Weekly game={game} history={history} start={start}/>
  </section>
}

export function GameHub(props:HubProps){
  const {game,close,pool,history,start,trial}=props
  const [tab,setTab]=useState(props.tab)
  const dialog=useRef<HTMLDialogElement>(null)
  const body=useRef<HTMLDivElement>(null)
  useLayoutEffect(()=>{
    const el=dialog.current!
    el.showModal()
    return ()=>el.close()
  },[])
  useLayoutEffect(()=>{body.current!.scrollTop=0},[tab])
  function openGoal(q:Journey['quests'][number]){
    if(!q.task)return q.errors?start('mistakes'):props.resume()
    if(!q.fresh)return start(q.task)
    const seen=new Set(history.map(a=>a.id))
    const fresh=pool.filter(item=>item.taskNumber===q.task&&!seen.has(item.id))
    if(!fresh.length)return start(q.task)
    start(q.task,'',new Set(fresh.slice(0,q.goal-q.count).map(item=>item.id)))
  }
  const completed=game.quests.filter(q=>q.count===q.goal).length
  return <dialog className="game-hub" ref={dialog} aria-label={tab==='Сегодня'?'Цели дня':tab} onCancel={close}
    onClick={e=>{if(e.target===dialog.current)close()}} onKeyDown={e=>e.stopPropagation()}>
    <div className="game-shell">
      <header>{tab==='Проверка по темам'?<button className="icon" onClick={()=>setTab('Сегодня')} aria-label="Назад"><ArrowLeft/></button>:<Dot/>}
        <div><b>{tab==='Сегодня'?(completed===3?'Все цели выполнены!':'Цели дня · '+completed+' из 3'):tab}</b></div>
        <button className="icon" onClick={close} aria-label="Закрыть"><X/></button></header>
      <div className="game-scroll" ref={body}>
        {tab==='Сегодня'&&<>
          {game.quests.map(q=><button key={q.text} className="quest" disabled={q.goal===q.count}
            onClick={()=>openGoal(q)}>
            <i>{q.goal===q.count?<Check/>:<Target/>}</i><span>{q.text}<progress max={q.goal} value={q.count}/></span>
            <b>{q.count}/{q.goal}</b>{q.count<q.goal&&<ChevronRight/>}
          </button>)}
          <div className="game-shortcuts">
            <button onClick={()=>start('mini')}><Zap/> Мини-тренировки</button>
            <button onClick={()=>setTab('Проверка по темам')}><ClipboardCheck/> Проверка по темам</button>
          </div>
        </>}
        {tab==='Проверка по темам'&&<><p>Чтобы открыть испытание, решите верно хотя бы одно задание каждого номера в блоке. В испытании нет подсказок и пропуска заданий. Ответы входят в статистику ЕГЭ.</p>
          {blocks.map((b,i)=>{
            const missing=b.tasks.filter(n=>!game.solvedTasks.has(n))
            return <button className="boss-pick" key={b.name} onClick={()=>missing.length?start(missing[0]):trial(i)}>
              {missing.length?<Lock/>:game.passed.has(i)?<Check/>:<ClipboardCheck/>}
              <span>{b.name}<small>{missing.length?'Осталось номеров — '+missing.length+' · Попробовать №'+missing[0]:'Для зачёта — '+target(i)+' из '+b.tasks.length*(i===4?1:2)}</small></span><ChevronRight/></button>
          })}</>}
      </div>
      <button className="game-back" onClick={close}>{location.hash==='#stats'?'Вернуться в профиль':'Вернуться к тренировке'}</button>
    </div>
  </dialog>
}

export function TrialEnd({session:s,exit,retry}:{session:import('./Trainer').Session;exit:()=>void;retry:(failed:Exercise[])=>void}){
  const block=s.trial!.block
  const failed=s.deck.filter(q=>!s.frames[q.id]?.result?.correct)
  const score=s.deck.length-failed.length
  const won=score>=target(block)
  return <section className="sheet empty trial-end">
    <h2>{won?'Проверка пройдена':'Проверка завершена'}</h2>
    <p>{score} из {s.deck.length} верно · для зачёта нужно {target(block)}</p>
    <div className="buttons">
      {!!failed.length&&<button className="secondary" onClick={()=>retry(failed)}>Исправить ошибки · {failed.length}</button>}
      <button className="primary" onClick={exit}>Вернуться в ленту</button>
    </div>
    {[...new Set(failed.map(q=>s.frames[q.id].result?.mistakes[0]?.tag??q.ruleTags[0]))].map(t=>
      <p key={t}>{t==='outside'?'Лишние запятые':topic(t)}</p>)}
  </section>
}
