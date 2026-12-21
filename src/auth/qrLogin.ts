import { exchange, pairRequest } from './telegramAuth.ts'

export const validCode = (s:string) => /^[0-9A-F]{16}$/.test(s)
export const displayCode = (s:string) => s.match(/.{1,4}/g)?.join(' ') ?? ''
export const scanCode = (hash:string) => /^#qr=([0-9A-F]{16})$/.exec(hash)?.[1]
export function pairLink(page:string, code:string) {
  const url = new URL(page)
  url.search = ''
  url.hash = 'qr='+code
  return url.href
}

export type PairPhase = {step:'starting'|'confirming'} | {step:'waiting';code:string;until:number} |
  {step:'failed';message:string}

export function qrLogin(update:(s:PairPhase)=>void, request=pairRequest, verify=exchange) {
  let cancel = () => {}
  async function start() {
    cancel()
    const ctrl = new AbortController()
    const secret = Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('')
    const until = Date.now()+120000
    let code = ''
    let poll:ReturnType<typeof setTimeout>
    let deadline:ReturnType<typeof setTimeout>
    let finished = false
    const stop = () => {
      if (ctrl.signal.aborted) return
      ctrl.abort()
      clearTimeout(deadline)
      clearTimeout(poll)
      if(code && !finished) void request({action:'cancel',code,secret}).catch(()=>{})
    }
    cancel = stop
    const fail = (message:string) => {
      if(ctrl.signal.aborted) return
      stop()
      update({step:'failed',message})
    }
    const expired = () => fail('Запрос истёк или отклонён. Создайте новый QR-код.')
    deadline = setTimeout(expired,120000)
    update({step:'starting'})
    const check = async () => {
      if(ctrl.signal.aborted) return
      if(Date.now()>=until) return expired()
      try {
        const reply = await request({action:'verify',code,secret},ctrl.signal)
        if(ctrl.signal.aborted) return
        if(Date.now()>=until || reply.status==='expired') return expired()
        if(reply.status==='pending') {
          poll = setTimeout(check,2000)
          return
        }
        if(reply.status!=='ok' || !reply.token_hash) throw Error()
        clearTimeout(deadline)
        finished = true
        update({step:'confirming'})
        await verify(reply.token_hash)
      } catch { fail('Не удалось завершить вход. Проверьте связь и запросите новый QR-код.') }
    }
    try {
      const reply = await request({action:'start',secret},ctrl.signal)
      if(ctrl.signal.aborted) return
      if(reply.status!=='waiting' || !reply.code || !validCode(reply.code)) throw Error()
      code = reply.code
      if(Date.now()>=until) return expired()
      update({step:'waiting',code,until})
      poll = setTimeout(check,2000)
    } catch { fail('Не удалось создать QR-код. Попробуйте позже или войдите через Telegram.') }
  }
  return {start,stop:()=>cancel()}
}
