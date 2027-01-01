import {useSkillContact} from '../sync/exposure'
import {recordCheck,useCheckSeconds} from '../sync/checks'
import {maskedContext} from '../engine/automaticWords'
import {read,write} from '../engine/storage'
import {useEffect,useState} from 'react'
import {correctPulse} from '../engine/haptics'
import {Pencil,Trash2} from 'lucide-react'
import {dayDate,dayNumber} from '../engine/activity'
import {currentWord,entries,gradeWord,matchesWord,normalizeWord,validWord,vocabLabel,wordCard,type Lexicon,type WordCard} from '../engine/vocabulary'
import {vocabEvent,vocabulary,saveWord} from '../sync/drills'

export function useVocabulary(storage:string){
  const [book,setBook]=useState(()=>vocabulary(storage))
  useEffect(()=>{
    const update=()=>setBook(vocabulary(storage))
    update()
    window.addEventListener(vocabEvent,update)
    window.addEventListener('storage',update)
    return ()=>{
      window.removeEventListener(vocabEvent,update)
      window.removeEventListener('storage',update)
    }
  },[storage])
  return book
}
const date=(day:number)=>dayDate(day).toLocaleDateString('ru-RU',{day:'numeric',month:'long'})
const failure='Не удалось сохранить слово. Проверьте свободное место на устройстве.'

export function WordExercise({active,card,storage,change,advance}:{active:boolean;card:WordCard;storage:string;change:(card:WordCard)=>void;advance:()=>void}){
  const [error,setError]=useState('')
  const {word,pos,answer,checked}=card
  useSkillContact(storage,active&&!checked,undefined,word,pos)
  const seconds=useCheckSeconds(active&&!checked)
  const correct=matchesWord(card)
  function check(){
    if(checked)return advance()
    if(!/^[а-яё]$/i.test(answer))return
    const entry=vocabulary(storage)[card.id]
    if(!entry?.due||!currentWord(card,entry))return setError('Запись изменилась. Откройте слово заново.')
    const result=gradeWord(card,entry,dayNumber(new Date()))
    recordCheck(storage,{kind:'vocabulary',card,correct,seconds:seconds()})
    if(!saveWord(storage,card.id,result))return setError(failure)
    correctPulse(correct)
    setError('')
    change({...card,checked:true,due:result.due})
  }
  return <article className="sheet exercise word-test">
    <form onSubmit={e=>{e.preventDefault();check()}}>
      <div className="question">
        <div className="section-id">{vocabLabel} · вне ЕГЭ</div>
        <h2>Вставьте пропущенную букву</h2>
        <div className="word-gap" data-result={checked?(correct?'yes':'no'):undefined}>
          {word.slice(0,pos)}<input aria-label="Пропущенная буква" placeholder="…" maxLength={1} value={answer}
            autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false} readOnly={checked}
            onChange={e=>{const value=normalizeWord(e.target.value);if(/^[а-яё]?$/.test(value)){setError('');change({...card,answer:value})}else setError('Введите русскую букву.')}}/>{word.slice(pos+1)}
        </div>
        {card.context&&<p className="word-context">{checked?card.context:maskedContext({word,pos,context:card.context})}</p>}
        {error&&<p role="alert">{error}</p>}
        {checked&&<div role="status"><b>{correct?'Верно!':'Правильное написание'} </b>
          {word.slice(0,pos)}<strong>{word[pos]}</strong>{word.slice(pos+1)}
          <p>{correct?'Следующее повторение — '+date(card.due!):'Повторим сегодня.'}</p></div>}
      </div>
      <div className="actions checking"><button className="primary check" disabled={!answer}>{checked?'Далее':'Проверить'}</button></div>
    </form>
  </article>
}

export function Vocabulary({visible,storage,book}:{visible:boolean;storage:string;book:Lexicon}){
  const [text,setText]=useState(''),[pos,setPos]=useState(-1)
  const [editing,setEditing]=useState('')
  const [context,setContext]=useState('')
  function clear(){setEditing('');setContext('');setText('');setPos(-1);setMessage('')}
  const [message,setMessage]=useState(''),[remove,setRemove]=useState('')
  const resumeKey=storage+'.vocabResume'
  const cards=entries(book)
  const [saved]=useState(()=>read<{id:string;run:string[];answer:string;checked:boolean;stamp:number}|null>(resumeKey,null))
  const [run,setRun]=useState<string[]>(()=>Array.isArray(saved?.run)?saved.run:[])
  const [active,setActive]=useState<WordCard|undefined>(()=>{
    const card=cards.find(c=>c.id===saved?.id)
    if(saved&&card&&book[card.id].stamp===saved.stamp)
      return {...card,answer:saved.answer,checked:saved.checked,due:book[card.id].due}
  })
  useEffect(()=>{
    const row=active&&book[active.id]
    write(resumeKey,active&&row&&currentWord(active,row)?{id:active.id,answer:active.answer,checked:active.checked,stamp:row.stamp,run}:null)
  },[active,book,run,resumeKey])
  const word=normalizeWord(text)
  const today=dayNumber(new Date())
  const due=cards.filter(c=>book[c.id].due<=today)
  function start(list:string[]){
    const ids=list.filter(id=>book[id]?.due)
    setActive(cards.find(c=>c.id===ids[0]))
    setRun(ids.slice(1))
    setMessage('')
  }
  function add(){
    const base=word+':'+pos
    if(!wordCard(base))return
    if(cards.some(c=>c.word===word&&c.pos===pos&&c.id!==editing))return setMessage('Это слово с таким пропуском уже есть.')
    if(editing&&!book[editing]?.due)return setMessage('Запись уже удалена.')
    const id=editing||(book[base]?.due?crypto.randomUUID():base)
    const existing=cards.find(c=>c.id===editing)
    const schedule=existing&&existing.word===word&&existing.pos===pos?book[id]:{level:-1,due:today}
    if(!saveWord(storage,id,schedule,{word,pos,context:context.trim(),origin:existing&&existing.word===word&&existing.pos===pos?book[id].details?.origin:undefined}))return setMessage(failure)
    clear()
    setMessage((editing?'Изменено':'Добавлено')+' слово «'+word+'».')
  }
  if(active&&currentWord(active,book[active.id]))return <div className="vocab-scroll">
    <button className="link" onClick={()=>start([])}>← К словарю</button>
    <WordExercise active={visible} key={active.id} card={active} storage={storage} change={setActive} advance={()=>start(run)}/>
  </div>
  return <div className="vocab-scroll">
    <section className="sheet block">
      <h2>Мой словарик</h2>
      <p>Слов с пропусками — {cards.length} · Пора повторить — {due.length}</p>
      {!!cards.length&&<button className="primary" onClick={()=>start((due.length?due:cards).map(c=>c.id))}>{due.length?'Повторить сегодня':'Потренироваться ещё'}</button>}
      <form className="word-add" onSubmit={e=>{e.preventDefault();add()}}>
        <label>{editing?'Изменить слово':'Новое слово'}<input name="word" value={text} placeholder="Например, винегрет" maxLength={64} autoComplete="off" autoCorrect="off" spellCheck={false}
          onChange={e=>{setText(e.target.value);setPos(-1);setMessage('')}}/></label>
        <label>Контекст (необязательно)<input value={context} maxLength={180} placeholder="Например, к условиям" onChange={e=>setContext(e.target.value)}/></label>
        {editing&&<button type="button" className="link" onClick={clear}>Отмена</button>}
        {word&&!validWord(word)?<small>Введите одно слово русскими буквами. Можно с дефисом.</small>:<>
          <small>Нажмите на букву, которую хотите скрыть.</small>
          {word&&<div className="word-letters">{[...word].map((c,i)=>c==='-'?<span key={i}>-</span>:
            <button type="button" className="chip" aria-label={c+' · позиция '+(i+1)} key={i} aria-pressed={i===pos} onClick={()=>{setPos(i);setMessage('')}}>{c}</button>)}</div>}
          {pos>=0&&<button className="secondary" type="submit">{editing?'Сохранить':'Добавить'} · {word.slice(0,pos)}_{word.slice(pos+1)}</button>}
        </>}
        {message&&<p role="status">{message}</p>}
      </form>
      <small> {cards.some(c=>!book[c.id].synced)?'Изменения ожидают синхронизации.':'Слова и интервалы синхронизируются с аккаунтом.'} Результаты не влияют на баллы ЕГЭ.</small>
    </section>
    {[false,true].map(auto=>{
      const group=cards.filter(c=>(book[c.id].details?.origin==='auto')===auto)
      return <section key={String(auto)} className="sheet block">
      <h3>{auto?'Добавлено алгоритмом':'Добавлено мной'}</h3>
      {!group.length&&<small>{auto?'Здесь появятся словарные слова с двумя ошибками в одной букве за пять последних заполнений.':'Добавьте слово и выберите букву для тренировки.'}</small>}
      {group.map(c=><div className="word-row" key={c.id}>
        <button onClick={()=>start([c.id])}><span>{c.word.slice(0,c.pos)}<strong>{c.word[c.pos]}</strong>{c.word.slice(c.pos+1)}</span>
        {c.context&&<small className="word-context">{c.context}</small>}
        <small>{book[c.id].due<=today?'Сегодня':date(book[c.id].due)}</small></button>
        <button className="icon" aria-label={'Изменить '+c.word} onClick={e=>{
          setEditing(c.id);setText(c.word);setPos(c.pos);setContext(c.context??'');setMessage('');setRemove('')
          e.currentTarget.closest('.vocab-scroll')?.querySelector<HTMLInputElement>('[name=word]')?.focus()
        }}><Pencil/></button>
        {remove===c.id?<><button className="link" onClick={()=>{
          if(!saveWord(storage,c.id,{level:-1,due:0}))setMessage(failure)
          else if(editing===c.id)clear()
          setRemove('')
        }}>Удалить</button><button className="link" onClick={()=>setRemove('')}>Отмена</button></>:
        <button className="icon" aria-label={'Удалить '+c.word} onClick={()=>setRemove(c.id)}><Trash2/></button>}
      </div>)}</section>})}
  </div>
}
