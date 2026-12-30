// Полная история ответов: копится сверх 8 в записи, без повторов, удаляется вместе со словом
import assert from 'node:assert/strict'
import { db, store, FieldValue } from './fake-db.js'
import { makeReview } from './review.js'

const review = makeReview({ db, FieldValue }), t = { uid: 'tg:1', role: 'teacher' } as never
const h = (n: number) => ({ t: n, ok: true, ex: 'x' })
const save = (from: number, to: number) => review.save(t, { items: { cat: { key: 'cat', kind: 'word', text: 'cat', tr: '', s: 1, due: 0, seen: 0, ok: 0, bad: 0, hist: Array.from({ length: to - from + 1 }, (_, i) => h(to - i)) } } })
await save(1, 20); await save(11, 30)
assert.equal((await review.history(t, 'cat')).hist.length, 30)
assert.equal((await review.get(t)).items.cat.hist.length, 8)
await review.remove(t, { keys: ['cat'] })
assert.equal([...store.keys()].filter((k) => k.startsWith('reviewHist/')).length, 0)
console.log('reviewHist: ok')
