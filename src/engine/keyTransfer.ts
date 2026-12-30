// One temporary mailbox per authenticated account. The only data inside the
// QR is a fingerprint of a request. The recipient private key stays in RAM.
type Offer={state:'open';code:string;until:number;recipient:string;publicKey:string}
type Reply={state:'sent';code:string;until:number;payload:string}
export type Mail=Offer|Reply
export type Mailbox={
  offer:(request:Offer)=>Promise<void>
  read:()=>Promise<Mail|null>
  send:(reply:Reply)=>Promise<boolean>
  clear:(code:string,consume:boolean)=>Promise<boolean>
}

const ttl=120000
const utf8=new TextEncoder()
const algorithm={name:'RSA-OAEP',hash:'SHA-256'}
const encode=(bytes:ArrayBuffer)=>btoa(String.fromCharCode(...new Uint8Array(bytes)))
const decode=(text:string)=>Uint8Array.from(atob(text),s=>s.charCodeAt(0))
const tag=(...parts:(string|number)[])=>utf8.encode(JSON.stringify(['RusEGE Gemini v1',...parts]))
async function digest(...parts:(string|number)[]){
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',tag(...parts))),
    b=>b.toString(16).padStart(2,'0')).join('').toUpperCase()
}
async function fingerprint(owner:string,recipient:string,until:number,publicKey:string){
  return (await digest(owner,recipient,until,publicKey)).slice(0,16)
}

export class TransferError extends Error {}
function invalid():never{
  throw new TransferError('Код неверный, уже использован или истёк. Создайте новый запрос на другом устройстве.')
}
function check(signal:AbortSignal,until:number){
  if(signal.aborted)throw new TransferError('Перенос отменён.')
  const remaining=until-Date.now()
  if(!Number.isSafeInteger(until)||remaining<=0||remaining>ttl)invalid()
}
function pause(signal:AbortSignal,ms:number){
  return new Promise<void>(resolve=>{
    function wake(){
      clearTimeout(timer)
      signal.removeEventListener('abort',wake)
      resolve()
    }
    const timer=setTimeout(wake,ms)
    signal.addEventListener('abort',wake,{once:true})
  })
}
const validKey=(value:string)=>/^[!-~]{1,256}$/.test(value)

export async function requestKey(scope:string,box:Mailbox,signal:AbortSignal,
  ready:(code:string,until:number)=>void,wait=pause){
  signal.throwIfAborted()
  const owner=scope.split('/')[0]
  const pair=await crypto.subtle.generateKey({...algorithm,modulusLength:3072,
    publicExponent:new Uint8Array([1,0,1])},false,['encrypt','decrypt'])
  const publicKey=encode(await crypto.subtle.exportKey('spki',pair.publicKey))
  const recipient=await digest(scope,publicKey)
  const until=Date.now()+ttl
  const code=await fingerprint(owner,recipient,until,publicKey)
  check(signal,until)
  let consumed=false
  try{
    await box.offer({state:'open',code,until,recipient,publicKey})
    check(signal,until)
    ready(code,until)
    for(;;){
      check(signal,until)
      await wait(signal,Math.min(2000,until-Date.now()))
      check(signal,until)
      const row=await box.read()
      check(signal,until)
      if(!row||row.code!==code||row.until!==until)invalid()
      if(row.state==='open')continue
      if(row.state!=='sent'||typeof row.payload!=='string'||row.payload.length!==512)invalid()
      const bytes=await crypto.subtle.decrypt({name:algorithm.name,label:tag(owner,code,until)},
        pair.privateKey,decode(row.payload))
      const key=new TextDecoder().decode(bytes)
      if(!validKey(key))invalid()
      check(signal,until)
      consumed=await box.clear(code,true)
      if(!consumed)invalid()
      check(signal,until)
      return key
    }
  }finally{
    // Cancelling a replaced request must never erase the new request.
    if(!consumed)await box.clear(code,false).catch(()=>false)
  }
}

export async function sendKey(scope:string,box:Mailbox,signal:AbortSignal,code:string,key:string){
  if(!/^[A-F0-9]{16}$/.test(code)||!validKey(key))invalid()
  signal.throwIfAborted()
  const owner=scope.split('/')[0]
  const row=await box.read()
  if(!row||row.state!=='open'||row.code!==code)invalid()
  const {publicKey,recipient,until}=row
  check(signal,until)
  if(typeof publicKey!=='string'||publicKey.length>600||typeof recipient!=='string'||
    await fingerprint(owner,recipient,until,publicKey)!==code)invalid()
  if(await digest(scope,publicKey)===recipient)
    throw new TransferError('Откройте запрос на другом устройстве.')
  const target=await crypto.subtle.importKey('spki',decode(publicKey),algorithm,false,['encrypt'])
  if((target.algorithm as RsaHashedKeyAlgorithm).modulusLength!==3072)invalid()
  const payload=encode(await crypto.subtle.encrypt({name:algorithm.name,label:tag(owner,code,until)},
    target,utf8.encode(key)))
  check(signal,until)
  if(!await box.send({state:'sent',code,until,payload}))invalid()
}
