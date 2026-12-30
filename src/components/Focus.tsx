import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { EyeOff } from 'lucide-react'
import { quietUntil, focusDrops } from '../engine/focus'
import type { Attempt } from '../engine/model'
import { read, write } from '../engine/storage'
import './focus.css'

interface Props {
  storage:string
  history:Attempt[]
}
interface FocusState extends Props {
  until:number
  quiet:boolean
  start:()=>void
  drops:ReturnType<typeof focusDrops>
}
const Focus = createContext<FocusState | null>(null)
export function useFocus() {
  const state=useContext(Focus)
  if(!state) throw Error('Нужен FocusProvider')
  return state
}

export function FocusProvider({storage,history,children}:Props & {children:ReactNode}) {
  const key=storage+'.quietUntil'
  const [unsaved,setUnsaved]=useState(false)
  const [until,setUntil]=useState(()=>quietUntil(read(key,0),Date.now()))
  const drops=useMemo(()=>focusDrops(history),[history])
  useEffect(()=>{
    // A sleeping tab may have missed its timer, or the mode may have
    // been activated in another tab while this one was suspended.
    const refresh=()=>{
      const now=Date.now()
      const saved=quietUntil(read(key,0),now)
      setUntil(previous=>Math.max(quietUntil(previous,now),saved))
    }
    const changed=(event:StorageEvent)=>{if(event.key===key)refresh()}
    const handle=until ? window.setTimeout(refresh,Math.max(0,until-Date.now())+20) : undefined
    window.addEventListener('storage',changed)
    window.addEventListener('pageshow',refresh)
    document.addEventListener('visibilitychange',refresh)
    return ()=>{
      window.clearTimeout(handle)
      window.removeEventListener('storage',changed)
      window.removeEventListener('pageshow',refresh)
      document.removeEventListener('visibilitychange',refresh)
    }
  },[key,until])
  function start() {
    const end=quietUntil(read(key,0),Date.now(),true)
    setUnsaved(!write(key,end))
    setUntil(end)
  }
  return <Focus.Provider value={{storage,history,until,quiet:!!until,start,drops}}>
    {unsaved&&!!until&&<p role="alert">Скрыли статистику до перезагрузки. Не удалось сохранить таймер на устройстве.</p>}
    {children}
  </Focus.Provider>
}

export function StatsVisible({children,fallback=null}:{children:ReactNode;fallback?:ReactNode}) {
  return useFocus().quiet ? fallback : children
}

export function QuietButton() {
  const {quiet,start}=useFocus()
  const title="Скрыть статистику и серии на 30 минут без досрочной отмены"
  if(quiet)return <span className="quiet-control quiet-active" role="status" title="Статистика и серии скрыты">
    <EyeOff aria-hidden="true"/>Скрыто
  </span>
  return <button type="button" className="quiet-control" title={title} aria-label={title} onClick={start}>
    <EyeOff aria-hidden="true"/><span>Скрыть на </span>30 мин
  </button>
}

export function QuietProfile() {
  const {until}=useFocus()
  const [now,setNow]=useState(Date.now)
  useEffect(()=>{
    const tick=window.setInterval(()=>setNow(Date.now()),1000)
    return ()=>window.clearInterval(tick)
  },[])
  const seconds=Math.max(0,Math.ceil((until-now)/1000))
  return <section className="sheet block quiet-profile">
    <EyeOff aria-hidden="true"/>
    <h2>Статистика скрыта</h2>
    <p>До возвращения показателей и серий</p>
    <strong role="timer">{Math.floor(seconds/60)}:{String(seconds%60).padStart(2,'0')}</strong>
    <p>Результаты сохраняются как обычно.</p>
  </section>
}
