import { useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { ArrowUpRight, Feather, LogOut, Send, UserRound } from 'lucide-react'
import { identity, signOut, subscribe, telegramLogin, type Phase } from './telegramAuth'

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
  if (import.meta.env.DEV && email === 'developer@localhost') {
    return <section className="sheet account"><UserRound aria-hidden />Локальная разработка</section>
  }
  return <section className="sheet account" aria-label="Аккаунт Telegram">
    <UserRound aria-hidden />
    <div><strong>Telegram</strong><p>{email}</p></div>
    <Exit flush={flush} />
  </section>
}

function Login() {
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
  return <>
    {phase.step === 'waiting' ? <>
      <p role="status">Ждём подтверждения. Нажми «Запустить» в Telegram и вернись сюда в течение двух минут.</p>
      <a className="primary" href={phase.link} target="_blank" rel="noopener noreferrer">
        Открыть Telegram <ArrowUpRight aria-hidden />
      </a>
    </> : phase.step === 'starting' || phase.step === 'confirming' ?
      <p role="status">{phase.step === 'starting' ? 'Создаём ссылку…' : 'Завершаем вход…'}</p> : <>
      <p>Войди через Telegram, чтобы открыть задания, теорию и статистику.</p>
      <button className="primary" onClick={() => void flow.start()}><Send aria-hidden />Войти через Telegram</button>
      {phase.step === 'failed' && <p role="alert">{phase.message}</p>}
    </>}
    {(phase.step === 'waiting' || phase.step === 'starting') &&
      <button className="secondary" onClick={() => { flow.stop(); update({step:'idle'}) }}>Отмена</button>}
  </>
}

type GateProps = { children: (email: string, userId?:string) => ReactNode }

// Only the local Vite dev server can render the app without a Supabase session.
export const AuthGate = import.meta.env.DEV && __DEV_SERVER__ &&
  ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)
  ? ({ children }: GateProps) => children('developer@localhost')
  : TelegramGate

function TelegramGate({children}: GateProps) {
  const [session, setSession] = useState<Session | null>()
  const [checked, setChecked] = useState<{id:string; email:string; until:number} | null>(null)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  useEffect(() => subscribe(next => {
    if (!next) { setChecked(null); setError('') }
    setSession(next)
  }), [])
  const token = session?.access_token
  useEffect(() => {
    if (!session) return
    let active = true
    setError('')
    const expire = () => {
      if ((session.expires_at ?? 0) * 1000 <= Date.now()) {
        active = false
        setChecked(null)
        setError('Срок сессии истёк. Выйдите и войдите снова.')
      }
    }
    const timer = setTimeout(expire, Math.max(0, (session.expires_at ?? 0) * 1000 - Date.now()) + 10)
    window.addEventListener('pageshow', expire)
    document.addEventListener('visibilitychange', expire)
    expire()
    if (active) identity(session).then(email => {
      if (active) setChecked({id: session.user.id, email, until: (session.expires_at ?? 0) * 1000})
    }).catch(() => {
      if (active) {
        setChecked(null)
        setError('Не удалось проверить аккаунт Telegram. Проверьте подключение или войдите заново.')
      }
    })
    return () => {
      active = false
      clearTimeout(timer)
      window.removeEventListener('pageshow', expire)
      document.removeEventListener('visibilitychange', expire)
    }
  }, [token, retry])
  // Keep the current exercise mounted during a routine token refresh for the same user.
  if (session && checked && checked.id === session.user.id && checked.until > Date.now())
    return children(checked.email,checked.id)
  return <main className="auth-screen">
    <div className="auth-backdrop" aria-hidden="true"><div /><div /><div /></div>
    <section className="sheet login" aria-labelledby="login-title">
      <Feather aria-hidden />
      <h1 id="login-title">RusEGE</h1>
      {session === null ? <Login /> : error ? <>
        <p role="alert">{error}</p>
        <button className="primary" onClick={() => setRetry(n => n+1)}>Повторить проверку</button>
        <Exit />
      </> : <p role="status">Проверяем вход…</p>}
      <small>После входа прогресс этого браузера синхронизируется с аккаунтом.</small>
    </section>
  </main>
}
