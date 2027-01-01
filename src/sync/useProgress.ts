import { useCallback, useEffect, useRef, useState } from 'react'
import { scheduleProgress } from './progressSchedule'
import { progressRemote } from '../auth/telegramAuth'
import type { Progress } from '../engine/model'
import { accountKey, loadReplica, storeReplica } from './local'
import { dirty, rebase, synchronize, type Replica } from './replica'

export function useProgress(userId?:string) {
  const [data,setData] = useState(() => loadReplica(userId))
  const current = useRef(data)
  const [remoteUpdate,setRemoteUpdate] = useState(0)
  const [syncedAt,setSyncedAt]=useState<number|null>(null)
  const [synced,setSynced]=useState(false)
  const [ready,setReady] = useState(!userId)
  const [status,setStatus] = useState(userId ? 'Проверяем изменения…' : 'Локальная разработка')
  const [warning,warn] = useState('')
  const running = useRef<Promise<void> | null>(null)
  const active = useRef(true)
  // A restored database can reuse an old revision number. Verify the full
  // snapshot at startup and after failures, then resume incremental polls.
  const verify = useRef(true)
  const schedule = useRef<ReturnType<typeof scheduleProgress> | undefined>(undefined)
  const apply = useCallback((next:Replica) => {
    current.current = next
    setData(next)
    const ok = storeReplica(userId,next)
    warn(ok ? '' : 'Браузер не смог сохранить прогресс. Скачайте JSON в настройках.')
    if (userId && dirty(next)) setStatus('Ожидает синхронизации')
  },[userId])

  const sync = useCallback((background=false):Promise<void> => {
    if (!userId) return Promise.resolve()
    if (running.current) return running.current
    const before = current.current
    if (!background || dirty(before)) setStatus('Синхронизация…')
    const full = verify.current || !background
    verify.current = false
    running.current = synchronize(before,progressRemote(userId),full).then(result => {
      if (!active.current) return
      if (current.current.base.rev !== before.base.rev && current.current.base.rev > result.base.rev) return
      const next = rebase(before,current.current,result)
      if (next !== current.current) {
        if (next.history.length > current.current.history.length ||
          JSON.stringify(current.current.saved) !== JSON.stringify(next.saved) ||
          JSON.stringify(current.current.skips) !== JSON.stringify(next.skips)) setRemoteUpdate(n=>n+1)
        apply(next)
      }
      if(!dirty(next))setSyncedAt(Date.now())
      setSynced(true)
      setStatus(dirty(next) ? 'Ожидает синхронизации' :
        'Синхронизировано в ' + new Date().toLocaleTimeString('ru',{hour:'2-digit',minute:'2-digit'}))
    }).catch(error => {
      if (!active.current) return
      verify.current = true
      setStatus(error?.code === 'PGRST202' ? 'Синхронизация ещё не настроена в Supabase' :
        'Не удалось синхронизировать. Повторим автоматически.')
    }).finally(() => {
      running.current = null
      if (active.current) setReady(true)
    })
    return running.current
  },[userId,apply])

  useEffect(() => {
    if (!userId) return
    active.current = true
    const plan = scheduleProgress({
      sync:async()=>{
        const previous=running.current
        await sync(true)
        // A manual sync may have started before a debounced local edit.
        if(previous && active.current && navigator.onLine && dirty(current.current))await sync(true)
      },
      dirty:()=>dirty(current.current),
      visible:()=>!document.hidden,
      online:()=>navigator.onLine,
    })
    schedule.current=plan
    const {refresh,flush}=plan
    const reconnect=()=>{verify.current=true;refresh()}
    const resume=(event:PageTransitionEvent)=>{if(event.persisted)refresh()}
    const fromTab = (e:StorageEvent) => {
      if (e.key !== accountKey(userId) || !e.newValue) return
      const next = loadReplica(userId)
      // A simultaneous write from another tab must not discard unsent answers.
      const pending = current.current
      const combined = rebase(next,pending,next)
      if (combined.history.length > next.history.length) {
        apply({...next,history:combined.history,base:combined.base})
        plan.changed()
      } else {
        current.current = next
        setData(next)
      }
      if (pending.history.length < current.current.history.length ||
          JSON.stringify(pending.saved)!==JSON.stringify(current.current.saved) ||
          JSON.stringify(pending.skips)!==JSON.stringify(current.current.skips)) setRemoteUpdate(n=>n+1)
    }
    refresh()
    const fallback = setTimeout(() => setReady(true),3500)
    window.addEventListener('storage',fromTab)
    window.addEventListener('online',reconnect)
    window.addEventListener('offline',refresh)
    window.addEventListener('pageshow',resume)
    window.addEventListener('pagehide',flush)
    document.addEventListener('visibilitychange',refresh)
    return () => {
      active.current = false
      clearTimeout(fallback)
      plan.stop()
      schedule.current=undefined
      window.removeEventListener('storage',fromTab)
      window.removeEventListener('online',reconnect)
      window.removeEventListener('offline',refresh)
      window.removeEventListener('pageshow',resume)
      window.removeEventListener('pagehide',flush)
      document.removeEventListener('visibilitychange',refresh)
    }
  },[sync,userId,apply])

  const commit = (p:Progress, skips = current.current.skips) => {
    const old = current.current
    if (old !== data) {
      apply(rebase(data,{...data,history:p.history,saved:p.saved,skips},old))
      schedule.current?.changed()
      return
    }
    // An import can insert events before the confirmed prefix. Re-read it on the next pass.
    const reorder = old.history !== p.history && old.history.some((a,i)=>p.history[i]?.uid !== a.uid)
    const next = {history:p.history,saved:p.saved,skips,
      base:reorder ? {...old.base,rev:0,total:0} : old.base}
    apply(next)
    schedule.current?.changed()
  }
  const flush = async () => {
    if (running.current) await running.current
    if (dirty(current.current)) await sync()
  }
  return {data,ready,synced,syncedAt,status,warning,commit,sync:()=>sync(),flush,remoteUpdate}
}
