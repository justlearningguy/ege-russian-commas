import {StudyNotes} from './StudyNotes'
import { PronounGuide } from './PronounGuide'
import { Workshop } from './Workshop'
import { paperGuide } from '../rules/reshu'
import { TaskFilters, type Counts } from './TaskFilters'
import { PairGuide } from './Paronyms'
import { StressDictionary } from './Stress'
import { IntroDictionary } from './IntroDictionary'
import { useEffect, useState } from 'react'
import { Check, X, PencilLine } from 'lucide-react'
import { type Task, titles } from '../engine/model'
import { details } from '../rules/details'
import type { Rule } from '../rules'
import { ruleSections } from '../rules/sections'
// Emphasise the words around the changed punctuation in both versions.
function Example({text, other}: {text:string; other:string}) {
  const words = text.split(' '), reference = other.split(' ')
  const changed = words.findIndex((word,i) => word !== reference[i])
  if (changed < 0 || words.length !== reference.length || words[0].replaceAll(',','') !== reference[0].replaceAll(',','')) return <>{text}</>
  const start = Math.max(0, changed-1)
  const end = Math.min(words.length, words.findLastIndex((word,i) => word !== reference[i])+2)
  return <>{start > 0 && words.slice(0,start).join(' ')+' '}
    <strong>{words.slice(start,end).join(' ')}</strong>
    {end < words.length && ' '+words.slice(end).join(' ')}</>
}
const guide = {
  ...paperGuide,
  7: 'Проверьте все пять строк. Определите часть речи выделенного слова и нужную по смыслу форму. Исправьте только ошибочный фрагмент. В ответ запишите исправление без номера строки.',
  6: 'Сначала прочитайте условие. Если нужно исключить лишнее, выпишите удаляемое слово или сочетание в той форме, в которой оно дано в предложении. Если требуется замена, запишите новое слово в нужной форме. Прочитайте исправленное предложение целиком и проверьте смысл.',
  5: 'Паронимы — близкие по звучанию слова с разными значениями. Найдите слово, которое не сочетается с соседними, и замените его. Сохраните нужную грамматическую форму.',
  4: 'Заглавная гласная показывает основное ударение. Сравнивайте формы одного слова и обращайте внимание на значение.',
  16: 'В КИМ выберите все предложения, где требуется ровно одна запятая. Сначала посчитайте основы, затем проверьте союзы внутри каждой части.',
  17: 'Найдите определяемое слово или главное действие. Установите границы оборота вместе со всеми зависимыми словами.',
  18: 'Прочитайте предложение без предполагаемой вводной конструкции. Проверьте, можно ли задать к ней вопрос и влияет ли она на грамматическую основу.',
  19: 'Найдите главную часть. Задайте вопрос к каждой придаточной и отметьте, где она начинается и заканчивается.',
  20: 'Разделите предложение на крупные смысловые блоки. Определите, как соединены части внутри каждого блока и как связаны сами блоки.',
  21: 'Найдите один и тот же знак в разных предложениях. Для каждого употребления назовите правило, затем выберите все номера с общим основанием.',
}
function RuleContent({r, practice}: {r: Rule; practice: () => void}) {
  const task = r.task
  return <>
    <p className="principle">{r.summary}</p>
    <div className="pair">
      <div>
        <b>
          <Check />
          Верно
        </b>
        <Example text={r.good} other={r.bad} />
      </div>
      <div>
        <b>
          <X />
          Частая ошибка
        </b>
        <Example text={r.bad} other={r.good} />
      </div>
    </div>
    {details[r.id]?.map(([title, note, example]) => (
      <details className="nuance" key={title}>
        <summary>{title}</summary>
        <p>{note}</p>
        <blockquote className="illustration">{example}</blockquote>
      </details>
    ))}
    <div className="rule-foot">
      {task>=16&&task<=21&&<small>{r.source}</small>}
      <button className="link" onClick={practice}>
        <PencilLine />
        Потренироваться
      </button>
    </div>
  </>
}

type Section = 'Правила' | 'Словарь' | 'Разборы' | 'Конспекты'

export function Theory({
  task,
  counts,
  pick,
  focus,
  start,
}: {
  task: Task | 'pronouns'
  counts: Counts
  pick: (n: Task | 'pronouns') => void
  focus: string
  start: (t: Task | 'pronouns', tag: string) => void
}) {
  const [tag, setTag] = useState(focus)
  const primary = task === 4 || task === 5 ? 'Словарь' : 'Правила'
  const [section, setSection] = useState<Section>(primary)
  useEffect(() => {
    if (focus) window.scrollTo({ top: 0, behavior: 'instant' })
  }, [focus])
  if (task === 'pronouns') return <>
    <TaskFilters theory mode={task} tag="" counts={counts} change={pick}/>
    <PronounGuide practice={()=>start('pronouns','')}/>
  </>

  const sections: Section[] = [primary, 'Разборы']
  if (task === 18) sections.push('Словарь')
  sections.push('Конспекты')
  const groups = ruleSections(task, tag)
  const single = groups.length === 1 && groups[0].rules.length === 1
  return <>
    <TaskFilters theory mode={task} tag={tag} counts={counts}
      hideFilter={section !== primary || (single && !tag)}
      change={(next, rule) => {
        setTag(rule)
        pick(next)
        window.scrollTo({top:0,behavior:'instant'})
      }} />
    <div className="stack theory-body">
      <section className="guide">
        <h2>{titles[task]}</h2>
        <p>{guide[task]}</p>
      </section>
      <div className="stack theory-content">
        <div className="theory-sections" role="group" aria-label="Материалы задания">
          {sections.map(name => <button key={name} aria-pressed={section === name}
            onClick={() => setSection(name)}>{name}</button>)}
        </div>
        {groups.map(({title, rules}) =>
          <section hidden={section !== 'Правила'} className="sheet block rule theory-rules" key={title || tag}>
            {title && <h3>{title}</h3>}
            {rules.map(r => {
              const content = <RuleContent r={r} practice={() => start(task, r.id)} />
              return single
                ? <article id={'rule-' + r.id} key={r.id}><h3>{r.title}</h3>{content}</article>
                : <details className="rule-entry" id={'rule-' + r.id} key={r.id}>
                    <summary>{r.title}</summary>{content}
                  </details>
            })}
          </section>
        )}
        {sections.includes('Словарь') && <div hidden={section !== 'Словарь'}>
          {task === 5 && <PairGuide tag={tag} start={start} />}
          {task === 4 && <StressDictionary tag={tag} start={start} />}
          {task === 18 && <IntroDictionary />}
        </div>}
        <div hidden={section !== 'Разборы'}><Workshop task={task} /></div>
        <div hidden={section !== 'Конспекты'}><StudyNotes task={task} /></div>
        {section === 'Разборы' && (task === 6 || task === 7) &&
          <small><a className="link" href={'https://doc.fipi.ru/ege/analiticheskie-i-metodicheskie-materialy/2026/ru_mr_2026.pdf'+(task===7?'#page=15':'')} target="_blank" rel="noreferrer">Методические рекомендации ФИПИ</a></small>}
      </div>
    </div>
  </>
}
