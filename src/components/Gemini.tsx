import {read} from '../engine/storage'
import {weeklyData} from '../engine/weekly'
import type {Attempt} from '../engine/model'
import {lazy,Suspense,createContext,useContext,useEffect,useRef,useState,type ReactNode} from 'react'
import {Send,Sparkles,X} from 'lucide-react'
import {GeminiSession,type Message} from '../engine/gemini'
import './gemini.css'

const Session=createContext<{session:GeminiSession;warning?:string}|null>(null)
export function GeminiProvider({children,scope}:{children:ReactNode;scope?:string}){
  const [session]=useState(()=>new GeminiSession(scope))
  const [warning,setWarning]=useState<string>()
  useEffect(()=>{
    let live=true
    session.restore().then(()=>{if(live)setWarning('')},()=>{if(live)setWarning('Не удалось прочитать ключ на устройстве.')})
    return ()=>{live=false;session.clear()}
  },[session])
  return <Session.Provider value={{session,warning}}>{children}</Session.Provider>
}
function useRequest(){
  const current=useRef<AbortController | undefined>(undefined)
  const [busy,setBusy]=useState(false)
  function cancel(){current.current?.abort();current.current=undefined}
  useEffect(()=>cancel,[])
  return {busy,cancel,run:async(job:(c:AbortController)=>Promise<()=>void>)=>{
    if(current.current)return
    const controller=new AbortController()
    current.current=controller
    setBusy(true)
    const finish=await job(controller)
    if(current.current!==controller)return
    current.current=undefined
    setBusy(false)
    finish()
  }}
}
export function GeminiSettings(){
  const {session,warning}=useContext(Session)!
  const input=useRef<HTMLInputElement>(null)
  const [status,setStatus]=useState('')
  const request=useRequest()
  return <section className="sheet block gemini">
    <h2>Gemini · {session.connected?'ключ подключён':'ИИ-помощник'}</h2>
    <p>Gemini 3.1 Flash-Lite разбирает ответы по запросу. В Google уходят текущее задание, ваш ответ, разбор и последние реплики. Для анализа недели по запросу отправляется сводная статистика. Расходуется квота вашего ключа.</p>
    <p>Ключ сохраняется на этом устройстве в зашифрованном виде до выхода из аккаунта или удаления. Проверка отправляет короткий запрос.</p>
    <form onSubmit={e=>{
      e.preventDefault()
      const field=input.current!
      if(!session.connected&&!field.value.trim()){setStatus('Введите API-ключ.');return}
      setStatus('')
      void request.run(async c=>{
        const error=await session.connect(field.value,c)
        return ()=>{
          field.value=''
          setStatus(error?error+(session.connected&&!error.startsWith('Подключено')?' Прежний ключ сохранён.':''):'Подключение проверено.')
        }
      })
    }}>
      <input type="password" autoComplete="new-password" ref={input} spellCheck={false} disabled={request.busy}
        maxLength={256} aria-label="API-ключ Gemini" placeholder={session.connected?'Новый API-ключ для замены':'API-ключ Gemini'}/>
      <div className="buttons"><button className="secondary" disabled={request.busy}>{request.busy?'Проверяем…':session.connected?'Проверить или заменить':'Проверить и подключить'}</button>
      {session.connected&&<button className="link" type="button" disabled={request.busy} onClick={()=>{
        input.current!.value=''
        void request.run(async()=>{
          try{await session.remove();return ()=>setStatus('Ключ удалён.')}
          catch{return ()=>setStatus('Не удалось удалить ключ с устройства. Очистите данные сайта.')}
        })
      }}>Удалить ключ</button>}</div>
    </form>
    <small role="status">{status||warning}</small>
  </section>
}
export function GeminiChat({context,settings,correct}:{context:()=>string;settings:()=>void;correct:boolean}){
  const prompt=correct?'Объясни простыми словами, почему мой ответ верный и как применить правило в похожем задании.':'Объясни мою ошибку простыми словами.'
  const {session}=useContext(Session)!
  const [open,setOpen]=useState(false)
  const [messages,setMessages]=useState<Message[]>([])
  const [error,setError]=useState('')
  const field=useRef<HTMLInputElement>(null)
  const root=useRef<HTMLDivElement>(null)
  const request=useRequest()
  useEffect(()=>{
    if(!open||!root.current)return
    const el=root.current,feed=el.closest('.exercise-feed')!
    const bottom=feed.getBoundingClientRect().bottom
    const diff=el.getBoundingClientRect().bottom-bottom+90
    if(diff>0)feed.scrollBy({top:Math.min(diff,el.closest('.feed-slide')!.getBoundingClientRect().bottom-bottom),behavior:'instant'})
  },[open,messages,error])
  function send(next:Message[]){
    if(request.busy||!session.connected)return
    setError('')
    setMessages(next)
    void request.run(async c=>{
      const result=await session.send(context(),next,c)
      return ()=>result.error?setError(result.error):setMessages([...next,{role:'model' as const,text:result.text!}].slice(-8))
    })
  }
  if(!open)return <button className="secondary ai-open" onClick={()=>{
    setOpen(true)
    if(!messages.length)send([{role:'user',text:prompt}])
  }}><Sparkles/>Объяснить иначе</button>
  return <div className="gemini chat" ref={root} onKeyDown={e=>e.stopPropagation()}>
    <header><b>Gemini</b><button className="icon" aria-label="Закрыть чат" onClick={()=>setOpen(false)}><X/></button></header>
    {!session.connected?<><p>Для объяснения нужен ваш ключ Gemini.</p><button className="link" onClick={settings}>Подключить в настройках</button></>:<>
      <div aria-live="polite">
        {messages.slice(messages[0]?.role==='user'&&messages[0]?.text===prompt?1:0).map((m,i)=>
          m.role==='model'?<Formatted key={i} text={m.text}/>:<p className="user" key={i}>{m.text}</p>)}
        {request.busy&&<p>Разбираю задание…</p>}
        {error&&<><p>{error}</p><div className="buttons"><button className="link" onClick={()=>send(messages)}>Повторить запрос</button>
          <button className="link" onClick={settings}>Настройки</button></div></>}
      </div>
      <form onSubmit={e=>{
        e.preventDefault()
        const text=field.current!.value.trim()
        if(!text||request.busy||error)return
        field.current!.value=''
        send([...messages,{role:'user',text}])
      }}>
        <input ref={field} maxLength={600} autoComplete="off" placeholder="Уточните правило…" aria-label="Вопрос Gemini"/>
        <button className="primary" disabled={request.busy||!!error} aria-label="Отправить вопрос"><Send/></button>
      </form>
    </>}
  </div>
}

const Markdown=lazy(()=>import('react-markdown'))
function Formatted({text}:{text:string}){
  return <div className="model"><Suspense fallback={<p>{text}</p>}>
    <Markdown skipHtml allowedElements={['p','strong','em','code','pre','ul','ol','li','br','blockquote','h1','h2','h3','h4','hr']}
      unwrapDisallowed>{text}</Markdown>
  </Suspense></div>
}

const reports=new WeakMap<GeminiSession,{data:string;answer:string}>()
export function WeeklyAnalysis({history,today,settings,storage}:{storage:string;history:Attempt[];today:number;settings:()=>void}){
  const {session}=useContext(Session)!
  const request=useRequest()
  const [error,setError]=useState('')
  const data=weeklyData(history,today,read(storage+'.week',{}))
  const report=reports.get(session)
  const cached=report?.data===data?report.answer:undefined
  return <details className="sheet block gemini weekly">
    <summary>Персональный анализ недели</summary>
    <p>Нужен ключ Gemini API. По кнопке отправим в Google итоги за 7 дней, сравнение с прошлой неделей, темы ошибок, уверенные ошибки, повторы без подсказок через 3 дня и более, прогноз и возможности роста. Мини-тренировки учитываются на этом устройстве с момента обновления. В сводку не входят тексты заданий, ответы или данные аккаунта.</p>
    {!session.connected?<button className="link" onClick={settings}>Подключить Gemini в настройках</button>:
      !data?<p>За неделю пока нет проверенных заданий.</p>:
      cached?<Formatted text={cached}/>:<button className="secondary" disabled={request.busy} onClick={()=>{
        setError('')
        void request.run(async c=>{
          const result=await session.analyze(data,c)
          return ()=>{
            if(result.text)reports.set(session,{data,answer:result.text})
            else setError(result.error??'Повторите запрос.')
          }
        })
      }}><Sparkles/>{request.busy?'Анализируем…':'Разобрать неделю'}</button>}
    {error&&<p role="alert">{error}</p>}
  </details>
}
