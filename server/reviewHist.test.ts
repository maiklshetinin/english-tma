// Полная история ответов: один документ на пользователя, без повторов, архив при переполнении, перенос старого формата
import assert from 'node:assert/strict'
import { db, store, masks, FieldValue } from './fake-db.js'
import { makeReview } from './review.js'
import { histKey, getHist, moveHist, migrateHist, dropHist, planHist } from './reviewHist.js'

const review = makeReview({ db, FieldValue }), t = { uid: 'tg:1', role: 'teacher' } as never
const who = 'teacher_tg:1'
const h = (n: number, lesson?: string) => ({ t: n, ok: true, ex: 'x', ...(lesson ? { lesson } : {}) })
const item = (key: string, from: number, to: number) => ({ key, kind: 'word', text: key, tr: '', s: 1, due: 0, seen: 0, ok: 0, bad: 0, hist: Array.from({ length: to - from + 1 }, (_, i) => h(to - i)) })
const save = (...list: ReturnType<typeof item>[]) => review.save(t, { items: Object.fromEntries(list.map((x) => [x.key, x])) })
const docs = () => [...store.keys()].filter((k) => k.startsWith('reviewHist/'))

await save(item('cat', 1, 20), item('dog', 1, 3)); await save(item('cat', 11, 30))
assert.deepEqual(docs(), [`reviewHist/${who}`])
assert.equal((await review.history(t, 'cat')).hist.length, 30)
assert.equal((await review.history(t, 'dog')).hist.length, 3)
assert.equal((await review.get(t)).items.cat.hist.length, 8)

// скачивается только нужное слово, а не весь документ
masks.length = 0
await review.history(t, 'dog'); await save(item('dog', 4, 4))
assert.ok(masks.length === 2 && masks.every((m) => m.join() === `parts,size,h.${histKey('dog')}`))
assert.equal((await review.history(t, 'dog')).hist.length, 4)

await moveHist(db, who, [['dog', 'fox']])
assert.equal((await getHist(db, who, 'dog')).length, 0)
assert.equal((await getHist(db, who, 'fox')).length, 4)

await review.remove(t, { keys: ['cat'] })
assert.equal((await getHist(db, who, 'cat')).length, 0)
assert.equal((await getHist(db, who, 'fox')).length, 4)

// переполнение: старое уходит в архив, читается всё вместе
const big = 'я'.repeat(120)
for (let part = 0; part < 6; part++) await db.runTransaction(async (tx: never) => {
  const write = await planHist(tx, db, who, { [histKey('big')]: Array.from({ length: 1000 }, (_, i) => h(part * 1000 + i, big)) })
  write()
})
assert.ok(store.get(`reviewHist/${who}`).parts >= 1)
assert.ok(docs().every((k) => Buffer.byteLength(JSON.stringify(store.get(k))) < 1_000_000))
assert.equal((await getHist(db, who, 'big')).length, 6000)
await dropHist(db, who)
assert.equal(docs().length, 0)

// старый формат → новый; повторный запуск ничего не делает
for (const key of ['a', 'b']) store.set(`reviewHist/${who}~${histKey(key)}`, { who, key, h: [h(1), h(2)] })
assert.equal(await migrateHist(db), 2)
assert.deepEqual(docs(), [`reviewHist/${who}`])
assert.equal((await getHist(db, who, 'a')).length, 2)
assert.equal(await migrateHist(db), 0)
console.log('reviewHist: ok')
