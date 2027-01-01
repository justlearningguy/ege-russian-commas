import {useState} from 'react'
import {matchesSet,stressSets,type StressSet} from '../engine/stressSets'
import {appendCheck,readChecks} from '../sync/archive'
import {useCheckSeconds} from '../sync/checks'
import {exposureIndex,release} from '../engine/provenance'
import type {Attempt} from '../engine/model'

type Round={set:StressSet;repeat:boolean;knownWords:number;answer?:number[];correct?:boolean;unknown?:boolean}

export function StressCheck({storage,history}:{storage:string;history:Attempt[]}){
  const [round,setRound]=useState<Round>()
  const [loading,setLoading]=useState(false)
  const [selected,setSelected]=useState<number[]>([])
  const seconds=useCheckSeconds(!!round&&!round.answer,round?.set.id)
  async function open(){
    setLoading(true)
    try{
      const rows=await readChecks(storage)
      const seen=new Set([...history.filter(a=>a.task===4).map(a=>a.id),...exposureIndex(rows).keys()])
      const used=new Map<string,number>()
      for(const {detail,date} of rows){
        const d=detail as {kind:string;id:string}
        if(d?.kind==='stressSet'||d?.kind==='stressShown')used.set(d.id,date)
      }
      const known=(s:StressSet)=>s.words.filter(id=>seen.has(id)).length
      const set=stressSets.slice().sort((a,b)=>(used.get(a.id)??0)-(used.get(b.id)??0)||known(a)-known(b))[0]
      const next={set,knownWords:known(set),repeat:used.has(set.id)}
      appendCheck(storage,{kind:'stressShown',id:set.id,words:set.words,...release})
      setSelected([])
      setRound(next)
    }finally{setLoading(false)}
  }
  if(!round)return <button className="secondary" disabled={loading} onClick={open}>Пройти №4 · пять слов</button>
  const {set,answer,correct}=round
  function check(unknown:boolean){
    if(!round||answer)return
    const picked=unknown?[]:selected
    const right=!unknown&&matchesSet(set,picked)
    appendCheck(storage,{kind:'stressSet',id:set.id,words:set.words,knownWords:round.knownWords,repeat:round.repeat,
      mode:'profile',format:'kim4',assisted:false,unknown,correct:right,answer:picked,seconds:seconds(),...release})
    setRound({...round,correct:right,answer:picked,unknown})
  }
  return <div className="stress-check">
    <p>Выберите все слова, в которых <b>верно</b> выделена ударная гласная. Один ответ за пять слов.</p>
    <div role="group" aria-label="Слова с выделенным ударением">{set.forms.map((form,i)=>{
      const number=i+1
      const pressed=(answer??selected).includes(number)
      return <button key={number} disabled={!!answer} aria-pressed={pressed}
        onClick={()=>setSelected(pressed?selected.filter(n=>n!==number):[...selected,number])}>
        {number}. {form}{answer&&form!==set.solution[i]?' → '+set.solution[i]:''}
      </button>
    })}</div>
    {answer?<><p role="status"><b>{correct?'Верно · 1 балл':round.unknown?'Не знаю · 0 баллов':'0 баллов'}</b> · Ответ {set.key.join('')}</p>
      <p>{round.repeat?'Знакомая пятёрка. В прогноз не входит.':'Новая пятёрка.'} Ранее встречалось слов — {round.knownWords} из 5. Статистика обновится завтра.</p>
      <div className="buttons"><button className="secondary" disabled={loading} onClick={open}>Следующая пятёрка</button>
        <button className="link" onClick={()=>setRound(undefined)}>Готово</button></div></>:
      <div className="buttons"><button className="secondary" disabled={!selected.length} onClick={()=>check(false)}>Проверить</button>
        <button className="link" onClick={()=>check(true)}>Не знаю</button></div>}
  </div>
}
