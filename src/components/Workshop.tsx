import type { Task } from '../engine/model'
import { navigatorLink, workshop } from '../rules/workshop'

export function Workshop({ task, compact = false }: { task: Task; compact?: boolean }) {
  const content = <>
    {workshop[task].map(([title, principle, example, reasoning]) =>
      <details key={title} className="nuance">
        <summary>{title}</summary>
        <p>{principle}</p>
        <div className="illustration">{example}</div>
        <p>{reasoning}</p>
      </details>)}
    <small>Учебные примеры · <a className="link" href={navigatorLink(task)} target="_blank" rel="noreferrer">Материалы ФИПИ по теме</a></small>
  </>
  return compact ? <details className="workshop in-review">
    <summary>Как решать №{task} · примеры</summary>{content}
  </details> : <section className="sheet block rule workshop">
    <h3>Разбор на примерах</h3>{content}
  </section>
}
