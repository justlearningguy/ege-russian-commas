import { useEffect } from 'react'
import { Check, X, PencilLine } from 'lucide-react'
import { TASKS, type Task, titles } from '../engine/model'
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
          Примеры взяты из материалов ФИПИ. Ошибочные варианты показывают, что изменится при неверном выборе
          знака или номера.
        </small>
      </div>
    </>
  )
}
