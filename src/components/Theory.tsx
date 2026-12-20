import { IntroDictionary } from './IntroDictionary'
import { useEffect } from 'react'
import { Check, X, PencilLine } from 'lucide-react'
import { TASKS, type Task, titles } from '../engine/model'
import { details } from '../rules/details'
import { rules } from '../rules'
const guide = {
  16: 'В КИМ выберите все предложения, где требуется ровно одна запятая. Сначала посчитайте основы, затем проверьте союзы внутри каждой части.',
  17: 'Найдите определяемое слово или главное действие. Установите границы оборота вместе со всеми зависимыми словами.',
  18: 'Прочитайте предложение без предполагаемой вводной конструкции. Проверьте, можно ли задать к ней вопрос и влияет ли она на грамматическую основу.',
  19: 'Найдите главную часть. Задайте вопрос к каждой придаточной и отметьте, где она начинается и заканчивается.',
  20: 'Разделите предложение на крупные смысловые блоки. Определите, как соединены части внутри каждого блока и как связаны сами блоки.',
  21: 'Найдите один и тот же знак в разных предложениях. Для каждого употребления назовите правило, затем выберите все номера с общим основанием.',
}
export function Theory({
  task,
  pick,
  focus,
  start,
}: {
  task: Task
  pick: (n: Task) => void
  focus: string
  start: (t: Task, tag: string) => void
}) {
  useEffect(() => {
    if (focus) document.getElementById('rule-' + focus)?.scrollIntoView({ block: 'start' })
  }, [focus])
  return (
    <>
      <div className="toolbar">
        <div className="numbers">
          {TASKS.map((n) => (
            <button key={n} className="chip" aria-pressed={n === task} onClick={() => pick(n)}>
              №{n}
            </button>
          ))}
        </div>
      </div>
      <div className="stack">
        <section className="guide">
          <h2>{titles[task]}</h2>
          <p>{guide[task]}</p>
        </section>
        {task === 18 && <IntroDictionary />}
        {rules
          .filter((r) => r.task === task)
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
                  {r.good}
                </div>
                <div>
                  <b>
                    <X />
                    Частая ошибка
                  </b>
                  {r.bad}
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
        <small>
          Основа разбора — <a className="link" href="https://doc.fipi.ru/navigator-podgotovki/navigator-ege/2026/ru-6-punktuacija.pdf#page=2" target="_blank" rel="noreferrer">Навигатор ФИПИ, с. 2–5</a> и материалы КИМ. В раскрывающихся блоках даны учебные иллюстрации правил, включая преобразованные примеры. Они не входят в банк заданий.
        </small>
      </div>
    </>
  )
}
