import { pairMeaning } from '../engine/wordNotes'
import { grammarHighlight } from '../engine/grammar'
import { useState } from 'react'
import { PencilLine } from 'lucide-react'
import type { Exercise } from '../engine/model'
import { paronymGroups, paronymPool } from '../engine/paronyms'

export function WordAnswer({item,draft,change,checked,submit}:{
  item:Exercise; draft:string; change:(value:string)=>void; checked:boolean; submit:()=>void
}) {
  return <div className="paronyms">
    {item.lexical ? <p className="lexical-text">{item.sentence}</p> : <ol>{item.choices!.map((line,i)=>
      <li key={i} className={checked && i+1===item.answers[0] ? 'target-line' : ''}>
        {line.split(item.grammar ? grammarHighlight : /([А-ЯЁ]{4,})/g).map((part,j)=>j%2 ? <strong key={j}>{part}</strong> : part)}
      </li>)}</ol>}
    <label>{checked?'Ваш ответ':'Ответ'}
      <input value={draft} readOnly={checked} autoComplete="off" autoCorrect="off" spellCheck={false}
        placeholder={item.grammar ? 'Введите правильную форму' : item.lexical ? (item.lexical.replace ? 'Введите замену' : 'Что нужно убрать?') : 'Введите пароним'} maxLength={60} enterKeyHint="done"
        onChange={e=>change(e.currentTarget.value)}
        onKeyDown={e=>{
          if(e.key==='Enter' && !e.nativeEvent.isComposing && !e.repeat && draft.trim()){
            e.preventDefault()
            e.currentTarget.blur()
            submit()
          }
        }}/>
    </label>
  </div>
}

export function PairGuide({tag,start}:{tag:string;start:(n:5,tag:string)=>void}) {
  const [query,setQuery] = useState('')
  const normalize=(s:string)=>s.toLowerCase().trim().replaceAll('ё','е')
  return <section className="sheet block dictionary">
    <h3>Паронимы в контексте</h3>
    <input type="search" aria-label="Поиск по паронимам" placeholder="Найти слово" value={query}
      onChange={e=>setQuery(e.target.value)} />
    {paronymGroups.filter(g=>!tag || tag===g.id).map(g=>{
      const list=paronymPool.filter(q=>q.ruleTags.includes(g.id) &&
        normalize(q.paronym!.word+' '+q.explanation+' '+pairMeaning(q)).includes(normalize(query)))
      return <details className="nuance" key={g.id} open={!!query || !!tag}>
        <summary>{g.title} · {list.length}</summary>
        <p>{g.summary}</p>
        <button className="link" onClick={()=>start(5,g.id)}><PencilLine/>Потренироваться</button>
        {!list.length && <p>Совпадений нет</p>}
        {list.map(q=><div className="pair-sample" key={q.id}>
          <b>{q.paronym!.word.toLowerCase()} → {q.paronym!.keys[0]}</b>
          <p>{pairMeaning(q)}</p><div className="illustration">{q.explanation}</div>
        </div>)}
      </details>
    })}
  </section>
}
