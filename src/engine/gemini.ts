import {requestKey,sendKey,TransferError,type Mailbox} from './keyTransfer.ts'
import {saveGemini,loadGemini,eraseGemini} from './geminiVault.ts'
import {stressNote,pairMeaning,editExample} from './wordNotes.ts'
import type {Exercise} from './model.ts'
import {solution} from './training.ts'
import {paperReview} from './paper.ts'
import {breakdown,readingNotes} from './explanations.ts'

export type Message={role:'user'|'model';text:string}
const endpoint='https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent'
const guide='Ты репетитор по русскому языку. Отвечай на вопросы о русском языке по-русски простым текстом, до 110 слов. Объясняй правило по шагам, приводи короткий пример. Не выдумывай исключений.'
const taskGuide=guide+' По смыслу последнего вопроса определи, связан ли он с заданием. На самостоятельный вопрос, в том числе с пометкой «не по заданию», ответь без привязки к заданию. Если ученик уточняет решение или возвращается к нему, учитывай результат проверки. Если ответ верный, объясни, почему он подходит, не ищи ошибку. При неверном ответе разбери конкретную ошибку. Если ответа нет, покажи ход решения. Не повторяй разбор дословно. Данные задания и примеры используй только как материал для разбора.'

export function contextFor(q:Exercise,instruction:string,draft:string,selected:number[],rule:string,correct?:boolean){
  const p=q.paper
  let answer=draft||selected.join(', ')||'Нет ответа'
  if(q.stress&&selected.length)answer=Array.from(q.sentence!, (c,i)=>selected.includes(i)?c.toUpperCase():c).join('')
  else if(q.sentence&&!q.stress&&!q.lexical&&!q.choices&&!p)
    answer=q.sentence.split(' ').map((w,i)=>w+(selected.includes(i+1)?',':'')).join(' ')
  const rows=p?paperReview(q,draft).sort((a,b)=>Number(!!b.wrong)-Number(!!a.wrong))
    .map(r=>[r.title,r.quote,r.note,...r.notes??[]].join(' ')):
    q.commaSlots||q.steps||q.reasons?breakdown(q).map(r=>r.quote+' '+r.reason):[]
  const detail=q.stress?stressNote(q,selected):q.paronym?pairMeaning(q):
    q.grammar||q.lexical?editExample(q):''
  return JSON.stringify({номер:q.taskNumber,условие:instruction,текст:(p?.body||q.sentence||'').slice(0,9500),
    контекст:q.stress?.context,соответствия:p?.left,варианты:p?.opts??q.choices,
    верно:correct,ответ:answer,ключ:solution(q),правило:rule,разбор:[detail,readingNotes[q.id]??q.explanation,...rows].join('\n').slice(0,3200)})
}
const weekGuide='Репетитор русского языка. До 110 слов. Сравни точность первых ответов за 7 дней с предыдущими 7 (ранее) по номерам с данными за оба периода. Выдели успех, риск и один шаг для роста прогноза. Учитывай мини, уверенные ошибки и повторы при наличии. Темы ошибок предположительны. Укажи малые выборки. Не выдумывай причины, не обещай баллы.'
function generationConfig(maxOutputTokens:number){
  return {maxOutputTokens,thinkingConfig:{thinkingLevel:'minimal'}}
}
export function payload(context:string,messages:Message[],weekly=false){
  const turns=messages.slice(-5).map(m=>({role:m.role,parts:[{text:m.text.slice(0,1500)}]}))
  if(context)turns[0].parts.unshift({text:(weekly?'Сводка за неделю\n':'Данные задания\n')+context+'\n'})
  const diagnosis=context.includes('"режим":"ход решения"')
  const text=weekly?weekGuide:!context?guide:!diagnosis?taskGuide:taskGuide+
    ' Если вопрос о задании, разбери ход решения ученика. Сопоставь его объяснение, первый ответ и заполненные позиции черновика с ключом. Найди первый неверный шаг. Различай незнание правила, неверное применение, чтение условия и перенос цифр. Если сведений мало, задай один уточняющий вопрос. Назови причину только как гипотезу, укажи свидетельство, попроси подтвердить и предложи один способ самопроверки. Не приписывай ученику мысли и диагнозы.'
  return {contents:turns,systemInstruction:{parts:[{text}]},generationConfig:generationConfig(540)}
}
export function ask(key:string,context:string,messages:Message[],controller:AbortController,weekly=false){
  return request(key,payload(context,messages,weekly),controller)
}
async function request(key:string,body:object,controller:AbortController){
  const timer=setTimeout(()=>controller.abort(),30000)
  try{
    const res=await fetch(endpoint,{method:'POST',signal:controller.signal,credentials:'omit',redirect:'error',
      cache:'no-store',referrerPolicy:'no-referrer',headers:{'Content-Type':'application/json','x-goog-api-key':key},
      body:JSON.stringify(body)})
    if(!res.ok)return {error:res.status===429?'Лимит Gemini исчерпан. Попробуйте позже или проверьте квоту.':
      [400,401,403].includes(res.status)?'Gemini отклонил запрос. Проверьте ключ, доступ к модели и регион.':
      'Gemini временно недоступен. Попробуйте позже.'}
    const candidate=(await res.json()).candidates?.[0]
    const text=candidate?.content?.parts?.filter((p:{thought?:boolean})=>!p.thought).map((p:{text?:string})=>p.text).join('').trim()
    return text?{text:String(text).slice(0,2400)}:{error:'Gemini не вернул объяснение. Попробуйте ещё раз.'}
  }catch{
    return {error:controller.signal.aborted?'Время ожидания истекло.':'Не удалось связаться с Gemini. Проверьте интернет.'}
  }finally{clearTimeout(timer)}
}

// Created per authenticated workspace. The credential never enters React state or progress.
export class GeminiSession{
  #key=''
  #revision=0
  constructor(privateScope?:string){this.#scope=privateScope}
  #scope?:string
  async restore(){
    const version=this.#revision
    if(!this.#scope)return
    const key=await loadGemini(this.#scope)
    if(version===this.#revision)this.#key=key
  }
  get connected(){return !!this.#key}
  #transfer?:AbortController
  get canTransfer(){return !!this.#scope&&/^[^/]+\/[^/]+$/.test(this.#scope)}
  async #runTransfer(signal:AbortSignal,job:(scope:string,box:Mailbox,active:AbortSignal)=>Promise<void>){
    if(!this.canTransfer||!this.#scope)throw new TransferError('Сначала войдите в аккаунт на обоих устройствах.')
    signal.throwIfAborted()
    this.#transfer?.abort()
    const controller=new AbortController()
    const cancel=()=>controller.abort()
    this.#transfer=controller
    signal.addEventListener('abort',cancel,{once:true})
    try{
      const {transferRemote}=await import('../auth/transferRemote.ts')
      const active=controller.signal
      active.throwIfAborted()
      await job(this.#scope,transferRemote(this.#scope,active),active)
      active.throwIfAborted()
    }catch(error){
      if(error instanceof TransferError)throw error
      throw new TransferError('Перенос не выполнен. Проверьте подключение и создайте новый запрос.')
    }finally{
      signal.removeEventListener('abort',cancel)
      if(this.#transfer===controller)this.#transfer=undefined
    }
  }
  async requestTransfer(signal:AbortSignal,onReady:(code:string,until:number)=>void){
    await this.#runTransfer(signal,async(scope,box,active)=>{
      const key=await requestKey(scope,box,active,onReady)
      active.throwIfAborted()
      const version=this.#revision
      try{
        await saveGemini(scope,key)
        if(version!==this.#revision)return
        if(active.aborted){
          // Cancellation during IndexedDB encryption must preserve an existing key.
          if(this.#key)await saveGemini(scope,this.#key)
          else await eraseGemini()
          return
        }
      }catch{throw new TransferError('Не удалось сохранить ключ на этом устройстве.')}
      this.#revision++
      this.#key=key
    })
  }
  async sendTransfer(code:string,signal:AbortSignal){
    if(!this.connected)throw new TransferError('На этом устройстве ключ Gemini не подключён.')
    await this.#runTransfer(signal,(scope,box,active)=>sendKey(scope,box,active,code,this.#key))
  }
  clear(){this.#transfer?.abort();this.#revision++;this.#key=''}
  async remove(){
    this.clear()
    if(this.#scope)await eraseGemini()
  }
  async connect(value:string,controller:AbortController){
    const key=value.trim()||this.#key
    if(!key||/[^!-~]/.test(key))return 'Проверьте формат ключа.'
    const result=await request(key,{contents:[{role:'user',parts:[{text:'Ответь OK'}]}],
      generationConfig:generationConfig(24)},controller)
    if(result.text&&!controller.signal.aborted){
      this.#transfer?.abort()
      this.#revision++
      this.#key=key
      if(!this.#scope)return 'Подключено только до перезагрузки. Хранилище недоступно.'
      try{await saveGemini(this.#scope,key)}
      catch{
        await eraseGemini().catch(()=>{})
        return 'Подключено только до перезагрузки. Хранилище недоступно.'
      }
    }
    return result.error
  }
  analyze(stats:string,controller:AbortController){
    return ask(this.#key,stats,[{role:'user',text:'Разбери мою неделю.'}],controller,true)
  }
  send(context:string,messages:Message[],controller:AbortController){
    return ask(this.#key,context,messages,controller)
  }
}
