import { createClient, type Session } from '@supabase/supabase-js'

const url = 'https://myclmcabmxwxhximfhty.supabase.co'
const key = 'sb_publishable_E2zGeKbqAvHRG-coNXSixA_Qfv_8aVf'
const bot = 'egerussiantrain_bot'
export const client = createClient(url, key, {
  auth: { detectSessionInUrl: false, persistSession: true, autoRefreshToken: true },
  global: {
    fetch: async (input, init) => {
      const controller = new AbortController()
      const cancel = () => controller.abort()
      const timeout = setTimeout(cancel, 15000)
      if (init?.signal?.aborted) cancel()
      init?.signal?.addEventListener('abort', cancel, {once:true})
      try { return await fetch(input, { ...init, signal: controller.signal }) }
      finally {
        clearTimeout(timeout)
        init?.signal?.removeEventListener('abort', cancel)
      }
    },
  },
})

export function subscribe(listener: (session: Session | null) => void) {
  const { data } = client.auth.onAuthStateChange((_, session) => listener(session))
  return () => data.subscription.unsubscribe()
}

export async function recoverSession(){
  // getSession shares Supabase's refresh lock with other tabs and reads
  // the latest stored token before deciding whether to renew it.
  const {data,error}=await client.auth.getSession()
  if(error)throw error
  const current=data.session
  if(!current||(current.expires_at??0)*1000>Date.now())return current
  const refreshed=await client.auth.refreshSession()
  if(refreshed.error)throw refreshed.error
  return refreshed.data.session
}

export async function identity(session: Session) {
  const { data, error } = await client.auth.getUser(session.access_token)
  if (error || !data.user) throw new Error('Не удалось проверить вход. Проверьте подключение и повторите попытку.')
  const email = data.user.email
  if (!email || !/^tg_\d+@telegram\.local$/i.test(email) || data.user.id !== session.user.id)
    throw new Error('Для доступа нужен аккаунт Telegram.')
  return email
}

export async function signOut() {
  const { error } = await client.auth.signOut({ scope: 'local' })
  if (error) throw new Error('Не удалось выйти. Проверьте подключение и попробуйте ещё раз.')
}

type Request = { action: 'start' } | { action: 'verify'; token: string }
type Reply = { token?: string; status?: string; token_hash?: string }
async function post(body: Request, signal: AbortSignal): Promise<Reply> {
  const response = await fetch(url + '/functions/v1/tg-auth', {
    method: 'POST',
    headers: { 'Content-Type':'application/json', apikey:key },
    body: JSON.stringify(body), signal, cache:'no-store', credentials:'omit',
  })
  if (!response.ok) throw new Error()
  return response.json()
}

export async function exchange(token_hash: string) {
  const { data, error } = await client.auth.verifyOtp({ token_hash, type: 'magiclink' })
  if (error || !data.session) throw new Error()
}

export type Phase =
  | { step: 'idle' | 'starting' | 'confirming' }
  | { step: 'waiting'; link: string }
  | { step: 'failed'; message: string }

export function telegramLogin(
  update: (phase: Phase) => void,
  request = post,
  verify = exchange,
  launch = (link: string) => window.open(link, '_blank', 'noopener,noreferrer'),
) {
  let current: AbortController | undefined
  let timer: ReturnType<typeof setTimeout>
  let deadline: ReturnType<typeof setTimeout>
  function stop() {
    clearTimeout(timer)
    clearTimeout(deadline)
    current?.abort()
    current = undefined
  }
  async function start() {
    stop()
    const controller = new AbortController()
    current = controller
    const { signal } = controller
    const expires = Date.now() + 120000
    const fail = (message: string) => {
      if (signal.aborted) return
      stop()
      update({step:'failed', message})
    }
    const expired = () => fail('Время ожидания истекло. Запросите новую ссылку.')
    deadline = setTimeout(expired, 120000)
    update({step:'starting'})
    try {
      const { token } = await request({action:'start'}, signal)
      if (signal.aborted) return
      if (Date.now() >= expires) return expired()
      if (typeof token !== 'string' || !token.trim()) return fail('Не удалось создать ссылку для входа.')
      const link = 'https://t.me/' + bot + '?start=' + encodeURIComponent(token)
      update({step:'waiting', link})
      try { launch(link) } catch { /* The fallback link remains available. */ }
      const poll = async () => {
        if (signal.aborted) return
        if (Date.now() >= expires) return expired()
        const next = Date.now() + 2000
        try {
          const reply = await request({action:'verify', token}, signal)
          if (signal.aborted) return
          if (Date.now() >= expires) return expired()
          if (reply.status === 'pending') {
            timer = setTimeout(poll, Math.max(0, next - Date.now()))
            return
          }
          if (reply.status === 'used') return fail('Ссылка уже использована. Начните вход заново.')
          if (reply.status === 'not_found') return fail('Ссылка недействительна. Начните вход заново.')
          if (reply.status !== 'ok' || typeof reply.token_hash !== 'string' || !reply.token_hash.trim())
            return fail('Сервис не подтвердил вход. Попробуйте ещё раз.')
          clearTimeout(deadline)
          update({step:'confirming'})
          try { await verify(reply.token_hash) }
          catch { fail('Не удалось подтвердить вход в Supabase. Запросите новую ссылку.') }
        } catch { fail('Не удалось проверить ответ Telegram. Проверьте подключение и повторите вход.') }
      }
      timer = setTimeout(poll, 2000)
    } catch { fail('Сервис входа недоступен. Проверьте подключение и попробуйте ещё раз.') }
  }
  return { start, stop }
}

// The expected user ID is checked again inside each RPC against auth.uid().
export function progressRemote(userId:string): import('../sync/replica').Remote {
  async function rpc(name:string, args:Record<string,unknown>) {
    const {data:{session},error} = await client.auth.getSession()
    if (error || session?.user.id !== userId) throw Error('Session changed')
    const result = await client.rpc(name, {p_user:userId,...args})
    if (result.error) throw result.error
    return result.data
  }
  return {
    pull: since => rpc('rusege_pull',{p_since:since}),
    push: p => rpc('rusege_push',{p_expected:p.expected,p_total:p.total,p_saved:p.saved,
      p_skips:p.skips,p_start:p.start,p_blocks:p.blocks}),
  }
}

// Always send the actual signed-in user's JWT for decisions, never a user ID from a QR.
export type PairRequest =
  | {action:'start';secret:string}
  | {action:'cancel'|'verify';code:string;secret:string}
  | {action:'approve'|'deny';code:string;email:string}

export async function pairRequest(body:PairRequest, signal?:AbortSignal):Promise<Reply & {code?:string}> {
  const headers:Record<string,string> = {'Content-Type':'application/json',apikey:key}
  let payload:object = body
  if ('email' in body) {
    const {data:{session},error} = await client.auth.getSession()
    if(error || !session || session.user.email!==body.email) throw Error()
    headers.Authorization = 'Bearer '+session.access_token
    payload = {action:body.action,code:body.code}
  }
  const response = await fetch(url+'/functions/v1/qr-auth',{
    method:'POST',headers,body:JSON.stringify(payload),signal,cache:'no-store',credentials:'omit',
    keepalive:body.action==='cancel',
  })
  if (!response.ok) throw Error()
  return response.json()
}

export async function syncDrills(userId:string,rows:unknown[]){
  const {data:{session},error}=await client.auth.getSession()
  if(error||session?.user.id!==userId)throw Error('Session changed')
  const result=await client.rpc('sync_drills',{p_user:userId,p_rows:rows})
  if(result.error||!Array.isArray(result.data))throw Error('Drill sync failed')
  return result.data as [string,number,number,number,(Partial<import('../engine/vocabulary').Details> & {pace?:number})?][]
}
