import { Bookmark, BookmarkMinus, Play } from 'lucide-react'
import { type Exercise, titles } from '../engine/model'

interface Props {
  items: Exercise[]
  remove: (id: string) => void
  practice: (index: number) => void
}

export function Saved({items, remove, practice}: Props) {
  if (!items.length) return (
    <section className="sheet empty">
      <Bookmark />
      <h2>Пока нет закладок</h2>
      <p>Нажмите на закладку в правом верхнем углу карточки, чтобы сохранить задание.</p>
    </section>
  )
  return (
    <div className="stack">
      <button className="primary saved-start" onClick={() => practice(0)}>
        <Play /> Решать все · {items.length}
      </button>
      <section className="sheet block saved-items">
        {items.map((q,i) => (
          <div className="saved-row" key={q.id}>
            <button className="saved-preview" onClick={() => practice(i)}>
              <b>№{q.taskNumber} · {titles[q.taskNumber]}</b>
              <span>{q.sentence ?? q.choices?.[0]}{q.stress?.context && ' ('+q.stress.context+')'}</span>
            </button>
            <button className="icon" onClick={() => remove(q.id)}
              title="Убрать из закладок" aria-label={'Убрать из закладок задание ' + (i+1)}>
              <BookmarkMinus />
            </button>
          </div>
        ))}
      </section>
    </div>
  )
}
