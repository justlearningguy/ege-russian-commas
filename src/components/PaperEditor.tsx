import { comparePaper, paperReview } from '../engine/paper'
import type { Exercise } from '../engine/model'
import { byTag } from '../rules'

const labels='АБВГД'
function marked(s:string){
  return s.split('§').map((part,i)=>i%2?<strong key={i}>{part}</strong>:part)
}

export function PaperEditor({item,draft,change,checked,submit}:{
  item:Exercise; draft:string; change:(value:string)=>void; checked:boolean; submit:()=>void
}){
  const p=item.paper!, n=item.taskNumber
  const result=checked?comparePaper(item,draft):null
  const status=(i:number)=>result?.missing.includes(i)?'missing':result?.extra.includes(i)?'extra':
    draft.includes(String(i))?checked?'right':'marked':''
  function toggle(i:string){
    change(draft.includes(i)?draft.replace(i,''):[...draft,i].sort().join(''))
  }
  return <div className="paper-editor" onKeyDown={e=>{
    if(e.key==='Enter' && !e.repeat && e.target instanceof HTMLButtonElement){
      e.preventDefault()
      submit()
    }
  }}>
    {p.body && n!==15 && <details key={item.id} open className="passage">
      <summary>Исходный текст</summary>
      <div tabIndex={0} role="region" aria-label="Текст задания">{marked(p.body)}</div>
    </details>}
    {p.left && <ol tabIndex={0} aria-label="Варианты соответствий" className="paper-list">
      {p.opts!.map((line,i)=><li key={i}>{line}</li>)}
    </ol>}
    <div className="paper-answers">
    {p.left ? <>
      {p.left.map((line,j)=><section key={j} className="paper-match">
        <p><b>{labels[j]}) </b>{marked(line)}</p>
        <div role="group" aria-label={'Соответствие '+labels[j]}>
          {p.opts!.map((option,k)=>{
            const digit=String(k+1), selected=draft[j]===digit
            const correct=p.keys[0][j]===digit
            return <button key={digit} disabled={checked} aria-pressed={selected}
              className={checked?correct?'right':selected?'extra':'':selected?'marked':''}
              aria-label={labels[j]+' — '+digit+'. '+option}
              onClick={()=>{
                const next=[...draft.padEnd(5,'_')]
                next[j]=selected?'_':digit
                change(next.join(''))
              }}>{digit}</button>
          })}
        </div>
        <small aria-live="polite">{draft[j] && draft[j]!=='_' ? draft[j]+') '+p.opts![+draft[j]-1] : 'Выберите номер от 1 до 9'}</small>
      </section>)}
    </> : n===15 ? <div className="paper-inline">
      {p.body!.split(/(\s+)/).map((word,i)=>!word.includes('(')?word:
        <span className="paper-word" key={i}>{word.split(/(\(\d\))/).map((s,j)=>j%2?
          <button key={j} className={status(+s[1])} disabled={checked} aria-pressed={draft.includes(s[1])}
            aria-label={'Позиция '+s[1]+(checked?status(+s[1])==='missing'?' — пропущено':status(+s[1])==='extra'?' — лишняя отметка':'':'')}
            onClick={()=>toggle(s[1])}>{s[1]}</button>:s)}</span>)}
    </div> : p.opts ? p.opts.map((s,j)=>
      <button key={j} className={'choice '+status(j+1)} disabled={checked} aria-pressed={draft.includes(String(j+1))}
        onClick={()=>toggle(String(j+1))}><span className="option-index">{j+1}</span><span>{s}</span></button>)
    : <div className="paronyms"><label>{checked?'Ваш ответ':'Ответ'}
        <input value={draft} readOnly={checked} spellCheck={false} autoComplete="off" autoCorrect="off"
          enterKeyHint="done" inputMode={n===26?'numeric':'text'} maxLength={n===26?3:100}
          placeholder={n===26?'Номер предложения':'Слово или сочетание слов'}
          onChange={e=>change(n===26?e.target.value.replace(/\D/g,''):e.target.value)}
          onKeyDown={e=>{if(e.key==='Enter'&&!e.repeat&&!e.nativeEvent.isComposing&&draft.trim()){
            e.preventDefault()
            e.currentTarget.blur()
            submit()
          }}}/>
      </label></div>}
    </div>
  </div>
}

export function PaperReview({item,draft}:{item:Exercise;draft:string}){
  const rows=paperReview(item,draft)
  const single=item.ruleTags.length===1
  return <>
    {rows.some(r=>r.wrong) && <p className="paper-difference">{item.paper!.left ?
      'Ваш ответ — '+draft.split('').map((digit,i)=>labels[i]+' → '+digit).join(', ') :
      'Ваш ответ — '+draft.split('').join(', ')}</p>}
    {single&&rows.length>1&&<p>{byTag.get(item.ruleTags[0])?.summary}</p>}
    <details className="breakdown" open>
      <summary>Разбор задания</summary>
      {[...rows].sort((a,b)=>Number(!!b.wrong)-Number(!!a.wrong)).map(row=>
        <section key={row.title}>
          <strong className={row.wrong?'paper-error':''}>{row.title}{row.wrong ? ' · '+(row.problem??'ошибка') : ''}</strong>
          <div className="illustration">{marked(row.quote)}</div>
          {row.note&&<p className="review-note">{row.note}</p>}
          {row.notes && <details className="word-analysis" open={row.wrong}>
            <summary>Почему такие буквы</summary>
            {row.notes.map((note,i)=><p key={i}>{note}</p>)}
          </details>}
        </section>)}
    </details>
  </>
}
