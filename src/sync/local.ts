import {keys, migrateProgress, read, write} from '../engine/storage.ts'
import type {Progress} from '../engine/model.ts'
import {initial, type Replica} from './replica.ts'
import {recoverHistory,validSnapshot} from './archive.ts'

export const accountKey = (id:string) => 'zap.cloud.v1.' + id
const owner = 'zap.legacy.owner'
const empty = ():Progress => ({history:[],saved:[]})

export function loadReplica(id?:string):Replica {
  const cached = id && read<Replica|null>(accountKey(id),null)
  const account = cached && validSnapshot(cached,true) ? {...cached,...migrateProgress(cached)} : undefined
  // Retry an interrupted claim even if sync already created an account copy.
  const claimed = read<string|null>(owner,null)
  if (claimed && claimed !== id) return account??initial(empty())
  const legacy = read<Progress>(keys.progress,empty())
  const progress = validSnapshot(legacy,false)?migrateProgress(legacy):empty()
  const skips = read<string[]>(keys.autoSkips,[])
  if (!id) return initial(progress,skips)
  if (!progress.history.length && !progress.saved.length && !skips.length) return account??initial(empty())
  if (!write(owner,id)) return account??initial(empty())
  const result:Replica = account ? {
    ...account,...recoverHistory(account,progress),
    saved:[...new Set([...account.saved,...progress.saved])],
    skips:account.skips.length?account.skips:skips
  } : initial(progress,skips)
  if (write(accountKey(id),result)) {
    localStorage.removeItem(keys.progress)
    localStorage.removeItem(keys.autoSkips)
  }
  return result
}

export function storeReplica(id:string|undefined, r:Replica) {
  if (id) return write(accountKey(id),r)
  const ok=write(keys.progress,{history:r.history,saved:r.saved})
  return write(keys.autoSkips,r.skips)&&ok
}
