import {useEffect,useState} from 'react'
import {syncDrills} from '../auth/telegramAuth'
import {read,write} from '../engine/storage'
import {miniTopics} from '../engine/mini'
import {words,grade,type Quiz,type Memory} from '../engine/pronouns'

const event='drill-update'
export function recordDrill(key:string,q:Quiz,memory:Memory,day:number){
  const next=grade(q,memory,day)
  for(const [id,row] of Object.entries(next.schedule)){
    if(memory.schedule[id]!==row)row.stamp=Math.max(Date.now(),(memory.schedule[id]?.stamp??0)+1)
  }
  if(write(key,next))window.dispatchEvent(new Event(event))
}
const groups=[{suffix:'',bank:words},...miniTopics.map(t=>({suffix:'.mini.'+t.label,bank:t.bank}))]
async function exchange(userId:string,key:string){
  const rows=[]
  for(const {suffix} of groups){
    const local=read<Memory>(key+suffix,{schedule:{}})
    for(const [id,entry] of Object.entries(local.schedule)){
      if(!entry.synced)rows.push({item:suffix+'|'+id,level:entry.level,due:entry.due,stamp:entry.stamp??0})
    }
  }
  const incoming=new Map((await syncDrills(userId,rows)).map(([item,level,due,stamp])=>[item,{level,due,stamp,synced:true}]))
  for(const {suffix,bank} of groups){
    // Re-read after the request, so a newer offline grade always survives.
    const local=read<Memory>(key+suffix,{schedule:{}})
    let changed=false
    for(const {id} of bank){
      const row=incoming.get(suffix+'|'+id)
      const current=local.schedule[id]
      if(row&&row.stamp>=(current?.stamp??0)&&(!current?.synced||row.stamp!==current.stamp)){
        local.schedule[id]=row
        changed=true
      }
    }
    if(changed&&!write(key+suffix,local))throw Error('Storage full')
  }
}
export function useDrillSync(key:string,userId?:string){
  const [failed,setFailed]=useState(false)
  useEffect(()=>{
    if(!userId)return
    let timer=0,running=false,queued=false,disposed=false
    const schedule=()=>{clearTimeout(timer);timer=window.setTimeout(run,1200)}
    async function run(){
      if(disposed||!userId)return
      if(running){queued=true;return}
      running=true
      try{
        await exchange(userId,key)
        if(!disposed)setFailed(false)
      }catch{
        if(!disposed)setFailed(true)
      }finally{
        running=false
        if(queued&&!disposed){queued=false;schedule()}
      }
    }
    void run()
    for(const name of [event,'focus','online'])window.addEventListener(name,schedule)
    return ()=>{
      disposed=true
      clearTimeout(timer)
      for(const name of [event,'focus','online'])window.removeEventListener(name,schedule)
    }
  },[key,userId])
  return {failed,retry:()=>window.dispatchEvent(new Event(event))}
}
