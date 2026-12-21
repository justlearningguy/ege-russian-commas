import { useLayoutEffect, useRef, type ReactNode } from 'react'
import type { Exercise } from '../engine/model'

export function instruction(q: Exercise) {
  if (q.paper) return q.paper.ask
  if (q.grammar) return 'В одном из выделенных слов допущена грамматическая ошибка. Исправьте её и запишите слово правильно.'
  if (q.lexical) {
    if (q.lexical.replace) return 'Замените неверно употреблённое слово. Запишите новое слово в нужной форме, сохранив смысл предложения.'
    return q.lexical.multipleWords
      ? 'Исключите лишнее слово или сочетание слов. Выпишите то, что нужно убрать.'
      : 'Исправьте лексическую ошибку. Выпишите лишнее слово в той форме, в которой оно стоит в предложении.'
  }
  if (q.paronym) return 'В одном предложении выделенное слово употреблено неверно. Впишите подходящий пароним в нужной форме.'
  if (q.stress) return 'Нажмите на ударную гласную.'
  if (!q.choices) return 'Расставьте запятые, нажимая на промежутки между словами.'
  if (q.taskNumber === 16) return 'Выберите предложения, в которых нужно поставить одну запятую.'
  const sign = q.sign === 'запятая' ? 'запятая(-ые) ставится(-ятся)' : q.sign + ' ставится'
  return 'Выберите предложения, в которых ' + sign + ' по одному и тому же правилу.'
}

// The browser scrolls the current explanation normally. Only the two neighbours
// need preview DOM, even for a deck of several hundred exercises.
export function Feed({children, previous, following, serial, visible, move}: {
  children: ReactNode
  previous?: ReactNode
  following?: ReactNode
  serial: number
  visible: boolean
  move: (direction: -1 | 1) => void
}) {
  const root = useRef<HTMLDivElement>(null)
  const active = useRef<HTMLDivElement>(null)
  const change = useRef(move)
  useLayoutEffect(() => { change.current = move })
  useLayoutEffect(() => {
    if (!visible) return
    const el = root.current!, card = active.current!
    let timeout = 0
    let switching = false
    el.scrollTop = card.offsetTop
    const settle = () => {
      if (switching || !el.clientHeight) return
      const y = el.scrollTop
      const before = card.offsetTop - y
      const after = y + el.clientHeight - card.offsetTop - card.offsetHeight
      if (Math.max(before, after) < el.clientHeight * .5) return
      switching = true
      change.current(before > after ? -1 : 1)
    }
    const onScroll = () => {
      clearTimeout(timeout)
      timeout = window.setTimeout(settle, 115)
    }
    el.addEventListener('scroll', onScroll, {passive:true})
    el.addEventListener('scrollend', settle)
    return () => {
      clearTimeout(timeout)
      el.removeEventListener('scroll',onScroll)
      el.removeEventListener('scrollend',settle)
    }
  },[serial,visible])
  return <div className="exercise-feed" ref={root} role="region" aria-label="Лента заданий" tabIndex={0}>
    {previous && <div className="feed-slide preview" inert aria-hidden="true">{previous}</div>}
    <div className="feed-slide" ref={active} key={serial}>{children}</div>
    {following && <div className="feed-slide preview" inert aria-hidden="true">{following}</div>}
  </div>
}
