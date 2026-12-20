import { useState } from 'react'
import { notes, searchIntro } from '../rules/intro'

export function IntroDictionary() {
  const [query, setQuery] = useState('')
  const groups = searchIntro(query)
  const searching = !!query.trim()
  const words = groups.flatMap(g => g.words)
  return <section className="sheet block dictionary">
    <h3>Вводные слова и сочетания</h3>
    <p><strong>Вводные слова обособляются запятыми.</strong> В середине предложения — с двух сторон, в начале или конце — с одной. Проверяйте смысл слова в контексте.</p>
    <div className="illustration">Некоторым студентам, <b>видимо</b>, не пришло в голову обсудить совместные доклады, поэтому их выступления, к сожалению, не пользовались успехом.</div>
    <input type="search" value={query} onChange={e => setQuery(e.target.value)}
      placeholder="Найти слово или сочетание" aria-label="Поиск вводных слов и сочетаний" />
    <small role="status">{searching ? words.length ? 'Найдено — ' + words.length : 'В списке нет совпадений. Проверьте написание и роль слова в предложении.' : 'Откройте группу или введите часть слова'}</small>
    {groups.map(({title,words}) => {
      const content = <>
        <p className="terms">{words.join(' · ')}</p>
        {words.filter(w => notes[w]).map(w => <p className="usage" key={w}><b>«{w}»</b> {notes[w]}</p>)}
      </>
      return searching ? <div className="matches" key={title}><b>{title}</b>{content}</div>
        : <details className="nuance" key={title}><summary>{title}</summary>{content}</details>
    })}
    <small>Группы из учебной таблицы. Список показывает возможные вводные употребления.</small>
  </section>
}
