import type { Attempt } from '../engine/model.ts'

export const blockSize = 128

// Intern repeated card metadata. UUIDs are stored as 16 raw bytes, outside the
// gzip stream. Nonstandard IDs from old JSON exports are preserved verbatim.
type Card = [string, Attempt['task'], string[], string[]?, Pick<Attempt,'confidence'|'hintUsed'|'trial'|'goalsWon'|'notes'|'paced'|'stressRound'>?]
type Row = [number, number, number, boolean, Attempt['mistakes'], string?]
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/
export async function pack(history: Attempt[]) {
  const cards: Card[] = []
  const ids: number[] = []
  const indexes = new Map<string, number>()
  let date = 0
  const rows = history.map(({id, task, tags, facets, confidence, hintUsed, trial, goalsWon, notes, paced, stressRound, uid, seconds, date: time, correct, mistakes}) => {
    const card: Card = facets?[id,task,tags,facets]:[id, task, tags]
    if(confidence||hintUsed!==undefined||trial||goalsWon||notes||paced||stressRound)card[4]={confidence,hintUsed,trial,goalsWon,notes,paced,stressRound}
    const key = JSON.stringify(card)
    if (!indexes.has(key)) indexes.set(key, cards.push(card)-1)
    const row: Row = [indexes.get(key)!, time-date, seconds, correct, mistakes]
    date = time
    if (uuid.test(uid)) {
      for (const pair of uid.replaceAll('-', '').match(/../g)!) ids.push(parseInt(pair,16))
    } else row.push(uid)
    return row
  })
  const stream = new Blob([JSON.stringify([cards,rows])]).stream().pipeThrough(new CompressionStream('gzip'))
  const payload = new Uint8Array(await new Response(stream).arrayBuffer())
  let data = String.fromCharCode(1, ids.length >> 8, ids.length & 255, ...ids)
  for (const byte of payload) data += String.fromCharCode(byte)
  return btoa(data)
}

export async function unpack(payload: string): Promise<Attempt[]> {
  const bytes = Uint8Array.from(atob(payload), c => c.charCodeAt(0))
  if (bytes[0] !== 1) throw Error('Неизвестный формат истории')
  const boundary = 3 + bytes[1]*256 + bytes[2]
  const stream = new Blob([bytes.slice(boundary)]).stream().pipeThrough(new DecompressionStream('gzip'))
  const [cards, rows]: [Card[], Row[]] = await new Response(stream).json()
  let date = 0, pos = 3
  const history = rows.map(([card, delta, seconds, correct, mistakes, legacy]) => {
    const [id,task,tags,facets,meta] = cards[card]
    let uid = legacy
    if (uid == null) {
      const hex = Array.from(bytes.subarray(pos,pos+16), b => b.toString(16).padStart(2,'0')).join('')
      uid = [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-')
      pos += 16
    }
    date += delta
    return {...meta,id,task,tags,uid,seconds,date,correct,mistakes,...(facets?{facets}:{})}
  })
  if (pos !== boundary || !history.length || history.length > blockSize) throw Error('Повреждённый блок')
  return history
}
