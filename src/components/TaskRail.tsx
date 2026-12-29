import { BookOpen, Shuffle, RotateCcw, Bookmark } from 'lucide-react'
import { titles, type Mode, type Task } from '../engine/model'
import type { Counts } from './TaskFilters'
import { useFocus } from './Focus'

type Props = {
  counts: Counts
  mode: Mode
  theory: boolean
  choose: (mode: Mode) => void
}

export function TaskRail({ counts, mode, theory, choose }: Props) {
  const {quiet}=useFocus()
  const errors = counts.reduce((sum, item) => sum + item.errors, 0)
  const select = (next: Mode) => { if (next !== mode) choose(next) }
  const taskName = (n: Task) => '№' + n + ' ' + titles[n]
  return (
    <section className="number-picker" aria-label={theory ? 'Теория по номерам' : 'Выбор задания'}>
      <div className="practice-modes">
        {theory&&<button aria-pressed={mode==='pronouns'} onClick={()=>select('pronouns')}><BookOpen />Разряды местоимений</button>}
        {!theory && <><button aria-pressed={mode==='vocab'} onClick={()=>select('vocab')}><BookOpen />Мой словарик</button><button aria-pressed={mode==='mini'} onClick={()=>select('mini')}><BookOpen />Мини-тренировки</button><button aria-pressed={mode==='mistakes'} onClick={()=>select('mistakes')}><RotateCcw />Ошибки {!quiet&&<span>{errors}</span>}</button>
        <button aria-pressed={mode==='saved'} onClick={()=>select('saved')}><Bookmark />Из закладок</button></>}
      </div>
      <h2>Задания</h2>
      <div className="number-grid">
        {counts.map(({task,solved,total})=>{
          const label=taskName(task)+(quiet?'':' — решено '+solved+' из '+total)
          return <button key={task} title={label} aria-label={label} aria-pressed={mode===task}
            onClick={()=>select(task)}>{task}</button>
        })}
        {!theory && <button className="auto-pick" aria-pressed={mode==='auto'} onClick={()=>select('auto')}><Shuffle />Авто</button>}
      </div>
    </section>
  )
}
