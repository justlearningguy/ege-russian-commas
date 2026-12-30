import { client } from './telegramAuth.ts'
import { loginScope } from '../engine/geminiVault.ts'
import { TransferError, type Mail, type Mailbox } from '../engine/keyTransfer.ts'

// Existing RLS isolates rows by auth.uid(). This reserved item has no drill
// prefix, no due date and is never included in the user's vocabulary.
const item='gemini-transfer-v1'
export function transferRemote(scope:string,signal:AbortSignal):Mailbox{
  const owner=scope.split('/')[0]
  async function verify(cleanup=false){
    const {data:{session},error}=await client.auth.getSession()
    if(error||!session||session.user.id!==owner||loginScope(owner,session.access_token)!==scope)
      throw new TransferError('Сеанс изменился. Откройте перенос заново.')
    if(!cleanup)signal.throwIfAborted()
  }
  const table=()=>client.from('drill_schedule')
  const match=(code:string,details:Mail|null)=>table().update({details,stamp:Date.now()})
    .eq('owner_id',owner).eq('item',item).eq('details->>code',code)
  return {
    async offer(details){
      await verify()
      const {error}=await table().upsert({owner_id:owner,item,level:0,due:0,stamp:Date.now(),details},
        {onConflict:'owner_id,item'}).abortSignal(signal)
      if(error)throw error
    },
    async read(){
      await verify()
      const {data,error}=await table().select('details').eq('owner_id',owner).eq('item',item)
        .abortSignal(signal).maybeSingle()
      if(error)throw error
      return (data?.details??null) as Mail|null
    },
    async send(details){
      await verify()
      if(details.until<=Date.now())return false
      const {data,error}=await match(details.code,details).eq('details->>state','open')
        .eq('details->>until',String(details.until)).select('item').abortSignal(signal)
      if(error)throw error
      return data.length===1
    },
    async clear(code,consume){
      await verify(!consume)
      const query=match(code,null)
      if(consume)query.eq('details->>state','sent').abortSignal(signal)
      const {data,error}=await query.select('item')
      if(error)throw error
      if(consume)await verify()
      return data.length===1
    }
  }
}
