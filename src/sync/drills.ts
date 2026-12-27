import {addDrill,type DrillCounts} from '../engine/weekly'
import {fragments,microSuffix,type Micro} from '../engine/micro'
import {lapse,nextInterval} from '../engine/repetition'
import {drillMetadata,unpackDrill,wordDetails} from './intervals'
import {correctPulse} from '../engine/haptics'
import {matches} from '../engine/pronouns'
import {vocabSuffix,storedCard,type Details,type Lexicon} from '../engine/vocabulary'
import type {Interval} from '../engine/repetition'
import {useEffect,useState} from 'react'
import {syncDrills} from '../auth/telegramAuth'
import {read,write} from '../engine/storage'
import {miniTopics,suffixFor} from '../engine/mini'
import {grade,type Quiz,type Memory} from '../engine/pronouns'

const event='drill-update'
export function countDrill(base:string,day:number,label:string,ok:boolean){
  const key=base+'.week'
  write(key,addDrill(read<DrillCounts>(key,{}),day,label,ok))
}
export function recordDrill(key:string,q:Quiz,memory:Memory,day:number){
  const correct=q.items.every((_,i)=>matches(q,i))
  correctPulse(correct)
  const [base,label='Разряды местоимений']=key.split('.mini.')
  countDrill(base,day,label,correct)
  const next=grade(q,memory,day)
  for(const [id,row] of Object.entries(next.schedule)){
    if(memory.schedule[id]!==row)row.stamp=Math.max(Date.now(),(memory.schedule[id]?.stamp??0)+1)
  }
  if(write(key,next))window.dispatchEvent(new Event(event))
}
export const vocabEvent='vocabulary-updated'
export function vocabulary(key:string){
  return read<Lexicon>(key+vocabSuffix,{})
}
// due=0 is a deletion marker. Older offline devices cannot resurrect a removed word.
export function saveWord(key:string,id:string,value:Interval,details?:Details){
  const book=vocabulary(key)
  book[id]={...value,details:value.due?(details??book[id]?.details):undefined,synced:false,stamp:Math.max(Date.now(),(book[id]?.stamp??0)+1)}
  if(!write(key+vocabSuffix,book))return false
  window.dispatchEvent(new Event(vocabEvent))
  window.dispatchEvent(new Event(event))
  return true
}
export function recordQuick(key:string,q:Micro,day:number){
  const correct=q.pick===q.answer
  correctPulse(correct)
  countDrill(key,day,'№'+q.task,correct)
  const storage=key+microSuffix
  const m=read<Memory>(storage,{schedule:{}})
  const prev=m.schedule[q.id]
  const result=correct?nextInterval(prev,day,q.revealed):lapse(prev,day)
  m.schedule[q.id]={...result,synced:false,stamp:Math.max(Date.now(),(prev?.stamp??0)+1)}
  m.previous=[q.id,...m.previous??[]].slice(0,5)
  if(write(storage,m))window.dispatchEvent(new Event(event))
}
const groups=[...miniTopics.map(t=>({suffix:suffixFor(t.label),bank:t.bank})),{suffix:microSuffix,bank:fragments}]
async function exchange(userId:string,key:string){
  const rows=[]
  for(const {suffix} of groups){
    const local=read<Memory>(key+suffix,{schedule:{}})
    for(const [id,entry] of Object.entries(local.schedule)){
      if(!entry.synced)rows.push({item:suffix+'|'+id,details:drillMetadata(entry),level:entry.level,due:entry.due,stamp:entry.stamp??0})
    }
  }
  const prefix=vocabSuffix+'|'
  for(const [id,row] of Object.entries(vocabulary(key))){
    if(!row.synced)rows.push({item:prefix+id,details:drillMetadata(row,wordDetails(id,row)),level:row.level,due:row.due,stamp:row.stamp})
  }
  const incoming=new Map((await syncDrills(userId,rows)).map(([item,level,due,stamp,details])=>[item,unpackDrill(level,due,stamp,details)]))
  const book=vocabulary(key)
  let updated=false
  for(const [item,row] of incoming){
    if(!item.startsWith(prefix))continue
    const id=item.slice(prefix.length)
    if(!/^[а-яё-]+:\d+$|^[a-f0-9-]{36}$/.test(id)||row.due&&!storedCard(id,row))continue
    const old=book[id]
    if(old?.details&&row.stamp===old.stamp&&!row.details)throw Error('Update drill schema')
    if(!old||row.stamp>old.stamp||(row.stamp===old.stamp&&!old.synced)){
      book[id]=row
      updated=true
    }
  }
  if(updated){
    if(!write(key+vocabSuffix,book))throw Error('Storage full')
    window.dispatchEvent(new Event(vocabEvent))
  }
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
        if(!disposed){
          setFailed(true)
          clearTimeout(timer)
          timer=window.setTimeout(run,60000)
        }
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
