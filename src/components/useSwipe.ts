import { useRef, type HTMLAttributes } from 'react'
import { isSkipGesture } from '../engine/swipe'

export function useSwipe(enabled:boolean, skip:()=>void): HTMLAttributes<HTMLElement> {
  const origin = useRef<{id:number; x:number; y:number} | undefined>(undefined)
  const blockClick = useRef(false)
  function reset(el:HTMLElement) {
    origin.current = undefined
    el.style.removeProperty('--shift')
    el.classList.remove('dragging','swipe-ready')
  }
  return {
    onPointerDown(e) {
      blockClick.current = false
      reset(e.currentTarget)
      if (!enabled || !e.isPrimary || e.button !== 0 ||
          (e.target as Element).closest('.q-tools,.actions,.feedback,.hint,a')) return
      origin.current = {id:e.pointerId,x:e.clientX,y:e.clientY}
    },
    onPointerMove(e) {
      const start = origin.current
      if (!start || start.id !== e.pointerId) return
      const el = e.currentTarget
      const dx = e.clientX-start.x, dy = e.clientY-start.y
      if (!enabled || (Math.abs(dy)>12 && Math.abs(dy)>Math.abs(dx))) return reset(el)
      if (dx > -10 && !blockClick.current) return
      if (!blockClick.current) el.setPointerCapture(e.pointerId)
      blockClick.current = true
      el.classList.add('dragging')
      el.classList.toggle('swipe-ready',isSkipGesture(dx,dy,el.clientWidth))
      el.style.setProperty('--shift',Math.max(-105, Math.min(0,dx*.65))+'px')
    },
    onPointerCancel(e) { reset(e.currentTarget) },
    onPointerUp(e) {
      const start = origin.current
      reset(e.currentTarget)
      if (!enabled || !start || start.id !== e.pointerId) return
      if (isSkipGesture(e.clientX-start.x,e.clientY-start.y,e.currentTarget.clientWidth)) {
        blockClick.current = true
        skip()
      }
    },
    onClickCapture(e) {
      if (blockClick.current && e.detail > 0) {
        e.preventDefault()
        e.stopPropagation()
      }
      blockClick.current = false
    },
  }
}
