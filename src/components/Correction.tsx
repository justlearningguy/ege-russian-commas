import { BookOpen, ArrowRight } from 'lucide-react'
import { feedbackNotes, followUp } from '../engine/feedback'
import type { Exercise } from '../engine/model'

export function Correction({ deck, index, selected, showTheory, practice }: {
  deck: Exercise[]
  index: number
  selected: number[]
  showTheory: (tag: string) => void
  practice?: (deck: Exercise[], target:string) => void
}) {
  return feedbackNotes(deck[index], selected).map(note => {
    const next = practice && followUp(deck, index, note.tag)
    return (
      <section className="correction" key={note.tag} aria-label={note.title}>
        <h4>{note.title}</h4>
        {note.places.map(place => <div key={place} className="correction-place">{place}</div>)}
        <p>{note.rule}</p>
        {note.example && <div className="illustration">{note.example}</div>}
        {note.tag && <div className="links">
          <button className="link" onClick={() => showTheory(note.tag)}>
            <BookOpen /> Подробнее
          </button>
          {next && practice && <button className="link" onClick={() => practice(next,note.tag)}>
            Ещё на это правило <ArrowRight />
          </button>}
        </div>}
      </section>
    )
  })
}
