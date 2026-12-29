import type {Message} from './gemini.ts'
import {read,write} from './storage.ts'

export type Attachment={diagnostic?:boolean;label:string;context:string}
type ChatMessage=Message & {label?:string}
export type ChatState={messages:ChatMessage[];pending?:Attachment;active?:Attachment;requestId?:string}

const historyLimit=100
export const chatKey=(userId?:string)=>'zap.chat.v1.'+(userId===undefined?'local':'user.'+userId)
const validAttachment=(item?:Attachment)=>item===undefined||
  (typeof item?.label==='string'&&typeof item.context==='string')

export function readChat(userId?:string):ChatState {
  const chat=read<ChatState>(chatKey(userId),{messages:[]})
  if(!Array.isArray(chat.messages)||!validAttachment(chat.active)||!validAttachment(chat.pending))
    return {messages:[]}
  const messages=chat.messages.slice(-historyLimit)
  if(!messages.every(m=>typeof m?.text==='string'&&(m.role==='user'||m.role==='model')&&
    (m.label===undefined||m.role==='user'&&typeof m.label==='string'))) return {messages:[]}
  return {...chat,messages}
}

export function saveChat(chat:ChatState,userId?:string):boolean {
  return write(chatKey(userId),{...chat,messages:chat.messages.slice(-historyLimit)})
}

function append(chat:ChatState,message:ChatMessage) {
  return [...chat.messages,message].slice(-historyLimit)
}

export function question(chat:ChatState,text:string):ChatState {
  const message:ChatMessage={role:'user',text}
  // The label marks the start of a new topic, even for two different cards of the same number.
  if(chat.pending&&chat.pending.context!==chat.active?.context) message.label=chat.pending.label
  return {active:chat.pending??chat.active,messages:append(chat,message),requestId:crypto.randomUUID()}
}

export function answer(chat:ChatState,text:string,requestId=chat.requestId):ChatState {
  if(requestId!==chat.requestId)return chat
  return {...chat,requestId:undefined,messages:append(chat,{role:'model',text})}
}

export function chatRequest(chat:ChatState):{context:string,messages:Message[]} {
  const recent=chat.messages.slice(-5)
  const start=recent.findLastIndex(m=>m.role==='user'&&m.label!==undefined)
  // Keep failed questions in the transcript, but send only complete pairs and the current question.
  const messages:Message[]=[]
  for(let i=Math.max(0,start);i<recent.length;i++){
    const {role,text}=recent[i]
    if(role!=='user'||recent[i+1]?.role==='user')continue
    messages.push({role,text})
    if(recent[i+1])messages.push({role:'model',text:recent[i+1].text})
  }
  return {context:chat.active?.context??'',messages}
}
