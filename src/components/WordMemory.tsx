import type {Exercise} from '../engine/model'
import {noteRows,noteChoices,normalizeNote,updatedNotes} from '../engine/wordMemory'
import './wordMemory.css'

type Props={
  q:Exercise;notes:string[];change:(notes:string[])=>void;checked:boolean
}

export function WordMemory({q,notes,change,checked}:Props){
  const n=q.taskNumber,rows=noteRows(q)
  if(!rows.length)return null
  const values=rows.flat().map((_,i)=>normalizeNote(n,notes[i]))
  if(checked&&!values.some(Boolean))return null
  const options=noteChoices(n)
  const help=n<=12?'Впишите буквы.'+(n===10||n===11?' Если буква не нужна, поставьте «-».':'')
    :n===15?'Отметьте Н или НН в каждой позиции.':'Выберите написание каждого слова.'
  const title='Черновик по словам'
  let index=0
  const content=<>
    {!checked&&<p>{help} Итоговый ответ выберите отдельно.</p>}
    {rows.map((row,i)=>{
      const start=index
      index+=row.length
      if(checked&&!values.slice(start,index).some(Boolean))return null
      return <div className="memory-row" key={i}>
        <b>{i+1}</b>
        <div>{row.map(({prompt,word,expected},j)=>{
          const id=start+j,value=values[id]
          if(checked){
            if(!value)return null
            const correct=value===expected
            return <span key={j} className={correct?'memory-right':'memory-wrong'}>
              {correct?'✓ ':''}{word}{!correct&&<small> {value==='·'?'без буквы':value} → {expected==='·'?'без буквы':expected}</small>}
            </span>
          }
          const label=(n===15?'Позиция ':'Строка ')+(i+1)+', '+prompt
          const write=(text:string)=>change(updatedNotes(n,notes,id,text))
          if(options.length)return <label key={j}>
            {prompt.toLowerCase()}
            <select aria-label={label} value={value} onChange={e=>write(e.target.value)}>
              <option value="">—</option>
              {options.map(v=><option key={v} value={v}>{v}</option>)}
            </select>
          </label>
          const [left,right]=prompt.split(/\.{2,}/)
          return <label key={j} className="memory-gap">{left}<input
            aria-label={label} value={value==='·'?'-':value} maxLength={1} placeholder="…"
            spellCheck={false} autoCapitalize="none" autoCorrect="off" autoComplete="off"
            enterKeyHint={id===values.length-1?'done':'next'} onFocus={e=>e.currentTarget.select()}
            onKeyDown={e=>{
              if(e.key!=='Enter'||e.nativeEvent.isComposing)return
              e.preventDefault()
              const next=e.currentTarget.closest('.word-memory')?.querySelectorAll('input')[id+1]
              if(next)next.focus()
              else e.currentTarget.blur()
            }}
            onChange={e=>write(e.target.value)}
          />{right}</label>
        })}</div>
      </div>
    })}
  </>
  return <section className="word-memory" aria-label={title} onKeyDown={e=>e.stopPropagation()}>
    {!checked?<><strong>{title} · заполните все поля</strong>{content}</>:
      <details key={q.id} open>
        <summary>{title}</summary>
        {content}
      </details>}
  </section>
}
