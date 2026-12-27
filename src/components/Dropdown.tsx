import { useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ChevronDown, Check } from 'lucide-react'

export function Dropdown({ label, value, options, change }: {
  label: string
  value: string
  options: {value:string; label:string}[]
  change: (value: string) => void
}) {
  const numbers=options.some(o=>o.value==='26')&&options.some(o=>o.value==='1')
  const id = useId()
  const trigger = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const [cursor, setCursor] = useState<number | null>(null)
  const open = cursor !== null
  const selected = Math.max(0, options.findIndex(item => item.value === value))
  const choose = (index:number) => {
    setCursor(null)
    trigger.current?.focus({preventScroll:true})
    if (options[index].value !== value) change(options[index].value)
  }

  useLayoutEffect(() => {
    if (!open) return
    const button = trigger.current!, list = menu.current!
    const position = () => {
      const r = button.getBoundingClientRect()
      const width = Math.min(document.documentElement.clientWidth - 20, Math.max(300, r.width))
      const below = innerHeight - r.bottom
      const up = below < 240 && r.top > below
      list.style.setProperty('--room',Math.max(0,(up?r.top:below)-16)+'px')
      Object.assign(list.style, {
        width: width + 'px',
        left: Math.max(10, Math.min(r.left, document.documentElement.clientWidth - width - 10)) + 'px',
        top: up ? 'auto' : r.bottom + 6 + 'px',
        bottom: up ? innerHeight - r.top + 6 + 'px' : 'auto',
        maxHeight: Math.min(412, (up ? r.top : below) - 16) + 'px',
      })
    }
    const outside = (event:Event) => {
      const node = event.target as Node
      if (!button.contains(node) && !list.contains(node)) setCursor(null)
    }
    position()
    window.addEventListener('resize',position)
    window.addEventListener('scroll',position)
    document.addEventListener('pointerdown',outside)
    document.addEventListener('focusin',outside)
    return () => {
      window.removeEventListener('resize',position)
      window.removeEventListener('scroll',position)
      document.removeEventListener('pointerdown',outside)
      document.removeEventListener('focusin',outside)
    }
  },[open])
  useLayoutEffect(() => {
    if (cursor !== null) menu.current?.children[cursor]?.scrollIntoView({block:'nearest'})
  },[cursor])

  return <>
    <button ref={trigger} type="button" role="combobox" className="task-dropdown"
      aria-label={label} aria-expanded={open} aria-controls={open ? id : undefined}
      aria-activedescendant={open ? id + cursor : undefined}
      onClick={() => setCursor(open ? null : selected)}
      onKeyDown={e => {
        if (e.key==='Enter' && e.repeat) { e.preventDefault(); e.stopPropagation(); return }
        e.stopPropagation()
        if (e.key === 'Tab') { setCursor(null); return }
        if (e.key === 'Escape') setCursor(null)
        else if (e.key === 'Enter' || e.key === ' ') open ? choose(cursor) : setCursor(selected)
        else if (e.key === 'ArrowDown') setCursor(open ? Math.min(options.length-1,cursor+1) : selected)
        else if (e.key === 'ArrowUp') setCursor(open ? Math.max(0,cursor-1) : selected)
        else if (e.key === 'Home') setCursor(0)
        else if (e.key === 'End') setCursor(options.length-1)
        else return
        e.preventDefault()
      }}>
      <span>{value==='mini'?'Мини':options[selected].label}</span><ChevronDown aria-hidden="true" />
    </button>
    {open && createPortal(<div className={'filter-menu'+(numbers?' mode-grid':'')} id={id} ref={menu} role="listbox" aria-label={label}>
      {options.map((item,i) => <div role="option" data-number={numbers&&/^\d+$/.test(item.value)} id={id+i} key={item.value}
        aria-selected={i === selected} className={cursor === i ? 'current' : ''}
        onClick={() => choose(i)}>
        <span>{numbers?item.label.split(' · ')[0]:item.label}</span>{numbers&&item.label.includes(' · ')&&<small>{item.label.split(' · ')[1]}</small>}{selected === i && <Check aria-hidden="true" />}
      </div>)}
    </div>,document.body)}
  </>
}
