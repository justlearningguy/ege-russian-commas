import {useState,useSyncExternalStore} from 'react'
import {Download} from 'lucide-react'
import {availablePrompt,install,subscribe} from '../install'

export function InstallApp(){
  const prompt=useSyncExternalStore(subscribe,availablePrompt)
  const [failed,setFailed]=useState(false)
  const ios=/iPad|iPhone|iPod/.test(navigator.userAgent)||
    (navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1)
  if(matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & {standalone?:boolean}).standalone)return null
  if(!prompt&&!ios)return null
  return prompt?<button className="setting" onClick={()=>install().catch(()=>setFailed(true))}>
    <Download/><span>Установить RusEGE{failed&&<small role="alert">Попробуйте установку через меню браузера.</small>}</span>
  </button>:<div className="setting"><Download/><span>Установить RusEGE
    <small>В Safari нажмите «Поделиться» → «На экран Домой» → «Добавить».</small>
  </span></div>
}
