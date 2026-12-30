import {useEffect,useRef,useState} from 'react'
import {QrCode} from 'lucide-react'
import {QRCodeSVG} from 'qrcode.react'
import {keyLink} from '../auth/transferLink'
import {displayCode,validCode} from '../auth/qrLogin'
import type {GeminiSession} from '../engine/gemini'

export type TransferDialog={mode:'send'|'receive';initial?:string}
function Remaining({until}:{until:number}){
  const [now,setNow]=useState(Date.now)
  useEffect(()=>{
    const id=setInterval(()=>setNow(Date.now()),1000)
    return ()=>clearInterval(id)
  },[])
  const left=Math.max(0,Math.ceil((until-now)/1000))
  return <small>Осталось {Math.floor(left/60)}:{String(left%60).padStart(2,'0')}</small>
}
export function GeminiTransfer({session,dialog,close,refresh}:{
  session:GeminiSession;dialog:TransferDialog;close:()=>void;refresh:()=>void
}){
  const ref=useRef<HTMLDialogElement>(null)
  const request=useRef<AbortController|null>(null)
  const [code,setCode]=useState(dialog.initial??'')
  const [until,setUntil]=useState(0)
  const [step,setStep]=useState<'ready'|'working'|'done'|'failed'>('ready')
  const [error,setError]=useState('')
  const receive=dialog.mode==='receive'
  function cancel(){
    request.current?.abort()
    close()
  }
  useEffect(()=>{
    const el=ref.current!
    el.showModal()
    el.querySelector('h2')?.focus()
    window.addEventListener('pagehide',cancel)
    return ()=>{
      request.current?.abort()
      el.close()
      window.removeEventListener('pagehide',cancel)
    }
  },[])
  async function run(){
    if(request.current||!receive&&!validCode(code))return
    const controller=new AbortController()
    request.current=controller
    setStep('working')
    setUntil(0)
    try{
      if(receive)await session.requestTransfer(controller.signal,(value,deadline)=>{
        if(!controller.signal.aborted){setCode(value);setUntil(deadline)}
      })
      else await session.sendTransfer(code,controller.signal)
      if(!controller.signal.aborted){setStep('done');refresh()}
    }catch(e){
      if(controller.signal.aborted)return
      setError(e instanceof Error&&/^[А-ЯЁа-яё0-9 .,–-]+$/.test(e.message)?e.message:'Перенос не удался. Проверьте связь и запросите новый код.')
      setStep('failed')
    }finally{request.current=null}
  }
  return <dialog ref={ref} className="sheet login pair-dialog gemini-transfer" aria-labelledby="key-transfer-title"
    onCancel={e=>{e.preventDefault();cancel()}}>
    <QrCode aria-hidden/>
    <h2 tabIndex={-1} id="key-transfer-title">{receive?'Получить ключ Gemini':'Передать ключ Gemini'}</h2>
    {step==='done'?<p role="status">{receive?'Ключ подключён на этом устройстве.':'Ключ отправлен. Проверьте подключение на втором устройстве.'}</p>:
      !session.canTransfer?<p>Для переноса нужен вход в один и тот же аккаунт на обоих устройствах.</p>:
      step==='working'?receive&&until>0?<><p>Отсканируйте QR камерой устройства, где уже подключён Gemini, и подтвердите передачу.</p>
        <div className="pair-image"><QRCodeSVG value={keyLink(location.href,code)} level="M" size={208} marginSize={4} title="Запрос ключа Gemini"/></div>
        <strong className="pair-code">{displayCode(code)}</strong>
        <Remaining until={until}/>
        <small>Или введите этот код на другом устройстве в настройках Gemini → «Передать ключ».</small>
      </>:<p role="status">{receive?'Готовим QR-код…':'Передаём ключ…'}</p>:<>
        {receive?<p>Войдите в тот же аккаунт на обоих устройствах. QR действует две минуты. {session.connected&&<strong>После переноса текущий ключ на этом устройстве будет заменён.</strong>}</p>:<>
          {dialog.initial?<strong className="pair-code">{displayCode(code)}</strong>:
            <label>Код под QR на новом устройстве<input aria-label="Код переноса Gemini" autoComplete="off" spellCheck={false}
              placeholder="16 символов" value={code} onChange={e=>setCode(e.target.value.toUpperCase().replace(/[\s-]/g,'').slice(0,16))}/></label>}
          {session.connected?<p>Сверьте код с экраном своего второго устройства. Оно получит копию вашего ключа и сможет использовать вашу квоту Gemini. Не подтверждайте коды из сообщений.</p>:
            <p>В этом браузере ключ не подключён. Введите код там, где Gemini уже работает, через «Настройки» → «Передать ключ».</p>}
        </>}
        {step==='failed'&&<p role="alert">{error}</p>}
        {(receive||session.connected)&&<button className="primary" disabled={!receive&&!validCode(code)} onClick={()=>void run()}>
          {receive?session.connected?'Создать QR для замены':'Показать QR-код':'Подтвердить передачу'}</button>}
      </>}
    <button className="secondary" onClick={cancel}>{step==='done'?'Закрыть':'Отмена'}</button>
  </dialog>
}
