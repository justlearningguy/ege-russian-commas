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
      <p>{text}</p>
      {links.map(([id,label])=><a key={id} href={'https://3.shkolkovo.online/theory/'+id+'?SubjectId=2'}
        target="_blank" rel="noopener noreferrer">Школково · {label} ↗</a>)}
    </details>)
}

export function StudyNotes({task}:{task:Task}){
  const [query,setQuery]=useState('')
  const words=normalize(query.trim()).split(/\s+/)
  const searching=!!query.trim()
  const items=articles.filter(row=>searching?words.every(w=>row.search.includes(w)):row.section===task)
  return <details className="sheet block rule dictionary study-notes">
    <summary>Конспекты и примеры · №{task}</summary>
    <input type="search" value={query} onChange={e=>setQuery(e.target.value)}
      placeholder="Поиск по всем конспектам" aria-label="Поиск по всем конспектам"/>
    <small role="status">{searching?'Найдено — '+items.length:
      task===2?'К теме №2 подобраны материалы Школково по лексике.':'Краткие пояснения со ссылками на материалы Школково.'}</small>
    <Notes items={items} numbered={searching}/>
    {!searching&&[27,28].map(n=><details className="nuance" key={n}>
      <summary>{n===27?'№27 · Сочинение ЕГЭ':'Итоговое сочинение · аргументы'}</summary>
      <Notes items={articles.filter(row=>row.section===n)}/>
    </details>)}
  </details>
}
