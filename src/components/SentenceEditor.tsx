import { Fragment, useEffect, useRef, useState } from 'react'
import { Check, X, ArrowLeft, ArrowRight, Delete, CornerDownLeft } from 'lucide-react'
import type { Exercise } from '../engine/model'
import { slotsFor } from '../engine/training'

interface Props {
  item: Exercise
  exam: boolean
  selected: number[]
  checked: boolean
  enabled: boolean
  change: (s: number[]) => void
  submit: () => void
}
export function SentenceEditor({ item, exam, checked, enabled, selected, change, submit }: Props) {
  const [active, setActive] = useState<number | null>(null)
  const root = useRef<HTMLDivElement>(null)
  const slots = slotsFor(item, exam)
  const words = item.sentence?.split(' ') ?? []
  const toggle = (n: number) => {
    if (checked) return
    setActive(n)
    change(selected.includes(n) ? selected.filter((j) => j !== n) : [...selected, n])
  }
  const focusSlot = (i: number) => {
    const pos = slots[(i + slots.length) % slots.length]
    setActive(pos)
    root.current?.querySelector<HTMLButtonElement>('[data-slot="' + pos + '"]')?.focus()
  }
  useEffect(() => {
    if (!enabled) return
    function onKey(e: KeyboardEvent) {
      if (e.altKey || e.ctrlKey || e.metaKey || e.isComposing) return
      const target = e.target as HTMLElement
      if (
        !(target instanceof HTMLElement) ||
        target.closest('select,textarea,input,[contenteditable],summary')
      )
        return
      const onControl = target.closest('a,button') && !target.closest('[data-slot]')
      if (onControl && (e.key === 'Enter' || e.code === 'Space')) return
      if (e.key === 'Enter') {
        e.preventDefault()
        if (!e.repeat) submit()
        return
      }
      if (checked) return
      const index = active === null ? -1 : slots.indexOf(active)
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault()
        focusSlot(
          index === -1
            ? e.key === 'ArrowRight'
              ? 0
              : slots.length - 1
            : index + (e.key === 'ArrowRight' ? 1 : -1),
        )
      } else if (e.key === ' ' || e.key === ',' || e.code === 'Comma' || e.code === 'Space') {
        e.preventDefault()
        if (!e.repeat) {
          focusSlot(Math.max(0, index))
          toggle(slots[Math.max(0, index)])
        }
      } else if (e.key === 'Backspace') {
        e.preventDefault()
        const n = selected.at(-1)
        if (n !== undefined) {
          focusSlot(slots.indexOf(n))
          change(selected.slice(0, -1))
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })
  const option = (n: number, label: string) => {
    const marked = selected.includes(n)
    const correct = item.answers.includes(n)
    const status = checked ? (marked ? (correct ? 'right' : 'extra') : correct ? 'missing' : '') : ''
    return {
      'data-slot': n,
      'aria-pressed': marked,
      'aria-label':
        label +
        { right: ' — верно', extra: ' — лишний знак или номер', missing: ' — пропущено', '': '' }[status],
      tabIndex: (active ?? slots[0]) === n ? 0 : -1,
      disabled: checked,
      onClick: () => toggle(n),
      onFocus: () => setActive(n),
      className: (item.choices ? 'choice' : 'slot') + (marked ? ' marked ' : ' ') + status,
    }
  }
  return (
    <div
      className={item.choices ? 'options' : 'editor' + (words.length > 35 ? ' long' : '')}
      ref={root}
      role="group"
      aria-label={item.choices ? 'Выберите номера' : 'Расставьте запятые'}
    >
      {item.choices
        ? item.choices.map((text, i) => (
            <button key={i} {...option(i + 1, 'Предложение ' + (i + 1) + '. ' + text)}>
              <span className="option-index">{i + 1}</span>
              <span>{text}</span>
              {checked &&
                (selected.includes(i + 1) || item.answers.includes(i + 1)) &&
                (selected.includes(i + 1) === item.answers.includes(i + 1) ? (
                  <Check size={19} />
                ) : (
                  <X size={19} />
                ))}
            </button>
          ))
        : words.map((word, i) => {
            const n = i + 1,
              hasSlot = slots.includes(n),
              numbered = exam && item.positions
            const visible = selected.includes(n) || (checked && item.answers.includes(n))
            return (
              <Fragment key={n}>
                <span className="token">
                  {word}
                  {hasSlot && (
                    <button
                      {...option(
                        n,
                        'Запятая между «' +
                          word +
                          '» и «' +
                          words[i + 1] +
                          '»' +
                          (numbered ? ', позиция ' + (slots.indexOf(n) + 1) : ''),
                      )}
                    >
                      <span aria-hidden="true">{visible ? ',' : numbered ? slots.indexOf(n) + 1 : ''}</span>
                    </button>
                  )}
                </span>
                {!hasSlot ? ' ' : <wbr />}
              </Fragment>
            )
          })}
    </div>
  )
}

export function KeyboardHelp({ choices }: { choices?: boolean }) {
  return (
    <div className="key-help">
      <span>
        <kbd>
          <ArrowLeft />
        </kbd>
        <kbd>
          <ArrowRight />
        </kbd>{' '}
        Навигация
      </span>
      <span>
        <kbd>Пробел</kbd>
        {choices ? 'Выбрать номер' : 'Поставить запятую'}
      </span>
      <span>
        <kbd aria-label="Backspace">
          <Delete />
        </kbd>
        Отменить
      </span>
      <span>
        <kbd>
          Enter <CornerDownLeft />
        </kbd>
        Проверить
      </span>
    </div>
  )
}
