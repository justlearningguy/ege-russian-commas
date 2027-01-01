import {useExposure} from '../sync/exposure'
import {stressPool} from '../engine/stress'
import {recordCheck,useCheckSeconds} from '../sync/checks'
import {useState} from 'react'
import type {Attempt,Task,Exercise} from '../engine/model'

import {pairs,stressPair} from '../engine/contrast'
const prompts:Partial<Record<Task,string>>={
  4:'Произнесите слово и ещё раз назовите ударный слог по памяти.',
  5:'Какая деталь контекста определяет выбор паронима?',
  6:'Какие два слова дублируют смысл или не сочетаются?',
  7:'Какую форму слова требует этот контекст?',
  8:'С каким словом связана ошибочная форма?',
  11:'В какой морфеме пропущена буква и от чего зависит её выбор?',
  21:'Что соединяет знак в обоих предложениях?',
  22:'Какой фрагмент указывает на этот приём?'
}
export function recallPrompt(task:Task){
  return prompts[task]??(task>=23||task<=3?'Какие слова в тексте подтверждают ответ?':
    task>=16?'Какие части предложения разделяет знак?':'Какой признак определяет написание?')
}
export function Recall({active,storage,result,item}:{active:boolean;storage:string;result:Attempt;item:Exercise}){
  const [pick,setPick]=useState<number>()
  const seconds=useCheckSeconds(active&&pick===undefined)
  const [reverse]=useState(()=>Math.random()<.5)
  const data=item.stress?stressPair(item):result.mistakes.map(m=>pairs[m.tag]).find(Boolean)
  const other=item.stress&&data?stressPool.find(q=>[q.sentence,q.stress?.context].filter(Boolean).join(' ')===data[1]):undefined
  useExposure(storage,other?.id,active,'contrast')
  if(!data)return <p className="recall">{recallPrompt(result.task)} Объясните себе ответ своими словами.</p>
  const [a,b,question,why]=data
  const options=reverse?[b,a]:[a,b]
  const choose=(answer:number)=>{
    const expected=Number(reverse)
    recordCheck(storage,{kind:'recall',attemptUid:result.uid,question,options,answer,expected,correct:answer===expected,seconds:seconds()})
    setPick(answer)
  }
  return <section className="recall">
    <b>Сравните примеры</b>
    <p>{question} Объясните себе почему.</p>
    {options.map((line,i)=><button key={i} disabled={pick!==undefined}
      aria-pressed={pick===i} onClick={()=>choose(i)}>{line}</button>)}
    {pick!==undefined&&<p role="status"><b>{pick===Number(reverse)?'Верно. ':reverse?'Подходит второй пример. ':'Подходит первый пример. '}</b>{why}</p>}
  </section>
}
