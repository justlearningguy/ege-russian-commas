// Local transport double. No Supabase project or network access needed.
import assert from 'node:assert/strict'

Deno.test('Pairing requires a verified Telegram user and the original browser secret', async () => {
  const site = 'https://example.invalid'
  Deno.env.set('SITE_ORIGIN',site)
  Deno.env.set('SUPABASE_URL','https://test.invalid')
  Deno.env.set('SUPABASE_SERVICE_ROLE_KEY','test-only')
  let handler!: (req:Request)=>Promise<Response>
  const serve = Deno.serve
  const fetch = globalThis.fetch
  const user = {id:'84e3451a-e268-43ee-bb84-635cc9938761',email:'tg_123@telegram.local',email_confirmed_at:new Date().toISOString()}
  let row:{code:string; proof:string; approved_by:string|null}|null=null
  let issues = 0
  globalThis.fetch = async (input,init) => {
    const req = new Request(input,init)
    const {pathname,searchParams:params} = new URL(req.url)
    const json = Response.json
    if(pathname.endsWith('rusege_qr_start')){
      const data = await req.json()
      row={code:data.p_code,proof:data.p_proof,approved_by:null}
      return json(true)
    }
    if(pathname.endsWith('/user')){
      return req.headers.get('authorization')==='Bearer valid' ? json(user) : json({message:'Invalid'},{status:401})
    }
    if(pathname.endsWith('/users/'+user.id)) return json(user)
    if(pathname.endsWith('/generate_link')){
      issues++
      return json({...user,hashed_token:'new-otp'})
    }
    if(!pathname.endsWith('/rusege_qr_login')) throw Error('Unexpected route')
    const data = req.method==='PATCH' ? await req.json() : {}
    const output = (rows:unknown[])=>req.headers.get('accept')?.includes('vnd.pgrst.object') ?
      rows.length ? json(rows[0]) : json({details:'The result contains 0 rows',code:'PGRST116'},{status:406}) : json(rows)
    if(!row || params.get('code')!=='eq.'+row.code ||
      (params.has('proof') && params.get('proof')!=='eq.'+row.proof) ||
      (params.get('approved_by')==='is.null' && row.approved_by)) return output([])
    if(req.method==='PATCH') row.approved_by=data.approved_by
    const result=output([row])
    if(req.method==='DELETE') row=null
    return result
  }
  Object.assign(Deno,{serve:(fn:typeof handler)=>{handler=fn}})
  try {
    await import('./index.ts')
    const post=async(body:object,token='')=>{
      const headers = new Headers({'origin':site,'content-type':'application/json'})
      if(token) headers.set('authorization','Bearer '+token)
      const response=await handler(new Request(site,{method:'POST',headers,body:JSON.stringify(body)}))
      return response.json()
    }
    const secret='a'.repeat(64)
    const {code}=await post({action:'start',secret})
    assert.match(code,/^[A-F0-9]{16}$/)
    const poll={action:'verify',secret,code}
    assert.equal((await post(poll)).status,'pending')
    const approve={action:'approve',code}
    for(const token of ['','invalid']) assert.equal((await post(approve,token)).status,'unauthorized')
    assert.equal((await post(approve,'valid')).status,'ok')
    assert.equal((await post(approve,'valid')).status,'expired')
    assert.equal((await post({...poll,secret:'b'.repeat(64)})).status,'expired')
    const claims = await Promise.all([post(poll),post(poll)])
    assert.equal(claims.filter(c=>c.token_hash==='new-otp').length,1)
    assert.equal((await post(poll)).status,'expired')
    assert.equal(issues,1)
    for(const action of ['cancel','deny']){
      const {code} = await post({action:'start',secret})
      assert.equal((await post({action,secret,code},'valid')).status,'ok')
      assert.equal((await post({...poll,code})).status,'expired')
    }
  } finally {
    globalThis.fetch=fetch
    Object.assign(Deno,{serve})
  }
})
