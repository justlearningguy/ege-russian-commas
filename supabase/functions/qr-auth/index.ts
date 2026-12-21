import { createClient } from 'npm:@supabase/supabase-js@2.120.1'

const origin = new URL(Deno.env.get('SITE_ORIGIN') || 'https://justlearningguy.github.io').origin
const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession:false, autoRefreshToken:false, detectSessionInUrl:false },
})
const headers = {
  'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Headers':'authorization, apikey, content-type',
  'Access-Control-Allow-Methods':'POST, OPTIONS', 'Cache-Control':'no-store', 'Vary':'Origin',
}
const reply = (status:string, data:Record<string,string> = {}, http=200) =>
  Response.json({status,...data},{status:http,headers})
const hex = (bytes:Uint8Array) => Array.from(bytes,x=>x.toString(16).padStart(2,'0')).join('')
const digest = async (s:string) => hex(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))))
const table = () => admin.from('rusege_qr_login')
const telegram = (email?:string) => !!email && /^tg_[0-9]+@telegram\.local$/i.test(email)

Deno.serve(async req => {
  if(req.headers.get('origin')!==origin) return reply('forbidden',{},403)
  if(req.method==='OPTIONS') return new Response(null,{headers})
  if(req.method!=='POST' || !req.headers.get('content-type')?.startsWith('application/json')) return reply('invalid',{},400)
  try {
    const {action,code,secret} = await req.json()
    const now = new Date().toISOString()
    if(action!=='start' && (typeof code!=='string'||!/^[0-9A-F]{16}$/.test(code))) return reply('invalid',{},400)
    if(action==='approve'||action==='deny'){
      const bearer = req.headers.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1]
      if(!bearer) return reply('unauthorized',{},401)
      const {data:{user},error} = await admin.auth.getUser(bearer)
      if(error || !user || !telegram(user.email) || !user.email_confirmed_at) return reply('unauthorized',{},401)
      const change = action==='approve' ? table().update({approved_by:user.id}) : table().delete()
      const result = await change.eq('code',code).is('approved_by',null).gt('expires_at',new Date().toISOString()).select('code').maybeSingle()
      if(result.error) throw result.error
      return reply(result.data ? 'ok' : 'expired')
    }
    if(typeof secret!=='string' || !/^[0-9a-f]{64}$/.test(secret)) return reply('invalid',{},400)
    const proof = await digest(secret)
    if(action==='start'){
      const id = hex(crypto.getRandomValues(new Uint8Array(8))).toUpperCase()
      const ip = req.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'unknown'
      const bucket = await digest(now.slice(0,10)+'/'+ip)
      const {data,error} = await admin.rpc('rusege_qr_start',{p_code:id,p_proof:proof,p_bucket:bucket})
      if(error) throw error
      return data ? reply('waiting',{code:id}) : reply('busy',{},429)
    }
    if(action==='cancel'){
      const {error} = await table().delete().eq('code',code).eq('proof',proof)
      if(error) throw error
      return reply('ok')
    }
    if(action!=='verify') return reply('invalid',{},400)
    const row = await table().select('approved_by').eq('code',code).eq('proof',proof).gt('expires_at',now).maybeSingle()
    if(row.error) throw row.error
    if(!row.data) return reply('expired')
    if(!row.data.approved_by) return reply('pending')
    // DELETE RETURNING makes concurrent exchanges mutually exclusive.
    const claim = await table().delete().eq('code',code).eq('proof',proof).gt('expires_at',new Date().toISOString())
      .eq('approved_by',row.data.approved_by).select('approved_by').maybeSingle()
    if(claim.error) throw claim.error
    if(!claim.data) return reply('expired')
    const {data:{user},error} = await admin.auth.admin.getUserById(claim.data.approved_by)
    if(error || !user || !user.email || !telegram(user.email) || !user.email_confirmed_at) return reply('expired')
    const link = await admin.auth.admin.generateLink({type:'magiclink',email:user.email})
    if(link.error || link.data.user.id!==user.id || !link.data.properties.hashed_token) throw Error()
    return reply('ok',{token_hash:link.data.properties.hashed_token})
  } catch {
    return reply('unavailable',{},503)
  }
})
