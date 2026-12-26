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
import { theoryRules as rules } from '../rules'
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
  useEffect(() => {
    if (focus) document.getElementById('rule-' + focus)?.scrollIntoView({ block: 'start' })
  }, [focus])
  if(task==='pronouns')return <>
    <TaskFilters theory mode={task} tag="" counts={counts} change={pick}/>
    <PronounGuide practice={()=>start('pronouns','')}/>
  </>
  return (
    <>
      <TaskFilters theory mode={task} tag={tag} counts={counts} change={(next, rule) => {
        setTag(rule)
        pick(next)
      }} />
      <div className="stack theory-body">
        <section className="guide">
          <h2>{titles[task]}</h2>
          <p>{guide[task]}</p>
        </section>
        <StudyNotes task={task}/>
        {task === 5 && <PairGuide tag={tag} start={start} />}
        {task === 4 && <StressDictionary tag={tag} start={start} />}
        {task === 18 && (!tag || tag === 'intro' || tag === 'false') && <IntroDictionary />}
        <Workshop task={task} />
        {rules
          .filter((r) => r.task === task && (!tag || r.id === tag))
          .map((r) => (
            <article key={r.id} id={'rule-' + r.id} className="sheet block rule">
              <h3>{r.title}</h3>
              <p>{r.summary}</p>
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
                  <div className="illustration">{example}</div>
                </details>
              ))}
              <div className="rule-foot">
                <small>{r.source}</small>
                <button className="link" onClick={() => start(task, r.id)}>
                  <PencilLine />
                  Потренировать это правило
                </button>
              </div>
            </article>
          ))}
        {task === 7 && <small>Основа теории — <a className="link" href="https://doc.fipi.ru/ege/analiticheskie-i-metodicheskie-materialy/2026/ru_mr_2026.pdf#page=15" target="_blank" rel="noreferrer">методические рекомендации ФИПИ, с. 15–16</a>. Задания и ключи взяты из подборки «РЕШУ ЕГЭ».</small>}
        {task === 6 && <small>Теория по <a className="link" href="https://doc.fipi.ru/ege/analiticheskie-i-metodicheskie-materialy/2026/ru_mr_2026.pdf" target="_blank" rel="noreferrer">методическим рекомендациям ФИПИ</a>. В тренажёре представлены оба типа задания из подборки «РЕШУ ЕГЭ».</small>}
        {task in paperGuide && <small>Задания и ключи из подборок «РЕШУ ЕГЭ». Пояснения и примеры подготовлены для тренировки. <a className="link" href="https://fipi.ru/navigator-podgotovki/navigator-ege#ru" target="_blank" rel="noreferrer">Навигатор ФИПИ</a></small>}
        {task >= 16 && task <= 21 && <small>
          Основа разбора — <a className="link" href="https://doc.fipi.ru/navigator-podgotovki/navigator-ege/2026/ru-6-punktuacija.pdf#page=2" target="_blank" rel="noreferrer">Навигатор ФИПИ, с. 2–5</a> и материалы КИМ. В раскрывающихся блоках даны учебные иллюстрации правил, включая преобразованные примеры. Они не входят в банк заданий.
        </small>}
      </div>
    </>
  )
}
