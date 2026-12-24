import assert from 'node:assert/strict'
import { db as fake, store, FieldValue } from './fake-db.js'
import { makeCourses } from './courses.js'
import { moveScreenMemory } from './reviewMove.js'

const db = fake as never
const unit = (id: string) => ({ id, type: 'unit', title: id })
const lesson = (id: string, ...steps: string[]) => ({ id, type: 'lesson', title: id, steps: steps.map((s) => ({ id: s, kind: 'gap' })) })
const loose = (s: string) => ({ id: 'b1', type: 'screen', title: '', steps: [{ id: s, kind: 'gap' }] })
const mem = { s: 5, d: 4, last: 1000, n: 3, l: 1, st: 2 }
const rec = { key: 'screen:c:L1:e1', kind: 'screen', text: 't', tr: 'L1', unit: 'U1', s: 70, due: 2000, seen: 1000, ok: 2, bad: 1, hist: [], f: mem }
const items = () => store.get('review/st1').items
const reset = () => store.set('review/st1', { items: { [rec.key]: structuredClone(rec) } })
const start = { items: [unit('U1'), lesson('L1', 'e1'), unit('U2'), lesson('L2')] as never, loose: [] }
const moved = { items: [unit('U1'), lesson('L1'), unit('U2'), lesson('L2', 'e1')] as never, loose: [] }

// другой урок и Chapter: новый ключ и подписи, остальное без изменений
reset()
assert.equal((await moveScreenMemory(db, 'c', start, moved)).length, 1)
assert.deepEqual(items(), { 'screen:c:L2:e1': { ...rec, key: 'screen:c:L2:e1', tr: 'L2', unit: 'U2' } })

// через доску, двумя сохранениями
reset()
const board = { items: [unit('U1'), lesson('L1'), unit('U2'), lesson('L2')] as never, loose: [loose('e1')] as never }
assert.equal((await moveScreenMemory(db, 'c', start, board)).length, 0)
assert.equal((await moveScreenMemory(db, 'c', board, moved)).length, 1)
assert.deepEqual(items()['screen:c:L2:e1'].f, mem)

// ничего не переезжало и чужой курс
reset()
assert.equal((await moveScreenMemory(db, 'c', start, start)).length, 0)
assert.equal((await moveScreenMemory(db, 'other', start, moved)).length, 0)
assert.ok(items()[rec.key])
// то же самое через обычное сохранение курса
store.clear(); reset()
const C = makeCourses({ db: fake, FieldValue })
await C.put('tg:1', 'c', { title: 'К', ...start })
await C.put('tg:1', 'c', { title: 'К', ...moved })
assert.deepEqual(items()['screen:c:L2:e1'].f, mem)
assert.equal(items()[rec.key], undefined)
console.log('reviewMove: ok')
