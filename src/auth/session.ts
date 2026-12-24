import type {Session} from '@supabase/supabase-js'

type Options={
  recover:()=>Promise<Session|null>
  verify:(s:Session)=>Promise<string>
  changed:(s:Session|null)=>void
  verified:(email:string,until:number)=>void
  status:(message:string)=>void
}

// One watcher per access token. Supabase may refresh it independently while
// this page is asleep. Never let an earlier request overwrite a later login.
export function watchSession(session:Session, opts:Options){
  const until=(session.expires_at??0)*1000
  const renewal=until-Math.min(45000,(session.expires_in||3600)*250)
  let stopped=false,busy=false,verified=false,failures=0
  let timer:ReturnType<typeof setTimeout>
  const schedule=(ms:number)=>{
    clearTimeout(timer)
    timer=setTimeout(run,Math.max(0,ms))
  }
  async function run(){
    if(stopped||busy)return
    busy=true
    try{
      if(Date.now()>=renewal||failures){
        const fresh=await opts.recover()
        if(stopped)return
        if(!fresh||fresh.access_token!==session.access_token){
          opts.changed(fresh)
          return
        }
        if(Date.now()>=until)throw Error('Waiting for refresh')
      }
      if(!verified){
        const email=await opts.verify(session)
        if(stopped)return
        if(Date.now()>=until){schedule(0);return}
        verified=true
        opts.verified(email,until)
      }
      failures=0
      opts.status('')
      schedule(renewal>Date.now()?renewal-Date.now():Math.min(5000,until-Date.now()))
    }catch{
      if(stopped)return
      failures++
      opts.status('Восстанавливаем соединение. Повторим проверку автоматически.')
      schedule(Math.min(30000,1000*2**Math.min(failures-1,5)))
    }finally{busy=false}
  }
  const wake=()=>{
    if(!document.hidden&&(failures||!verified||Date.now()>=renewal))void run()
  }
  window.addEventListener('online',wake)
  window.addEventListener('pageshow',wake)
  document.addEventListener('visibilitychange',wake)
  void run()
  return ()=>{
    stopped=true
    clearTimeout(timer)
    window.removeEventListener('online',wake)
    window.removeEventListener('pageshow',wake)
    document.removeEventListener('visibilitychange',wake)
  }
}
