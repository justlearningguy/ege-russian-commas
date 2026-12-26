// One local record per browser profile. Never persist the API key as text.
// AuthGate verifies the login. The session id only binds the record to that login.
export function loginScope(userId:string,token:string){
  try{
    const part=token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/')
    const id=JSON.parse(atob(part)).session_id
    return typeof id==='string'&&id?userId+'/'+id:undefined
  }catch{return undefined}
}

type Entry={scope:string;key:CryptoKey;iv:Uint8Array<ArrayBuffer>;cipher:ArrayBuffer}
async function access(mode:IDBTransactionMode,run:(s:IDBObjectStore)=>IDBRequest){
  const db=await new Promise<IDBDatabase>((resolve,reject)=>{
    const req=indexedDB.open('rusege-gemini',1)
    req.onupgradeneeded=()=>req.result.createObjectStore('vault')
    req.onsuccess=()=>resolve(req.result)
    req.onerror=req.onblocked=()=>reject(Error('Storage unavailable'))
  })
  try{
    return await new Promise<Entry|undefined>((resolve,reject)=>{
      const tx=db.transaction('vault',mode)
      const request=run(tx.objectStore('vault'))
      tx.oncomplete=()=>resolve(request.result)
      tx.onabort=()=>reject(Error('Storage unavailable'))
    })
  }finally{db.close()}
}
let pending=Promise.resolve()
function enqueue(job:()=>Promise<void>){
  const result=pending.then(job)
  pending=result.catch(()=>{})
  return result
}
export function eraseGemini(){
  return enqueue(async()=>{await access('readwrite',s=>s.clear())})
}
export function saveGemini(scope:string,secret:string){
  return enqueue(async()=>{
    const key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt'])
    const iv=crypto.getRandomValues(new Uint8Array(12))
    const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:new TextEncoder().encode(scope)},key,new TextEncoder().encode(secret))
    await access('readwrite',s=>s.put({scope,key,iv,cipher},'current'))
  })
}
export async function loadGemini(scope:string){
  await pending
  const entry=await access('readonly',s=>s.get('current'))
  if(!entry||entry.scope!==scope)return ''
  const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:entry.iv,additionalData:new TextEncoder().encode(scope)},entry.key,entry.cipher)
  return new TextDecoder().decode(plain)
}
