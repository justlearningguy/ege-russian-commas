import {QrCode} from 'lucide-react'
import {GeminiTransfer,type TransferDialog} from './GeminiTransfer'
import {keyCode} from '../auth/transferLink'
import {read} from '../engine/storage'
import {weeklyData} from '../engine/weekly'
import type {Attempt} from '../engine/model'
import {Component,memo,lazy,Suspense,createContext,useContext,useEffect,useLayoutEffect,useRef,useState,type ReactNode,type Dispatch,type SetStateAction} from 'react'
import {ArrowUp,ArrowUpRight,KeyRound,Paperclip,Sparkles,X} from 'lucide-react'
import {GeminiSession} from '../engine/gemini'
import {answer,chatRequest,question,type Attachment,type ChatState} from '../engine/chat'
import './gemini.css'

const Session=createContext<{session:GeminiSession;warning?:string;open:(dialog:TransferDialog)=>void}|null>(null)
export function GeminiProvider({children,scope}:{children:ReactNode;scope?:string}){
  const [session]=useState(()=>new GeminiSession(scope))
  const [warning,setWarning]=useState<string>()
  const [dialog,open]=useState<TransferDialog>()
  const [,refresh]=useState(0)
  useEffect(()=>{
    function scan(){
      const code=keyCode(location.hash)
      if(!code)return
      history.replaceState(null,'',location.pathname+location.search+'#settings')
      open({mode:'send',initial:code})
    }
    scan()
    window.addEventListener('hashchange',scan)
    return ()=>window.removeEventListener('hashchange',scan)
  },[])
  useEffect(()=>{
    let live=true
    session.restore().then(()=>{if(live)setWarning('')},()=>{if(live)setWarning('Не удалось прочитать ключ на устройстве.')})
    return ()=>{live=false;session.clear()}
  },[session])
  return <Session.Provider value={{session,warning,open}}>
    {children}
    {dialog&&warning!==undefined&&<GeminiTransfer key={dialog.initial??dialog.mode} session={session} dialog={dialog}
      close={()=>open(undefined)} refresh={()=>{setWarning('');refresh(n=>n+1)}}/>}
  </Session.Provider>
}
function useRequest(){
  const current=useRef<AbortController | undefined>(undefined)
  const [busy,setBusy]=useState(false)
  function cancel(){current.current?.abort();current.current=undefined}
  useEffect(()=>{
    // React Activity can resume this component after cancelling its previous request.
    setBusy(false)
    return cancel
  },[])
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
  const {session,warning,open}=useContext(Session)!
  const input=useRef<HTMLInputElement>(null)
  const [status,setStatus]=useState('')
  const request=useRequest()
  return <section id="gemini-settings" className="sheet block gemini">
    <h2>Gemini · {session.connected?'ключ подключён':'ИИ-помощник'}</h2>
    <p>Gemini 3.1 Flash-Lite отвечает на вопросы по русскому языку. На устройстве хранятся последние 100 сообщений. При отправке вопроса Google получает до пяти последних реплик по текущей теме и, если есть, последнее задание с вашим ответом и разбором. При разборе хода решения также передаются заполненные слова и выбранная метка ошибки. Для анализа недели по запросу отправляется сводная статистика. Расходуется квота вашего ключа.</p>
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
    {session.canTransfer&&<div className="buttons gemini-pair">
      <button type="button" className="secondary" disabled={request.busy||warning===undefined}
        onClick={()=>{setStatus('');open({mode:'receive'})}}><QrCode/>Получить ключ по QR</button>
      {session.connected&&<button type="button" className="secondary" disabled={request.busy}
        onClick={()=>{setStatus('');open({mode:'send'})}}>Передать ключ</button>}
    </div>}
  </section>
}
export function ChatLink({openChat,label,context}:{
  openChat:(task:Attachment)=>void;label:string;context:()=>string
}){
  return <button type="button" className="ai-open" onClick={()=>openChat({label,context:context()})}>
    <Sparkles aria-hidden/>Перейти в ИИ-чат<ArrowUpRight aria-hidden/>
  </button>
}

export function GeminiChat({chat,setChat,visible,settings,unsaved}:{
  chat:ChatState;setChat:Dispatch<SetStateAction<ChatState>>
  visible:boolean;settings:()=>void;unsaved:boolean
}){
  const {session}=useContext(Session)!
  const [draft,setDraft]=useState('')
  const [error,setError]=useState('')
  const field=useRef<HTMLTextAreaElement>(null)
  const feed=useRef<HTMLDivElement>(null)
  const request=useRequest()
  const {messages,pending}=chat
  const retry=!request.busy&&messages.at(-1)?.role==='user'&&!pending
  useLayoutEffect(()=>{
    const el=feed.current
    if(!el)return
    const bottom=()=>{el.scrollTop=el.scrollHeight}
    bottom()
    const resize=new ResizeObserver(bottom)
    resize.observe(el)
    return ()=>resize.disconnect()
  },[visible,messages,pending,request.busy])
  useLayoutEffect(()=>{
    const el=field.current
    if(!el)return
    el.style.height='auto'
    el.style.height=el.scrollHeight+'px'
  },[visible,draft])
  if(!visible)return null

  function send(repeat=false){
    if(request.busy||!session.connected||(!repeat&&!draft.trim()))return
    const next=repeat?chat:question(chat,draft.trim())
    const data=chatRequest(next)
    setError('')
    if(!repeat){
      setChat(next)
      setDraft('')
    }
    void request.run(async c=>{
      const result=await session.send(data.context,data.messages,c)
      return ()=>{
        const text=result.text
        if(text)setChat(current=>answer(current,text,next.requestId))
        else setError(result.error??'Ответ не получен.')
      }
    })
  }

  return <section className="gemini chat" aria-label="Переписка с Gemini">
    <div className="chat-feed" ref={feed} role="log" aria-label="Сообщения">
      {!messages.length&&<div className="chat-welcome">
        <Sparkles aria-hidden/>
        <h2>{pending?.diagnostic?'Как вы рассуждали?':pending?'Что осталось непонятным?':'Что разберём?'}</h2>
        <p>{pending?.diagnostic?'Опишите первый шаг и выбор ответа. С сообщением уйдут первая попытка, заполненные слова и ваша метка, если она есть.':pending?'Ваш ответ и разбор отправятся вместе с первым вопросом.':
          'Спросите о правиле или прикрепите задание из разбора в тренажёре.'}</p>
        <div>{(pending?.diagnostic?['Помоги найти ошибку. Задай мне вопрос.']:pending?['Объясни решение по шагам','Приведи похожий пример']:
          ['Когда перед «и» нужна запятая?','Как различать «не» и «ни»?']).map(text=>
          <button className="secondary" key={text} onClick={()=>{setDraft(text);field.current?.focus()}}>{text}</button>)}</div>
      </div>}
      {messages.map((m,i)=>m.role==='model'?<Formatted key={i} text={m.text}/>:
        <div key={i} className="user">
          {m.label&&<strong><Paperclip aria-hidden/>{m.label}</strong>}
          <p>{m.text}</p>
        </div>)}
      {request.busy&&<p role="status">Gemini пишет…</p>}
      {retry&&<div className="chat-retry">
        <p>{error||'Ответ не получен.'}</p>
        {session.connected&&<button className="link" onClick={()=>send(true)}>Повторить запрос</button>}
      </div>}
    </div>
    {unsaved&&<small role="alert">Не удалось сохранить переписку на устройстве.</small>}
    {(!session.connected||retry)&&<button className="link chat-key" onClick={settings}>
      <KeyRound aria-hidden/>{session.connected?'Настройки Gemini':'Подключить Gemini в настройках'}
    </button>}
    <form className="chat-compose" onSubmit={e=>{e.preventDefault();send()}}>
      {pending?.diagnostic&&messages.length>0&&<small>С вопросом отправятся первая попытка, заполненные слова и метка ошибки, если она есть.</small>}
      {pending&&<div className="chat-attachment">
        <Paperclip aria-hidden/><span>{pending.label}</span>
        <button type="button" aria-label="Открепить задание" onClick={()=>setChat({...chat,pending:undefined})}><X/></button>
      </div>}
      <div>
        <textarea aria-label="Вопрос Gemini" ref={field} rows={1} maxLength={600}
          placeholder={pending?.diagnostic?"Я рассуждал так…":"Напишите сообщение…"} value={draft} onChange={e=>setDraft(e.target.value)}
          onKeyDown={e=>{
            if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){
              e.preventDefault()
              send()
            }
          }}/>
        <button className="primary" disabled={!session.connected||request.busy||!draft.trim()} aria-label="Отправить вопрос">
          <ArrowUp aria-hidden/>
        </button>
      </div>
    </form>
  </section>
}
function PlainAnswer({children}:{children?:string|null}){
  return <p className="plain-answer" style={{whiteSpace:'pre-wrap'}}>{children}</p>
}

// A cached page may reference a chunk removed by a newer deployment.
const Markdown=lazy(()=>import('react-markdown').catch(()=>({default:PlainAnswer})))

class AnswerBoundary extends Component<{text:string;children:ReactNode}>{
  state={failed:false}
  static getDerivedStateFromError(){return {failed:true}}
  render(){
    return this.state.failed?<PlainAnswer>{this.props.text}</PlainAnswer>:this.props.children
  }
}

const Formatted=memo(function Formatted({text}:{text:string}){
  return <div className="model">
    <AnswerBoundary key={text} text={text}>
      <Suspense fallback={<p>{text}</p>}>
        <Markdown skipHtml allowedElements={['p','strong','em','code','pre','ul','ol','li','br','blockquote','h1','h2','h3','h4','hr']}
          unwrapDisallowed>{text}</Markdown>
      </Suspense>
    </AnswerBoundary>
  </div>
})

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
