import type { Attempt, Progress } from '../engine/model.ts'
import { migrateProgress, validateProgress } from '../engine/storage.ts'
import { blockSize, pack, unpack } from './codec.ts'

type Cursor = { rev:number; total:number; saved:string[]; skips:string[] }
export type Replica = Progress & { skips:string[]; base:Cursor }
export type Delta = { rev:number; total?:number; saved?:string[]; skips?:string[]; blocks?:[number,string][] }
export type Patch = { expected:number; total:number; saved:string[]; skips:string[]; start:number; blocks:string[] }
export interface Remote {
  pull(since:number):Promise<Delta>
  push(data:Patch):Promise<number>
}
export function initial(progress:Progress, skips:string[]=[]):Replica {
  return {...progress, skips, base:{rev:0,total:0,saved:[],skips:[]}}
}
const same = (a:string[], b:string[]) => a.length === b.length && a.every((id,i)=>id === b[i])
export const dirty = (r:Replica) => r.history.length !== r.base.total ||
  !same(r.saved,r.base.saved) || !same(r.skips,r.base.skips)

// Apply only local bookmark changes relative to the last confirmed server copy.
function bookmarks(base:string[], local:string[], remote:string[]) {
  const kept = new Set(local), before = new Set(base)
  return [...new Set([...remote.filter(id => !before.has(id) || kept.has(id)), ...local.filter(id=>!before.has(id))])]
}

function union(remote:Attempt[], local:Attempt[]) {
  // Attempts are immutable. A changed server record must not replace the
  // original answer or strip optional fields written by a newer client.
  const pending = new Map(local.map(a=>[a.uid,a]))
  const merged = remote.map(a=>{
    const original = pending.get(a.uid)
    pending.delete(a.uid)
    return original ?? a
  })
  if (!pending.size) return merged
  const added = [...pending.values()]
  // Preserve the original sequence on first upload, even across local clock changes.
  if (!remote.length) return added
  return [...merged,...added].sort((a,b) => a.date-b.date)
}

// New answers may arrive during an upload. Keep those edits pending for the next pass.
export function rebase(previous:Replica, current:Replica, confirmed:Replica):Replica {
  if (previous === current) return confirmed
  const history = union(confirmed.history,current.history)
  const changedPrefix = confirmed.history.some((a,i)=>a.uid !== history[i].uid)
  return {
    history,
    saved: bookmarks(previous.saved,current.saved,confirmed.saved),
    skips: same(previous.skips,current.skips) ? confirmed.skips : current.skips,
    base: changedPrefix ? {...confirmed.base,rev:0,total:0} : confirmed.base,
  }
}

async function restore(local:Replica, delta:Delta):Promise<Replica> {
  if (!Number.isSafeInteger(delta.rev) || delta.rev < 0) throw Error('Invalid version')
  if (delta.rev === local.base.rev) {
    return {saved:local.base.saved,skips:local.base.skips,base:local.base,history:local.history.slice(0,local.base.total)}
  }
  const {rev,total,saved,skips,blocks} = delta
  if (total === undefined || !Number.isSafeInteger(total) || total < 0 || !saved || !Array.isArray(skips) || skips.length > 12 ||
    !skips.every(id=>typeof id==='string') || !Array.isArray(blocks)) throw Error('Incomplete response')
  const start = blocks[0]?.[0] ?? Math.ceil(total/blockSize)
  const history = local.history.slice(0,Math.min(local.base.total,start*blockSize))
  for (const [i,data] of blocks) {
    if (i*blockSize !== history.length) throw Error('Missing history block')
    history.push(...await unpack(data))
  }
  if (history.length !== total || new Set(history.map(a=>a.uid)).size !== total) throw Error('Invalid count')
  const progress = migrateProgress(validateProgress({history,saved}))
  return {...progress,skips,base:{rev,total,saved:progress.saved,skips}}
}

export async function synchronize(local:Replica, remote:Remote, verify=false):Promise<Replica> {
  for (let attempt=0;attempt<4;attempt++) {
    const delta = await remote.pull(verify ? 0 : local.base.rev)
    if (!verify && delta.rev === local.base.rev && !dirty(local)) return local
    // rusege_pull returns a full snapshot on rollback. Do not fill in
    // missing blocks from an unrelated, newer revision on this device.
    const rollback = delta.rev < local.base.rev
    const cloud = await restore(verify || rollback ? initial({history:[],saved:[]}) : local,delta)
    const history = union(cloud.history,local.history)
    const saved = bookmarks(rollback ? [] : local.base.saved,local.saved,cloud.saved)
    const skips = !rollback && same(local.skips,local.base.skips) ? cloud.skips : local.skips
    const total = history.length
    if (total === cloud.history.length && same(saved,cloud.saved) && same(skips,cloud.skips)) return {...cloud,history}

    // Chronological inserts (offline devices, older imports) can shift subsequent blocks.
    let start = Math.ceil(total/blockSize)
    if (total !== cloud.history.length) {
      const first = history.findIndex((a,i)=>a.uid !== cloud.history[i]?.uid)
      start = Math.floor(first/blockSize)
    }
    const blocks:string[] = []
    for (let i=start*blockSize;i<total;i+=blockSize)
      blocks.push(await pack(history.slice(i,i+blockSize)))
    const rev = await remote.push({expected:cloud.base.rev,total,saved,skips,start,blocks})
    if (rev === -1) continue
    if (rev !== cloud.base.rev+1) throw Error('Unexpected version')
    return {history,saved,skips,base:{rev,total,saved,skips}}
  }
  throw Error('Concurrent update')
}
