import test from 'node:test'
import assert from 'node:assert/strict'
import {paperPool} from '../engine/paper.ts'
import {diversity} from '../engine/diversity.ts'
const group=n=>paperPool.filter(q=>q.taskNumber===9&&q.paper.keys[0].length===n)
test('Серия однотипных ключей по номеру повышает приоритет контрпримера. Повторы и другие номера не создают серию',()=>{
  const [a,b,c,d]=group(2)
  const different=group(3)[0]
  const row=q=>({task:9,id:q.id})
  const history=[a,b,c].map(row)
  const bias=diversity(history)
  assert.ok(bias(different)>bias(d))
  assert.equal(bias(paperPool.find(q=>q.taskNumber===10)),0)
  assert.equal(diversity([a,a,a].map(row))(different),0)
  assert.equal(diversity([])(different),0)
  assert.equal(bias({...different,key:'pending'}),0)
})
