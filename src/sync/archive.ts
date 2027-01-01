import type {Attempt,Progress} from '../engine/model.ts'
import type {Replica} from './replica.ts'

type Snapshot = {key:string, raw:string, pending:boolean}
type Check = {profile:string, uid:string, date:number, detail:unknown}
const queue = 'zap.pending-check.'
const isHistory = (key:string)=>key==='zap.progress.v1'||key.startsWith('zap.cloud.v1.')
const owned = (key:string)=>/^zap\.(cloud\.v1\.|pronouns\.|trainer\.mode\.|chat\.v1\.|legacy\.owner$|progress\.v1$|auto\.skips$|import\.v1(?:\.|$)|theme$|vibration$|(?:stats(?:\.extra)?|errors)\.expanded$)/.test(key)
let database:IDBDatabase|undefined
const overflow = new Map<string,string>()
const unsaved = new Map<string,Check>()
let warning=''
export const archiveWarning=()=>warning
function warn(){
  if(warning)return
  warning='Проблема с локальным хранилищем. Перед закрытием страницы скачайте JSON в настройках.'
  if(typeof window!=='undefined')window.dispatchEvent(new Event('archive-warning'))
}

type History = Progress & Partial<Pick<Replica,'base'|'skips'>>
// Never let a stale tab or a partial server copy erase a previously recorded attempt.
export function recoverHistory(current:History,old:History):History{
  const stored=new Map(old.history.map(a=>[a.uid,a]))
  const combined=new Map(current.history.map(a=>[a.uid,stored.get(a.uid)??a]))
  const missing=old.history.filter(a=>!combined.has(a.uid))
  for(const a of missing)combined.set(a.uid,a)
  const history=[...combined.values()]
  const reset=missing.length>0||history.length!==current.history.length
  if(missing.length)history.sort((a,b)=>a.date-b.date)
  return {...current,history,...(reset&&current.base?{base:{...current.base,rev:0,total:0}}:{})}
}

function attemptShape(a:Attempt){
  return a&&typeof a.uid==='string'&&typeof a.id==='string'&&Number.isInteger(a.task)&&
    Number.isFinite(a.date)&&Number.isFinite(a.seconds)&&typeof a.correct==='boolean'&&
    Array.isArray(a.tags)&&Array.isArray(a.mistakes)
}

export function validSnapshot(p:History,account:boolean){
  return p&&Array.isArray(p.history)&&p.history.every(attemptShape)&&Array.isArray(p.saved)&&
    (!account||!!p.base&&Number.isSafeInteger(p.base.rev)&&Number.isSafeInteger(p.base.total)&&
      p.base.total>=0&&p.base.total<=p.history.length&&Array.isArray(p.base.saved)&&
      Array.isArray(p.base.skips)&&Array.isArray(p.skips))
}

function parseHistory(snapshot?:Snapshot):History|undefined{
  if(!snapshot)return
  try{
    const p=JSON.parse(snapshot.raw)
    if(validSnapshot(p,snapshot.key!=='zap.progress.v1'))return p
    if(Array.isArray(p?.history)){
      warn()
      const history=p.history.filter(attemptShape)
      const saved=Array.isArray(p.saved)?p.saved:[]
      return snapshot.key==='zap.progress.v1'?{history,saved}:
        {history,saved,skips:Array.isArray(p.skips)?p.skips:[],base:{rev:0,total:0,saved:[],skips:[]}}
    }
  }catch{ /* recover from the other copy */ }
  warn()
}

function reconcile(next:Snapshot,previous?:Snapshot):Snapshot|undefined{
  if(!isHistory(next.key)){
    if(previous&&previous.raw!==next.raw){
      try{JSON.parse(next.raw)}catch{warn();return previous}
    }
    return next
  }
  const current=parseHistory(next)
  const old=parseHistory(previous)
  if(!current)return old?previous:undefined
  return {...next,raw:JSON.stringify(old?recoverHistory(current,old):current)}
}

// A tab can close between recording the answer and updating the progress cache.
// Only first, graded checks belong in the exam history.
function exam(row:Check){
  const d=row.detail as {kind?:string,pending?:boolean,attempt?:Attempt}
  if(d?.kind!=='exam'||d.pending!==false||!d.attempt||!attemptShape(d.attempt))return
  const id=/^zap\.pronouns\.([a-zA-Z0-9-]+)$/.exec(row.profile)?.[1]
  if(id)return {key:id==='local'?'zap.progress.v1':'zap.cloud.v1.'+id,attempt:d.attempt}
}

function replay(key:string,snapshot:Snapshot|undefined,attempts:Attempt[]):Snapshot|undefined{
  if(!attempts.length)return snapshot
  const p=parseHistory(snapshot)??(key==='zap.progress.v1'?{history:[],saved:[]}:
    {history:[],saved:[],skips:[],base:{rev:0,total:0,saved:[],skips:[]}})
  const known=new Set(p.history.map(a=>a.uid))
  const added=attempts.filter(a=>!known.has(a.uid)&&known.add(a.uid))
  if(!added.length)return snapshot
  return {key,raw:JSON.stringify({...p,history:[...p.history,...added]}),pending:false}
}

function openArchive(){
  return new Promise<IDBDatabase>((resolve,reject)=>{
    const request=indexedDB.open('rusege-archive',1)
    const timer=setTimeout(()=>reject(Error('Archive timeout')),4000)
    request.onupgradeneeded=()=>{
      request.result.createObjectStore('snapshots',{keyPath:'key'})
      request.result.createObjectStore('checks',{keyPath:['profile','uid']}).createIndex('profile','profile')
    }
    request.onsuccess=()=>{
      clearTimeout(timer)
      const db=request.result
      db.onversionchange=()=>db.close()
      resolve(db)
    }
    request.onerror=request.onblocked=()=>{clearTimeout(timer);reject(Error('Archive unavailable'))}
  })
}

function committed(tx:IDBTransaction){
  return new Promise<void>((resolve,reject)=>{
    tx.oncomplete=()=>resolve()
    tx.onabort=()=>reject(tx.error??Error('Archive transaction failed'))
  })
}

function localKeys(){
  const keys:string[]=[]
  try{
    for(let i=0;i<localStorage.length;i++){
      const key=localStorage.key(i)
      if(key)keys.push(key)
    }
  }catch{warn()}
  return keys
}

function local(key:string){
  try{return localStorage.getItem(key)}catch{warn();return null}
}

// Keep the last known theme if storage accepts writes but reads fail.
let lastTheme:string|null=null
export function cached(key:string){
  const raw=overflow.get(key)??local(key)
  if(key!=='zap.theme')return raw
  if(raw==='true'||raw==='false')lastTheme=raw
  return lastTheme
}

// Serialize migration and concurrent tab writes in one read/write transaction.
// Pending checks are removed from localStorage only after the commit event.
export async function prepareArchive(){
  try{
    const db=await openArchive()
    database=db
    const tx=db.transaction(['snapshots','checks'],'readwrite')
    const store=tx.objectStore('snapshots')
    const migrated:string[]=[]
    const request=store.getAll()
    request.onsuccess=()=>{
      const previous=new Map<string,Snapshot>(request.result.map(s=>[s.key,s]))
      const interrupted=new Map<string,Attempt[]>()
      const keys=localKeys()
      for(const key of keys){
        if(!key.startsWith(queue))continue
        try{
          const row:Check=JSON.parse(local(key)??'null')
          if(row&&queue+row.uid===key&&typeof row.profile==='string'){
            tx.objectStore('checks').put(row)
            migrated.push(key)
            const entry=exam(row)
            if(entry){
              const group=interrupted.get(entry.key)??[]
              group.push(entry.attempt)
              interrupted.set(entry.key,group)
            }
          }
        }catch{warn()}
      }
      const claimed=local('zap.legacy.owner')??previous.get('zap.legacy.owner')?.raw
      for(const key of new Set([...previous.keys(),...keys.filter(owned),...interrupted.keys()])){
        const old=previous.get(key)
        const raw=local(key)
        if(raw===null&&claimed&&(key==='zap.progress.v1'||key==='zap.auto.skips'))continue
        const current=raw===null?undefined:{key,raw,pending:false}
        const merged=old?.pending||!current
          ? old&&reconcile(old,current)
          : reconcile(current,old)
        const recovered=replay(key,merged,interrupted.get(key)??[])
        if(!recovered)continue
        const snapshot={...recovered,pending:false}
        if(key==='zap.theme')lastTheme=snapshot.raw
        if(snapshot.raw!==raw){
          try{
            localStorage.setItem(key,snapshot.raw)
          }catch{
            overflow.set(key,snapshot.raw)
            snapshot.pending=true
            warn()
          }
        }
        if(old?.raw!==snapshot.raw||old.pending!==snapshot.pending)store.put(snapshot)
      }
    }
    await committed(tx)
    for(const key of migrated)localStorage.removeItem(key)
  }catch{warn()}
}

export function mirror(key:string,raw:string,ok:boolean){
  if(!owned(key))return
  if(key==='zap.theme')lastTheme=raw
  if(ok)overflow.delete(key)
  else{
    overflow.set(key,raw)
    warn()
  }
  if(!database)return
  try{
    const tx=database.transaction('snapshots','readwrite')
    const store=tx.objectStore('snapshots')
    const snapshot={key,raw,pending:!ok}
    if(isHistory(key)){
      const request=store.get(key)
      request.onsuccess=()=>{
        const merged=reconcile(snapshot,request.result)
        if(merged)store.put(merged)
      }
    }else store.put(snapshot)
    void committed(tx).catch(warn)
  }catch{warn()}
}

export function appendCheck(profile:string,detail:unknown){
  const row={profile,uid:crypto.randomUUID(),date:Date.now(),detail}
  if(typeof window!=='undefined'&&typeof CustomEvent!=='undefined')
    window.dispatchEvent(new CustomEvent('learning-contact',{detail:{profile,row}}))
  const key=queue+row.uid
  try{localStorage.setItem(key,JSON.stringify(row))}
  catch{unsaved.set(row.uid,row);warn()}
  if(!database)return
  try{
    const entry=exam(row)
    const tx=database.transaction(entry?['checks','snapshots']:['checks'],'readwrite')
    tx.objectStore('checks').add(row)
    if(entry){
      const store=tx.objectStore('snapshots')
      const request=store.get(entry.key)
      request.onsuccess=()=>{
        const next=replay(entry.key,request.result,[entry.attempt])
        if(next&&next!==request.result)store.put(next)
      }
    }
    void committed(tx).then(()=>{
      unsaved.delete(row.uid)
      localStorage.removeItem(key)
    }).catch(warn)
  }catch{warn()}
}

export async function readChecks(profile:string):Promise<Check[]>{
  const result=new Map<string,Check>()
  if(database){
    try{
      const tx=database.transaction('checks')
      const request=tx.objectStore('checks').index('profile').getAll(profile)
      await committed(tx)
      for(const row of request.result)result.set(row.uid,row)
    }catch{warn()}
  }
  for(const key of localKeys()){
    if(!key.startsWith(queue))continue
    try{
      const row=JSON.parse(local(key)??'null')
      if(row?.profile===profile)result.set(row.uid,row)
    }catch{warn()}
  }
  for(const row of unsaved.values())if(row.profile===profile)result.set(row.uid,row)
  return [...result.values()].sort((a,b)=>a.date-b.date)
}

// Imported details stay separate from graded progress. Never trust a profile
// supplied by the file or overwrite a check already recorded on this device.
export async function importChecks(profile:string,checks:unknown){
  if(checks===undefined)return
  if(!Array.isArray(checks)||checks.some(c=>!c||typeof c.uid!=='string'||!c.uid||c.uid.length>100||
    !Number.isSafeInteger(c.date)||!c.detail||typeof c.detail.kind!=='string')){
    throw Error('Неверный формат журнала ответов.')
  }
  if(!checks.length)return
  if(!database)throw Error('Локальный архив недоступен. Повторите импорт после перезапуска.')
  const tx=database.transaction('checks','readwrite')
  const store=tx.objectStore('checks')
  for(const {uid,date,detail} of checks){
    const exists=store.getKey([profile,uid])
    exists.onsuccess=()=>{if(!exists.result)store.put({profile,uid,date,detail})}
  }
  await committed(tx)
}
