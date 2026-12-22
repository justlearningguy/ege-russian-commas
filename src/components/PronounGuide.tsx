import { useState } from 'react'
import { PencilLine } from 'lucide-react'
import { searchPronouns } from '../rules/pronouns'

export function PronounGuide({practice}:{practice:()=>void}){
  const [query,setQuery]=useState('')
  const groups=searchPronouns(query)
  return <div className="stack theory-body">
    <section className="guide">
      <h2>Разряды местоимений</h2>
      <p>Местоимение указывает на предмет, признак или количество, не называя их. Чтобы определить разряд, посмотрите, какую роль слово играет в предложении.</p>
      <button className="link" onClick={practice}><PencilLine/>Потренировать разряды</button>
    </section>
    <section className="sheet block dictionary rule">
      <h3>Девять разрядов</h3>
      <input type="search" aria-label="Найти местоимение или разряд" placeholder="Например, его, кто, свой" value={query} onChange={e=>setQuery(e.target.value)}/>
      <small role="status">{!query.trim()?'Откройте разряд, чтобы прочитать правило и пример.':groups.length?'Найдено разрядов — '+groups.length:'Совпадений нет. Попробуйте начальную форму.'}</small>
      {groups.map(({title,list,rule,example,usage})=>{
        const [before,word,after]=(usage||example).split(/[\[\]]/)
        const content=<><p>{rule}</p><div className="illustration">{before}<b>{word}</b>{after}</div></>
        return <div key={title} className="matches">
          {query.trim()?<><b>{title}</b><p className="terms">{list.join(' · ')}</p>{content}</>:<>
            <details className="nuance"><summary>{title}</summary>{content}</details>
            <p className="terms">{list.join(' · ')}</p></>}
        </div>
      })}
      <small>Разряды и основные формы — <a className="link" href="https://doc.fipi.ru/navigator-podgotovki/navigator-ege/2026/ru-3-grammatika-morfologija.pdf#page=2" target="_blank" rel="noreferrer">Навигатор ФИПИ, с. 2</a>. В поиске также есть формы из тренажёра.</small>
    </section>
  </div>
}
