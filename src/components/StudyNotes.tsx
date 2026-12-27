import {useState} from 'react'
import type {Task} from '../engine/model'
import guide from '../data/shk-guide.json'

const normalize=(s:string)=>s.toLowerCase().replaceAll('ё','е')
const articles=Object.entries(guide).flatMap(([section,entries])=>
  entries.map(({title,text,links})=>({
    section:Number(section),title,text,links,
    search:normalize([title,text,...links.map(link=>link[1])].join(' '))
  })))

function Notes({items,numbered=false}:{items:typeof articles;numbered?:boolean}){
  return items.map(({section,title,text,links})=>
    <details className="nuance" key={section+'-'+links[0][0]}>
      <summary>{numbered&&(section===28?'Итоговое · ':'№'+section+' · ')}{title}</summary>
      <div className="note-body">{text.split('\n').map((line,i)=>
        line.startsWith('> ') ? <blockquote className="illustration" key={i}>{line.slice(2)}</blockquote>
        : line.startsWith('! ') ? <p className="principle" key={i}>{line.slice(2)}</p>
        : <p key={i}>{line}</p>
      )}</div>
      {links.map(([id,label])=><a key={id} href={'https://3.shkolkovo.online/theory/'+id+'?SubjectId=2'}
        target="_blank" rel="noopener noreferrer">Школково · {label} ↗</a>)}
    </details>)
}

export function StudyNotes({task}:{task:Task}){
  const [query,setQuery]=useState('')
  const words=normalize(query.trim()).split(/\s+/)
  const searching=!!query.trim()
  const items=articles.filter(row=>searching?words.every(w=>row.search.includes(w)):row.section===task)
  return <section className="sheet block rule dictionary study-notes" aria-label="Конспекты">
    <input type="search" value={query} onChange={e=>setQuery(e.target.value)}
      placeholder="Поиск по всем конспектам" aria-label="Поиск по всем конспектам"/>
    {searching&&<small role="status">{items.length?'Найдено — '+items.length:'Ничего не найдено'}</small>}
    <Notes items={items} numbered={searching}/>
    {!searching&&<><h3>Сочинения</h3>{[27,28].map(n=><details className="nuance" key={n}>
      <summary>{n===27?'№27 · Сочинение ЕГЭ':'Итоговое сочинение'}</summary>
      <Notes items={articles.filter(row=>row.section===n)}/>
    </details>)}</>}
  </section>
}
