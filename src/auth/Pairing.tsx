import { useEffect, useMemo, useRef, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { QrCode } from 'lucide-react'
import { displayCode, pairLink, qrLogin, validCode, type PairPhase } from './qrLogin'
import { pairRequest } from './telegramAuth'

function Countdown({until}:{until:number}) {
  const [now,setNow] = useState(Date.now)
  useEffect(()=>{
    const timer = setInterval(()=>setNow(Date.now()),1000)
    return ()=>clearInterval(timer)
  },[])
  const left = Math.max(0,Math.ceil((until-now)/1000))
  return <small>Код действует ещё {Math.floor(left/60)}:{String(left%60).padStart(2,'0')}</small>
}

export function ShowQr({close}:{close:()=>void}) {
  const [phase,setPhase] = useState<PairPhase>({step:'starting'})
  const flow = useMemo(()=>qrLogin(setPhase),[])
  useEffect(()=>{
    void flow.start()
    const hide = () => { flow.stop(); close() }
    window.addEventListener('pagehide',hide)
    return ()=> { window.removeEventListener('pagehide',hide); flow.stop() }
  },[flow])
  if(phase.step==='confirming') return <p role="status">Завершаем вход…</p>
  return <>
    {phase.step==='waiting' ? <>
      <p>Отсканируйте QR-код камерой устройства, где вы уже вошли в RusEGE. Подтвердите вход на открывшейся странице.</p>
      <div className="pair-image"><QRCodeSVG value={pairLink(location.href,phase.code)} size={208}
        level="M" marginSize={4} title="QR-код для входа в RusEGE" /></div>
      <strong className="pair-code">{displayCode(phase.code)}</strong>
      <Countdown until={phase.until} />
      <details className="pair-manual"><summary>Ввести код через настройки</summary>
        <p>На другом устройстве откройте «Настройки» → «Вход на другом устройстве» и введите этот код.</p>
      </details>
    </> : phase.step==='failed' ? <>
      <p role="alert">{phase.message}</p>
      <button className="primary" onClick={()=>void flow.start()}>Новый QR-код</button>
    </> : <p role="status">Создаём QR-код…</p>}
    <button className="secondary" onClick={()=>{flow.stop();close()}}>Отмена</button>
  </>
}

export function PairDialog({email,initial='',close}:{email:string;initial?:string;close:()=>void}) {
  const ref = useRef<HTMLDialogElement>(null)
  const [code,setCode] = useState(initial)
  const [state,setState] = useState<'ready'|'busy'|'approved'|'denied'|'expired'|'failed'>('ready')
  useEffect(()=>{
    const dialog = ref.current!
    dialog.showModal()
    if(initial) dialog.querySelector('h2')?.focus()
    return ()=>dialog.close()
  },[])
  const decide = async (action:'approve'|'deny')=>{
    if(!validCode(code)||state==='busy') return
    setState('busy')
    const ctrl = new AbortController()
    const timer = setTimeout(()=>ctrl.abort(),15000)
    try {
      const reply = await pairRequest({action,code,email},ctrl.signal)
      setState(reply.status==='ok' ? action==='approve'?'approved':'denied' : 'expired')
    } catch { setState('failed') }
    finally { clearTimeout(timer) }
  }
  const done = state==='approved'||state==='denied'||state==='expired'
  return <dialog ref={ref} className="sheet login pair-dialog" aria-labelledby="pair-title"
    onCancel={e=>{ e.preventDefault(); if(state!=='busy')close() }}>
    <QrCode aria-hidden />
    <h2 id="pair-title" tabIndex={-1}>Вход на другом устройстве</h2>
    {done ? <>
      <p role="status">{state==='approved'?'Вход разрешён. Вернитесь на устройство с QR-кодом.':
        state==='denied'?'Запрос отклонён.':'Код неверный, уже использован или истёк.'}</p>
      <button className="secondary" onClick={close}>Закрыть</button>
    </> : <>
      <p>Другое устройство получит доступ к аккаунту <strong>{email}</strong> и вашему прогрессу.</p>
      {initial ? <strong className="pair-code">{displayCode(code)}</strong> :
        <label>Код под QR-кодом<input autoComplete="off" autoCapitalize="characters" spellCheck={false}
          value={code} placeholder="16 символов" disabled={state==='busy'}
          onChange={e=>setCode(e.target.value.toUpperCase().replace(/[\s-]/g,'').slice(0,16))} /></label>}
      <p>Сверьте код на обоих экранах. Разрешайте вход только на своём устройстве. Не используйте коды из сообщений.</p>
      {state==='failed' && <p role="alert">Не удалось подтвердить запрос. Проверьте связь и вход в аккаунт.</p>}
      <button className="primary" disabled={!validCode(code)||state==='busy'} onClick={()=>void decide('approve')}>Разрешить вход</button>
      <button className="secondary" disabled={state==='busy'} onClick={()=>initial ? void decide('deny') : close()}>
        {initial?'Отклонить':'Отмена'}</button>
    </>}
  </dialog>
}
