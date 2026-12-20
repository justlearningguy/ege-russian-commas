import { ChevronDown, Flame } from 'lucide-react'
import type { Mode, Task } from '../engine/model'
import type { coverage } from '../engine/training'
import { paronymGroups } from '../engine/paronyms'
import { stressGroups } from '../engine/stress'
import { rules } from '../rules'

export type Counts = ReturnType<typeof coverage>
type Option = { value: string; label: string }

function Dropdown({ label, value, options, change }: {
  label: string
  value: string
  options: Option[]
  change: (value: string) => void
}) {
  return (
    <label className="task-dropdown">
      <span aria-hidden="true">{options.find(item => item.value === value)?.label}</span>
      <ChevronDown aria-hidden="true" />
      <select aria-label={label} value={value} onChange={e => change(e.currentTarget.value)}>
        {options.map(item => <option value={item.value} key={item.value}>{item.label}</option>)}
      </select>
    </label>
  )
}

type Props = { counts: Counts; tag: string } & (
  | { theory: true; mode: Task; change: (task: Task, tag: string) => void }
  | { theory?: false; today: number; openStats: () => void; mode: Mode; change: (mode: Mode, tag: string) => void }
)

export function TaskFilters(props: Props) {
  const { counts, mode, tag } = props
  const options = counts.map(({task, solved, total}) => ({
    value: String(task), label: '№' + task + ' · ' + solved + '/' + total,
  }))
  if (!props.theory) {
    const errors = counts.reduce((n, task) => n + task.errors, 0)
    options.unshift({value:'auto', label:'Авто'})
    options.push({value:'mix', label:'Микс ЕГЭ'}, {value:'mistakes', label:'Ошибки · ' + errors})
    if (mode === 'saved') options.push({value:'saved', label:'Закладки'})
    if (mode === 'import') options.push({value:'import', label:'Загруженные задания'})
  }
  return (
    <div className="task-filters">
      <Dropdown label={props.theory ? 'Номер задания' : 'Режим тренировки'} value={String(mode)}
        options={options} change={value => {
          const task = counts.find(t => String(t.task) === value)?.task
          if (task) props.change(task, '')
          else if (!props.theory && (value === 'auto' || value === 'mix' || value === 'mistakes'))
            props.change(value, '')
        }} />
      {typeof mode === 'number' && (
        <Dropdown label={mode<=5?'Часть речи':'Фильтр по правилу'} value={tag}
          options={[{value:'',label:mode <= 5 ? 'Все части речи' : 'Все правила'}, ...(mode === 4 ? stressGroups : mode === 5 ? paronymGroups : rules).filter(r => r.task === mode)
            .map(r => ({value:r.id, label:r.title}))]}
          change={value => props.change(mode, value)} />
      )}
      {!props.theory && <button className="daily-count" onClick={props.openStats}
        aria-label={'Выполнено сегодня — ' + props.today + '. Открыть профиль'} title="Выполнено сегодня">
        <Flame key={props.today} className={props.today ? 'lit' : ''} />{props.today}
      </button>}
    </div>
  )
}
