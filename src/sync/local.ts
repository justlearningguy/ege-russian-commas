import {keys, migrateProgress, read, write} from '../engine/storage.ts'
import type {Progress} from '../engine/model.ts'
import {initial, type Replica} from './replica.ts'

export const accountKey = (id:string) => 'zap.cloud.v1.' + id
const owner = 'zap.legacy.owner'
const empty = ():Progress => ({history:[],saved:[]})

export function loadReplica(id?:string):Replica {
  if (!id) return initial(migrateProgress(read(keys.progress,empty())),read(keys.autoSkips,[]))
  const cached = read<Replica|null>(accountKey(id),null)
  if (cached) return {...cached,...migrateProgress(cached)}
  // Old releases used one anonymous browser store. Only its first account inherits it.
  const claimed = read<string|null>(owner,null)
  if (claimed && claimed !== id) return initial(empty())
  const progress = migrateProgress(read(keys.progress,empty()))
  const skips = read<string[]>(keys.autoSkips,[])
  if (!progress.history.length && !progress.saved.length && !skips.length) return initial(empty())
  if (!claimed && !write(owner,id)) return initial(empty())
  const result = initial(progress, skips)
  if (write(accountKey(id),result)) {
    localStorage.removeItem(keys.progress)
    localStorage.removeItem(keys.autoSkips)
  }
  return result
}

export function storeReplica(id:string|undefined, r:Replica) {
  if (id) return write(accountKey(id),r)
  return write(keys.progress,{history:r.history,saved:r.saved}) && write(keys.autoSkips,r.skips)
}
