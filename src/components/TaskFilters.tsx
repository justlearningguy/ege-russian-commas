import type { ReactNode } from 'react'
import { Dropdown } from './Dropdown'
import { QuietButton, useFocus } from './Focus'
import { Flame,Zap } from 'lucide-react'
import type { Mode, Task } from '../engine/model'
import type { coverage } from '../engine/training'
import { paronymGroups } from '../engine/paronyms'
import { stressGroups } from '../engine/stress'
import { theoryRules as rules } from '../rules'

export type Counts = ReturnType<typeof coverage>
type Props = { children?:ReactNode; light?:boolean;toggleLight?:()=>void;counts: Counts; tag: string } & (
  | { theory: true; hideFilter?:boolean; mode: Task | 'pronouns'; change: (task: Task | 'pronouns', tag: string) => void }
  | { theory?: false; today: number; practiced:boolean; openStats: () => void; mode: Mode; change: (mode: Mode, tag: string) => void }
)

export function TaskFilters(props: Props) {
  const {quiet}=useFocus()
  const { counts, mode, tag } = props
  const current = counts.find(t=>t.task===mode)
  const options = counts.map(({task, solved, total}) => ({
    value: String(task), label: '№' + task + (props.theory || quiet ? '' : ' · ' + solved + '/' + total),
  }))
  if (props.theory) options.unshift({value:'pronouns',label:'Разряды местоимений'})
  if (!props.theory) {
    const errors = counts.reduce((n, task) => n + task.errors, 0)
    options.unshift({value:'auto', label:'Авто'})
    options.splice(1,0,{value:'vocab',label:'Мой словарик'},{value:'mini',label:'Мини-тренировки'})
    options.push({value:'mistakes', label:quiet?'Ошибки':'Ошибки · ' + errors})
    options.push({value:'saved', label:'Закладки'})
    if (mode === 'import') options.push({value:'import', label:'Загруженные задания'})
  }
  return (
    <div className={props.children?"task-filters mini-filters":"task-filters"}>
      <Dropdown label={props.theory ? 'Раздел теории' : 'Режим тренировки'} value={String(mode)}
        options={options} change={value => {
          const task = counts.find(t => String(t.task) === value)?.task
          if (value==='pronouns') props.change('pronouns','')
          else if (task) props.change(task, '')
          else if (!props.theory && (value === 'vocab' || value === 'mini' || value === 'auto' || value === 'mistakes' || value === 'saved'))
            props.change(value, '')
        }} />
      <div className="desktop-only filter-current">
        {current ? <>№{current.task}{!props.theory && !quiet && <span>{current.solved}/{current.total}</span>}</>
          : options.find(o=>o.value===mode)?.label}
      </div>
      {typeof mode === 'number' && !(props.theory && props.hideFilter) && (
        <Dropdown label={mode===4||mode===5?'Часть речи':'Фильтр по правилу'} value={tag}
          options={[{value:'',label:mode === 4 || mode === 5 ? 'Все части речи' : 'Все правила'}, ...(mode === 4 ? stressGroups : mode === 5 ? paronymGroups : rules).filter(r => r.task === mode)
            .map(r => ({value:r.id, label:r.title}))]}
          change={value => props.change(mode, value)} />
      )}
      {mode==='auto'&&props.toggleLight&&<button className="short-switch icon" title="Только короткие задания"
        aria-label="Только короткие задания" aria-pressed={!!props.light} onClick={props.toggleLight}><Zap/></button>}
      {props.children}
      {!props.theory && !quiet && <button className="daily-count" onClick={props.openStats}
        aria-label={'Решено сегодня — ' + props.today + '. Открыть профиль'} title="Решено сегодня">
        <Flame key={props.today} className={props.practiced ? 'lit' : ''} />{props.today}
      </button>}
      {!props.theory && <QuietButton/>}
    </div>
  )
}
