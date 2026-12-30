import {keyCode} from './transferLink'
import {Loading} from '../components/Loading'
import {eraseGemini,loginScope} from '../engine/geminiVault'
import { Activity, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { ArrowUpRight, Feather, QrCode, LogOut, Send, UserRound } from 'lucide-react'
import { watchSession } from './session'
import { recoverSession, identity, signOut, subscribe, telegramLogin, type Phase } from './telegramAuth'

import { PairDialog, ShowQr } from './Pairing'
import { displayCode, scanCode } from './qrLogin'

function Exit({flush}: {flush?:()=>Promise<void>}) {
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  return <>
    <button className="secondary" disabled={busy} onClick={async () => {
      setBusy(true)
      try { await flush?.(); await signOut() }
      catch { setMessage('Не удалось выйти. Проверьте подключение и попробуйте ещё раз.') }
      finally { setBusy(false) }
    }}><LogOut aria-hidden />Выйти</button>
    {message && <p role="alert">{message}</p>}
  </>
}

export function Account({email,flush}: {email:string; flush:()=>Promise<void>}) {
  const [pair,setPair] = useState(false)
  if (import.meta.env.DEV && email === 'developer@localhost') {
    return <section className="sheet account"><UserRound aria-hidden />Локальная разработка</section>
  }
  return <section className="sheet account" aria-label="Аккаунт Telegram">
    <UserRound aria-hidden />
    <div><strong>Telegram</strong><p>{email}</p></div>
    <button className="secondary" onClick={()=>setPair(true)}><QrCode aria-hidden />Вход на другом устройстве</button>
    <Exit flush={flush} />
    {pair && <PairDialog email={email} close={()=>setPair(false)} />}
  </section>
}

function Login() {
  const [qr,setQr] = useState(false)
  const [phase, update] = useState<Phase>({step:'idle'})
  const flow = useMemo(() => telegramLogin(update), [])
  useEffect(() => {
    const cancel = () => { flow.stop(); update({step:'idle'}) }
    window.addEventListener('pagehide', cancel)
    return () => {
      window.removeEventListener('pagehide', cancel)
      flow.stop()
    }
  }, [flow])
  if(qr) return <ShowQr close={()=>setQr(false)} />
  return <>
    {phase.step === 'waiting' ? <>
      <p role="status">Ждём подтверждения. Нажми «Запустить» в Telegram и вернись сюда в течение двух минут.</p>
      <a className="primary" href={phase.link} target="_blank" rel="noopener noreferrer">
        Открыть Telegram <ArrowUpRight aria-hidden />
      </a>
    </> : phase.step === 'starting' || phase.step === 'confirming' ?
      <p role="status">{phase.step === 'starting' ? 'Создаём ссылку…' : 'Завершаем вход…'}</p> : <>
      <p>Войди, чтобы открыть задания, теорию и статистику.</p>
      <button className="primary" onClick={() => void flow.start()}><Send aria-hidden />Войти через Telegram</button>
      <button className="secondary" onClick={()=>setQr(true)}><QrCode aria-hidden />Войти по QR-коду</button>
      {phase.step === 'failed' && <p role="alert">{phase.message}</p>}
    </>}
    {(phase.step === 'waiting' || phase.step === 'starting') &&
      <button className="secondary" onClick={() => { flow.stop(); update({step:'idle'}) }}>Отмена</button>}
  </>
}

type GateProps = { children: (email: string, userId?:string, scope?:string) => ReactNode }

// Only the local Vite dev server can render the app without a Supabase session.
export const AuthGate = import.meta.env.DEV && __DEV_SERVER__ &&
  ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)
  ? ({ children }: GateProps) => children('developer@localhost',undefined,'local')
  : TelegramGate

function TelegramGate({children}: GateProps) {
  const [geminiScan,setGeminiScan]=useState(()=>keyCode(location.hash))
  const [scan,setScan] = useState(()=>scanCode(location.hash))
  useEffect(()=>{
    const changed = ()=>{setScan(scanCode(location.hash));setGeminiScan(keyCode(location.hash))}
    window.addEventListener('hashchange',changed)
    return ()=>window.removeEventListener('hashchange',changed)
  },[])
  function clearScan() {
    history.replaceState(null,'',location.pathname+location.search+'#trainer')
    setScan(undefined)
    setGeminiScan(undefined)
  }
  const [session, setSession] = useState<Session | null>()
  const [checked, setChecked] = useState<{id:string; email:string; until:number} | null>(null)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  useEffect(() => subscribe(next => {
    if (!next) { void eraseGemini().catch(()=>{}); setChecked(null); setError('') }
    setSession(next)
  }), [])
  const token = session?.access_token
  useEffect(() => {
    if (!session) return
    setError('')
    const stop=watchSession(session,{
      recover:recoverSession,
      verify:identity,
      changed:next=>{
        if(!next){void eraseGemini().catch(()=>{});setChecked(null)}
        setSession(next)
      },
      verified:(email,until)=>setChecked({id:session.user.id,email,until}),
      status:setError,
    })
    return stop
  }, [token, retry])
  const sameUser=session && checked && checked.id===session.user.id
  const until=sameUser?checked.until:0
  const [,tick]=useState(0)
  useEffect(()=>{
    if(!until)return
    const expire=()=>{if(Date.now()>=until)tick(n=>n+1)}
    const timer=setTimeout(expire,Math.max(0,until-Date.now())+10)
    document.addEventListener('visibilitychange',expire)
    window.addEventListener('pageshow',expire)
    return ()=>{
      clearTimeout(timer)
      document.removeEventListener('visibilitychange',expire)
      window.removeEventListener('pageshow',expire)
    }
  },[until])
  // Suspend the mounted exercise while refreshing an expired token.
  const unlocked=until>Date.now()
  return <>
    {sameUser&&<Activity mode={unlocked?'visible':'hidden'}>
      {children(checked.email,checked.id,loginScope(checked.id,session.access_token))}
      {unlocked&&scan && <PairDialog key={scan+checked.id} email={checked.email} initial={scan} close={clearScan} />}
    </Activity>}
    {!unlocked&&(session!==null&&!error ? <Loading>Проверяем вход…</Loading> : <main className="auth-screen">
    <section className="sheet login" aria-labelledby="login-title">
      <Feather aria-hidden />
      <h1 id="login-title">RusEGE</h1>
      {session===null&&geminiScan?<>
        <p>В этом браузере нет открытой сессии. Чтобы передать ключ Gemini, откройте приложение, где он уже подключён, и введите код в «Настройки» → «Передать ключ».</p>
        <strong className="pair-code">{displayCode(geminiScan)}</strong>
        <button className="secondary" onClick={clearScan}>Перейти ко входу</button>
      </>:session === null && scan ? <>
        <p>В этом браузере нет открытой сессии. Если вы вошли в приложении, откройте там «Настройки» → «Вход на другом устройстве» и введите код.</p>
        <strong className="pair-code">{displayCode(scan)}</strong>
        <button className="secondary" onClick={clearScan}>Перейти ко входу</button>
      </> : session === null ? <Login /> : <>
        <p role="alert">{error}</p>
        <button className="primary" onClick={() => setRetry(n => n+1)}>Повторить проверку</button>
        <Exit />
      </>}
      <small>После входа прогресс этого браузера синхронизируется с аккаунтом.</small>
    </section>
  </main>)}
  </>
}
