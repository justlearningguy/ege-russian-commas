interface ProgressSchedule {
  sync:()=>Promise<void>
  dirty:()=>boolean
  visible:()=>boolean
  online:()=>boolean
}

// The hook handles failed requests and keeps the local replica dirty. Only a
// new edit can trigger an immediate follow-up. Other retries wait for the poll.
export function scheduleProgress({sync,dirty,visible,online}:ProgressSchedule) {
  let timer:ReturnType<typeof setTimeout>|undefined
  let stopped=false, running=false, queued=false

  function clear() {
    clearTimeout(timer)
    timer=undefined
  }
  function poll() {
    if(!stopped && online() && visible() && timer===undefined)
      timer=setTimeout(refresh,15000)
  }
  async function run(pull:boolean) {
    clear()
    if(stopped || !online())return
    if(running){
      if(dirty())queued=true
      return
    }
    if(!pull && !dirty())return poll()
    running=true
    try{await sync()}
    finally{
      running=false
      if(queued && timer===undefined && dirty()) {
        queued=false
        void run(false)
      } else {
        queued=false
        poll()
      }
    }
  }
  function refresh(){void run(visible())}
  function flush(){void run(false)}
  function changed(){
    if(stopped || !online() || !dirty())return
    clear()
    if(!visible())return flush()
    timer=setTimeout(flush,500)
  }
  function stop(){
    stopped=true
    clear()
  }
  return {refresh,flush,changed,stop}
}
