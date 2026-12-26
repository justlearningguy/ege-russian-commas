import {createContext,useContext,useLayoutEffect,useRef,useState} from 'react'
import {ArrowLeft,ArrowRight,Check,ChevronRight,Flame,Lock,Star,Swords,Trophy,X,Zap,Target,Brain,BookOpen,ShieldCheck,Crown,Medal} from 'lucide-react'
import {blocks,ranks,rating,report,target,type Journey} from '../engine/game'
import {microSuffix,microTasks,quickPick,type Micro} from '../engine/micro'
import {ALL_TASKS,titles,type Exercise,type Attempt,type Task,type Mode} from '../engine/model'
import {read} from '../engine/storage'
import {dayNumber} from '../engine/activity'
import {adverbLabel,bankFor,pronounLabel,suffixFor} from '../engine/mini'
import type {Memory} from '../engine/pronouns'
import {recordQuick} from '../sync/drills'
import {Confetti} from './Confetti'
import {topic} from '../rules'
import './game.css'

export type Tab='Сегодня'|'Знания'|'Награды'|'Боссы'|'Блиц'
type Games={paused?:boolean;game:Journey;open:(tab:Tab)=>void}
export const GameContext=createContext<Games|null>(null)

// A small ink drop. Its outline stays legible on both page backgrounds.
function Dot({crown=false}:{crown?:boolean}){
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
      {crown&&<path d="M27 24L17 11L30 15L34 3L43 12L53 5L50 20Z" fill="#ffd16e"/>}
    </g>
  </svg>
}
export function GameButton(){
  const ctx=useContext(GameContext)
  if(!ctx)return null
  const {game,open}=ctx
  return <button className="game-button" onClick={()=>open('Сегодня')} aria-label={'Цели дня и достижения. Уровень '+game.level}>
    <Dot crown={game.quests.every(q=>q.count===q.goal)}/><b>{game.level}</b>
  </button>
}
export function Reward({attempt}:{attempt:Attempt}){
  const game=useContext(GameContext)?.game
  if(!game||game.reward.uid!==attempt.uid)return null
  const {amount,quests,rank}=game.reward
  const combo=game.combo
  const levelUp=game.xp%250<amount
  return <span role="status" className={'earned'+(levelUp||combo===3||combo&&combo%5===0?' milestone':'')}>
    {!!amount&&<b>+{amount} XP</b>}
    {attempt.correct&&combo>=2&&<span><Flame/>{combo} подряд</span>}
    {levelUp?<span><Crown/>Уровень {game.level}</span>:quests>0?<span>Цель дня ✓</span>:rank>=2?<span>{ranks[rank]}</span>:null}
  </span>
}
export function QuickCard({card,storage,change,next}:{card:Micro;storage:string;change:(c:Micro)=>void;next:()=>void}){
  const correct=card.pick===card.answer
  return <article className="sheet exercise quick">
    <div className="question"><div className="section-id"><Zap/> Блиц · №{card.task} · вне статистики ЕГЭ</div>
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
      {card.checked&&<div role="status"><b>{correct?'Верно!':'Ответ — '+card.answer}</b><p>{card.reason}</p></div>}
    </div>
    {card.checked&&<div className="actions checking"><button className="primary check" onClick={next}>Далее</button></div>}
  </article>
}
type HubProps={
  game:Journey;tab:Tab;close:()=>void;pool:Exercise[];storage:string;history:Attempt[];days:number
  start:(mode:Mode,tag?:string)=>void;resume:()=>void;trial:(block:number)=>void
}
function Weekly({game,history}:Pick<HubProps,'game'|'history'>){
  const {scores,gain}=report(history,game)
  const pct=(x:Journey['weekly'][number])=>x.checks?Math.round(100*x.wins/x.checks)+'%':'—'
  const [now,prev]=game.weekly
  return <details className="game-week"><summary>Итоги за 7 дней</summary>
    <div><span>За 7 дней</span><b>Было</b><b>Стало</b>
      <span>Прогноз ЕГЭ</span><b>{scores[1]??'—'}</b><b>{scores[0]??'—'}</b>
      <span>Точность</span><b>{pct(prev)}</b><b>{pct(now)}</b>
      <span>Освоено правил</span><b>{prev.mastered}</b><b>{now.mastered}</b>
      <span>Исправлено ошибок</span><b>{prev.fixes}</b><b>{now.fixes}</b>
    </div>
    {gain&&<p>Лучший рост у №{gain.task} · +{gain.delta} п. п.</p>}
    <small>Два периода по 7 дней. Точность по первой проверке каждой карточки за день. Прогноз на конец периода.</small>
  </details>
}
export function GameSummary({game,open,history}:Games&{history:Attempt[]}){
  return <section className="sheet block game-summary">
    <button onClick={()=>open('Сегодня')}><Dot/><span>Уровень {game.level} · {game.xp} XP
      <progress max="250" value={game.xp%250}/><small>До следующего уровня ещё {250-game.xp%250} XP</small></span><ChevronRight/></button>
    <div className="game-shortcuts">{(['Знания','Боссы','Награды'] as const).map(t=><button key={t} onClick={()=>open(t)}>{t}</button>)}</div>
    <Weekly game={game} history={history}/>
  </section>
}
const riskLabels=['Не изучено','В памяти','Пора повторить','Риск забыть']
function MapView({game,pool,start}:Pick<HubProps,'game'|'pool'|'start'>){
  const [risk,setRisk]=useState<number>()
  const tags=new Map<Task,Set<string>>(ALL_TASKS.map(t=>[t,new Set()]))
  for(const q of pool)for(const tag of q.ruleTags)tags.get(q.taskNumber)!.add(tag)
  const count=[0,0,0,0]
  const rows=ALL_TASKS.map(n=>{
    const rules=[...tags.get(n)!].map(tag=>({tag,...rating(game.rules.get(tag),game.today)}))
    for(const row of rules)count[row.risk]++
    return {...rating(game.tasks.get(n),game.today),n,rules:rules.filter(r=>risk===undefined||risk===r.risk)}
  })
  return <div className="game-map">
    <div className="risk">{[3,2,1,0].map(i=><button key={i} data-risk={i} aria-pressed={risk===i}
      onClick={()=>setRisk(i===risk?undefined:i)}>{riskLabels[i]} <b>{count[i]}</b></button>)}</div>
    <details className="game-info"><summary>Как растёт мастерство</summary>
      <p>Учитываем до 10 разных карточек. Понимание — от 3 карточек и 60%, владение — от 5 и 80%, мастерство — 10 и 90%. Для закрепления нужны также два успешных интервальных повторения без подсказки. Когда примеров меньше десяти и все уже пройдены, недостающие ступени открываются за повторения в разные дни.</p>
      <p>Ошибки сокращают интервал. Подсказки, сомнения и необычно долгие ответы замедляют его рост. При высоком риске забыть уровень временно снижается на одну ступень.</p>
    </details>
    {!rows.some(r=>r.rules.length)&&<p>Здесь пока нет правил. Нажмите на фильтр ещё раз, чтобы увидеть все темы.</p>}
    {rows.filter(r=>r.rules.length).map(r=><details key={r.n} className="skill">
      <summary><b>№{r.n}</b><span>{titles[r.n]}<small>{ranks[r.rank]}{r.rank?' · '+Math.round(r.rate*100)+'%':''}</small></span><ChevronRight/></summary>
      {r.rules.map(row=><button key={row.tag} onClick={()=>start(r.n,row.tag)}><span>{topic(row.tag)}
        <small data-risk={row.risk}>{ranks[row.rank]}{row.rank?' · '+Math.round(100*row.rate)+'% · '+(row.risk===1?'через '+(row.due-game.today)+' дн.':riskLabels[row.risk]):''}</small>
        <progress value={row.rank} max="5"/></span><ArrowRight/></button>)}
    </details>)}
  </div>
}
function Awards({game,days,storage,pool}:Pick<HubProps,'game'|'days'|'storage'|'pool'>){
  const mastered=(label:string)=>{
    const m=read<Memory>(storage+suffixFor(label),{schedule:{}})
    return bankFor(label).every(x=>(m.schedule[x.id]?.level??-1)>=1)
  }
  const grammar=pool.filter(q=>q.taskNumber>=16&&q.taskNumber<=21)
  const awards:[typeof Star,string,string,boolean][]=[
    [Star,'Начало','Получить первые 10 XP',game.xp>=10],
    [Target,'Снайпер','20 верных ответов подряд',game.best>=20],
    [Brain,'Долгая память','Вспомнить ударение спустя 30 дней',game.longRecall],
    [Flame,'Дисциплина','30 дней практики подряд',days>=30],
    [ShieldCheck,'Работа над собой','Исправить 100 разных ошибок',game.fixes>=100],
    [Crown,'Повелитель запятых','Освоить все правила №16–21',grammar.length>0&&grammar.every(q=>q.ruleTags.every(t=>(game.rules.get(t)?.high??0)>=3))],
    [BookOpen,'Эрудит','Дважды закрепить все местоимения и наречия',mastered(pronounLabel)&&mastered(adverbLabel)],
    ...blocks.map((block,i):[typeof Star,string,string,boolean]=>[Medal,i===4?'Безупречно':block.name,i===4?'Пройти все 26 номеров без ошибок':'Победить босса блока',game.passed.has(i)])
  ]
  return <div className="award-grid">{awards.map(([Icon,title,text,ok])=><div key={title} data-earned={ok}>
    <Icon/><span><b>{title}</b><small>{text}</small></span>{ok?<Check aria-label="Получено"/>:<Lock aria-label="Пока закрыто"/>}</div>)}</div>
}
export function GameHub(props:HubProps){
  const {game,close,pool,history,storage,start,trial}=props
  const [tab,setTab]=useState(props.tab)
  const [task,setTask]=useState<Task>()
  const dialog=useRef<HTMLDialogElement>(null)
  const body=useRef<HTMLDivElement>(null)
  const [quick,setQuick]=useState<Micro>()
  const pick=(n?:Task)=>setQuick(quickPick(read(storage+microSuffix,{schedule:{}}),game.today,pool.filter(q=>!n||q.taskNumber===n),history,true))
  useLayoutEffect(()=>{
    const el=dialog.current!
    el.showModal()
    return ()=>el.close()
  },[])
  useLayoutEffect(()=>{body.current!.scrollTop=0},[tab,quick?.id])
  const completed=game.quests.filter(q=>q.count===q.goal).length
  return <dialog className="game-hub" ref={dialog} aria-label="Мой прогресс" onCancel={close}
    onClick={e=>{if(e.target===dialog.current)close()}} onKeyDown={e=>e.stopPropagation()}>
    <div className="game-shell">
      <header>{tab==='Блиц'||tab==='Боссы'?<button className="icon" onClick={()=>setTab('Сегодня')} aria-label="Назад"><ArrowLeft/></button>:<Dot crown={completed===3}/>}
        <div><b>{tab==='Блиц'||tab==='Боссы'?tab:'Уровень '+game.level+' · '+game.xp+' XP'}</b>
          <progress value={game.xp%250} max="250" aria-label="Опыт до следующего уровня"/></div>
        <button className="icon" onClick={close} aria-label="Закрыть"><X/></button></header>
      {tab!=='Блиц'&&tab!=='Боссы'&&<nav>{(['Сегодня','Знания','Награды'] as const).map(t=>
        <button key={t} aria-pressed={tab===t} onClick={()=>setTab(t)}>{t}</button>)}</nav>}
      <div className="game-scroll" ref={body}>
        {tab==='Сегодня'&&<>
          <h2>{completed===3?'Все цели выполнены!':'Цели дня'}<small>{completed}/3</small></h2>
          {game.quests.map(q=><button key={q.text} className="quest" disabled={q.goal===q.count}
            onClick={()=>q.task?start(q.task):q.errors?start('mistakes'):props.resume()}>
            <i>{q.goal===q.count?<Check/>:<Star/>}</i><span>{q.text}<progress max={q.goal} value={q.count}/></span>
            <b>{q.count}/{q.goal}</b>{q.count<q.goal&&<ChevronRight/>}
          </button>)}
          <div className="game-shortcuts">
            <button onClick={()=>{pick(task);setTab('Блиц')}}><Zap/> Блиц</button>
            <button onClick={()=>setTab('Боссы')}><Swords/> Боссы</button>
          </div>
          <Weekly game={game} history={history}/>
          <details className="game-info"><summary>Как получить XP</summary>
            <p>Первая победа на новой карточке даёт 10 XP, повтор в другой день — 12, исправление ошибки прошлого дня — 15. С подсказкой — 5. Исправление в тот же день — 1 XP. Повторная победа за день не добавляет опыта.</p>
            <p>Каждые 5 верных ответов подряд дают 5 XP. За цель дня — 30 XP, за первое владение правилом — 25, за закрепление — 50. Уровень растёт каждые 250 XP. Блиц и мини-тренировки идут отдельно.</p>
          </details>
        </>}
        {tab==='Знания'&&<MapView {...props}/>}
        {tab==='Награды'&&<Awards {...props}/>}
        {tab==='Боссы'&&<><p>Чтобы открыть испытание, решите верно хотя бы одно задание каждого номера в блоке. В испытании нет подсказок и пропуска заданий. Ответы входят в статистику ЕГЭ.</p>
          {blocks.map((b,i)=>{
            const missing=b.tasks.filter(n=>!game.solvedTasks.has(n))
            return <button className="boss-pick" key={b.name} onClick={()=>missing.length?start(missing[0]):trial(i)}>
              {missing.length?<Lock/>:game.passed.has(i)?<Trophy/>:<Swords/>}
              <span>{b.name}<small>{missing.length?'Осталось номеров — '+missing.length+' · Попробовать №'+missing[0]:'Для победы — '+target(i)+' из '+b.tasks.length*(i===4?1:2)}</small></span><ChevronRight/></button>
          })}</>}
        {tab==='Блиц'&&<><div className="quick-filter">{[undefined,...microTasks].map(n=>
          <button key={n??0} aria-pressed={task===n} onClick={()=>{setTask(n);pick(n)}}>{n?'№'+n:'Все'}</button>)}</div>
          {quick&&<QuickCard storage={storage} card={quick} change={setQuick} next={()=>pick(task)}/>}</>}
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
    {won&&<Confetti/>}
    <Dot crown={won}/><h2>{won?'Босс побеждён!':'Попробуйте ещё раз после тренировки'}</h2>
    <p>{score} из {s.deck.length} верно · для победы нужно {target(block)}</p>
    <div className="buttons">
      {!!failed.length&&<button className="secondary" onClick={()=>retry(failed)}>Исправить ошибки · {failed.length}</button>}
      <button className="primary" onClick={exit}>Вернуться в ленту</button>
    </div>
    {[...new Set(failed.map(q=>s.frames[q.id].result?.mistakes[0]?.tag??q.ruleTags[0]))].map(t=>
      <p key={t}>{t==='outside'?'Лишние запятые':topic(t)}</p>)}
  </section>
}
