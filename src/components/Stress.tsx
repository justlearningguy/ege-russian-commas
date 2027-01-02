import { useEffect, useRef, useState } from 'react'
import { PencilLine } from 'lucide-react'
import { stressGroups, stressPool, vowelPositions } from '../engine/stress'
import type { Exercise } from '../engine/model'

export function StressEditor({item, selected, change, checked, enabled, submit}: {
  item: Exercise; selected: number[]; change:(s:number[])=>void
  checked:boolean; enabled:boolean; submit:()=>void
}) {
  const root = useRef<HTMLDivElement>(null)
  const word = item.sentence!
  const vowels = vowelPositions(word)
  const answer = item.answers[0]
  const choose = (pos:number) => {
    if(item.round){
      if(!checked&&enabled)change(selected.includes(pos)?selected.filter(n=>n!==pos):[...selected,pos].sort())
      return
    }
    if (!checked && enabled) change(selected[0] === pos ? [] : [pos])
  }
  useEffect(()=>{
    if (!enabled) return
    function onKey(e: KeyboardEvent) {
      if (e.altKey || e.ctrlKey || e.metaKey || e.isComposing || !(e.target instanceof HTMLElement)) return
      if (e.target.closest('a,input,select,textarea,summary,[contenteditable]') ||
          (e.target.closest('button') && !root.current?.contains(e.target))) return
      if (e.key==='Enter') {
        e.preventDefault()
        if (!e.repeat) submit()
        return
      }
      if (checked) return
      if(item.round&&/^[1-5]$/.test(e.key)){
        e.preventDefault()
        if(!e.repeat)choose(Number(e.key))
        return
      }
      const buttons = Array.from(root.current!.querySelectorAll('button'))
      const i = buttons.indexOf(document.activeElement as HTMLButtonElement)
      if (e.key==='ArrowLeft' || e.key==='ArrowRight') {
        e.preventDefault()
        const dir = e.key==='ArrowRight'?1:-1
        buttons[i<0 ? (dir===1?0:buttons.length-1) : (i+dir+buttons.length)%buttons.length].focus()
      } else if (e.key==='Backspace') {
        e.preventDefault()
        change([])
      } else if (e.code==='Space' && i<0) {
        e.preventDefault()
        buttons[0].focus()
      }
    }
    window.addEventListener('keydown',onKey)
    return ()=>window.removeEventListener('keydown',onKey)
  })
  const r=item.round
  if(r)return <div className="stress-check" ref={root}>
    <div role="group" aria-label="Слова с выделенным ударением">{r.forms.map((form,i)=>{
      const n=i+1,pressed=selected.includes(n),right=item.answers.includes(n)
      const {marked,context}=stressPool.find(q=>q.id===r.words[i])!.stress!
      return <button key={n} type="button" disabled={checked} aria-pressed={pressed}
        data-missed={checked&&pressed!==right} onClick={()=>choose(n)}>
        {n}. {form}{context?' ('+context+')':''}
        {checked&&<strong>{right?' ✓':' → '+marked}</strong>}
      </button>
    })}</div>
  </div>
  return <div className="stress-editor" ref={root}>
    <div className="stress-word" style={{fontSize:`min(3.6rem, ${142/word.length}cqi)`}} role="group" aria-label={'Ударение в слове '+word}>
      {Array.from(word).map((c,i)=>{
        if (!vowels.includes(i)) return <span key={i}>{c}</span>
        const picked = selected.includes(i)
        const status = checked ? (i===answer?'correct':picked?'incorrect':'') : picked?'chosen':''
        return <button type="button" key={i} disabled={checked} aria-pressed={picked}
          className={status} aria-label={c+', слог '+(vowels.indexOf(i)+1)+(status==='correct'?', верно':status==='incorrect'?', ошибка':'')}
          onClick={()=>choose(i)}>{c}</button>
      })}
    </div>
    {item.stress?.context && <p>({item.stress.context})</p>}
  </div>
}

export function StressDictionary({tag,start}:{tag:string;start:(task:4,tag:string)=>void}) {
  const [query,setQuery]=useState('')
  const normalize=(s:string)=>s.trim().toLowerCase().replaceAll('ё','е')
  const items=stressPool.filter(q=>(!tag || q.ruleTags.includes(tag)) && normalize(q.sentence!).includes(normalize(query)))
  return <section className="sheet block dictionary">
    <h3>Орфоэпический словник</h3>
    <input type="search" placeholder="Найти слово" aria-label="Поиск по словнику" value={query} onChange={e=>setQuery(e.target.value)} />
    {!items.length && <p>Слово не найдено</p>}
    {stressGroups.map(group=>{
      const list=items.filter(q=>q.ruleTags.includes(group.id))
      if (!list.length || (tag && group.id!==tag)) return null
      return <details className="nuance" key={group.id} open={!!tag || !!query}>
        <summary>{group.title} · {list.length}</summary>
        <div className="stress-list">{list.map(q=>{
          const pos=q.answers[0], word=q.sentence!
          return <span key={q.id}>{word.slice(0,pos)}<strong>{word[pos].toUpperCase()}</strong>{word.slice(pos+1)}
            {q.stress!.context && ' ('+q.stress!.context+')'}</span>
        })}</div>
        <button className="link" onClick={()=>start(4,group.id)}><PencilLine/>Потренироваться</button>
      </details>
    })}
  </section>
}
