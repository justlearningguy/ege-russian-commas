import {useLayoutEffect,useState} from 'react'
import {Timer} from 'lucide-react'
import {remaining} from '../engine/pacing'
import './pacing.css'

// The trainer owns the active clock (including restored elapsed time). The
// timeout only paints the countdown, never submits or advances the card.
export function useCountdown(minimum:number,running:boolean,serial:number,activeTime:()=>number){
  const [left,setLeft]=useState(0)
  useLayoutEffect(()=>{
    if(!running || !minimum){
      setLeft(0)
      return
    }
    let timer:number
    const tick=()=>{
      const ms=activeTime()
      const next=remaining(minimum,ms)
      setLeft(next)
      if(next>0)timer=window.setTimeout(tick,1000-(ms%1000))
    }
    tick()
    return ()=>window.clearTimeout(timer)
  },[minimum,running,serial])
  return left
}

export function Countdown({left}:{left:number}){
  return left>0 ? <div className="pace-wait" role="timer">
    <Timer aria-hidden="true" size={16}/>До проверки ещё {left} с
  </div> : null
}
