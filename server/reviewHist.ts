// Полная история ответов: ОДИН документ на пользователя — reviewHist/<кто>, поле h: { <sha1 ключа>: [ответы] }. В review остаются последние ответы (для расчётов).
// Документ Firestore — не больше 1 МБ, поэтому переполненное поле h целиком уезжает в reviewHist/<кто>/reviewHistOld/<номер>, а в главном копится дальше.
import { createHash } from 'node:crypto'
import type { Firestore, Transaction, DocumentReference } from 'firebase-admin/firestore'
import type { ReviewHist } from './review.js'

type Map_ = Record<string, ReviewHist[]>
export interface HistDoc { h: Map_; parts: number }
export const HIST_DOC_MAX = 700_000          // байт по оценке через JSON; с запасом до 1 МБ

export const histKey = (key: string) => createHash('sha1').update(key).digest('hex')
export const histRef = (db: Firestore, who: string) => db.collection('reviewHist').doc(who)
const partRef = (db: Firestore, who: string, n: number) => db.collection(`reviewHist/${who}/reviewHistOld`).doc(String(n))

const same = (x: ReviewHist) => `${x.t}|${x.ex}|${x.ok}`
/** Только те ответы из add, которых ещё нет в list */
const fresh = (list: ReviewHist[], add: ReviewHist[]) => { const seen = new Set(list.map(same)); return add.filter((x) => !seen.has(same(x)) && !!seen.add(same(x))) }

export async function readHist(tx: Transaction, db: Firestore, who: string): Promise<HistDoc> {
  const d = (await tx.get(histRef(db, who))).data()
  return { h: (d?.h ?? {}) as Map_, parts: (d?.parts ?? 0) as number }
}

/** Дописать ответы (ключи карты — уже sha1) в прочитанный документ; переполнился — старое в архив */
export function writeHist(tx: Transaction, db: Firestore, who: string, cur: HistDoc, add: Map_): void {
  let h: Map_ = { ...cur.h }, parts = cur.parts
  const added: Map_ = {}
  for (const [k, list] of Object.entries(add)) {
    const n = fresh(h[k] ?? [], list)
    if (n.length) { added[k] = n; h[k] = [...(h[k] ?? []), ...n] }
  }
  if (!Object.keys(added).length) return
  if (Object.keys(cur.h).length && Buffer.byteLength(JSON.stringify(h)) > HIST_DOC_MAX) {
    tx.set(partRef(db, who, ++parts), { h: cur.h })
    h = added
  }
  tx.set(histRef(db, who), { h, parts })
}

/** Главный документ и все архивные части (старые первыми) */
async function readAll(tx: Transaction, db: Firestore, who: string): Promise<{ ref: DocumentReference; h: Map_; parts: number }[]> {
  const main = await readHist(tx, db, who), out = []
  for (let n = 1; n <= main.parts; n++) {
    const ref = partRef(db, who, n)
    out.push({ ref, h: ((await tx.get(ref)).data()?.h ?? {}) as Map_, parts: 0 })
  }
  return [...out, { ref: histRef(db, who), ...main }]
}

/** Вся история одного слова / упражнения, новые сверху */
export async function getHist(db: Firestore, who: string, key: string): Promise<ReviewHist[]> {
  const k = histKey(key)
  let list: ReviewHist[] = []
  await db.runTransaction(async (tx) => {
    list = []
    for (const d of await readAll(tx, db, who)) list.push(...fresh(list, d.h[k] ?? []))
  })
  return list.sort((a, b) => b.t - a.t)
}

/** Упражнение переехало: история переходит на новый ключ (пары [старый, новый]) */
export async function moveHist(db: Firestore, who: string, pairs: [string, string][]): Promise<void> {
  if (!pairs.length) return
  await db.runTransaction(async (tx) => {
    for (const d of await readAll(tx, db, who)) {
      let changed = false
      for (const [from, to] of pairs) {
        const a = histKey(from), b = histKey(to)
        if (!d.h[a]) continue
        d.h[b] = [...(d.h[b] ?? []), ...fresh(d.h[b] ?? [], d.h[a])]
        delete d.h[a]; changed = true
      }
      if (changed) tx.set(d.ref, { h: d.h }, { mergeFields: ['h'] })
    }
  })
}

/** Удалить историю: всю у пользователя или только по перечисленным ключам */
export async function dropHist(db: Firestore, who: string, keys?: string[]): Promise<void> {
  await db.runTransaction(async (tx) => {
    const docs = await readAll(tx, db, who)
    for (const d of docs) {
      if (!keys) { tx.delete(d.ref); continue }
      let changed = false
      for (const k of keys.map(histKey)) if (d.h[k]) { delete d.h[k]; changed = true }
      if (changed) tx.set(d.ref, { h: d.h }, { mergeFields: ['h'] })
    }
  })
}

/** Переезд со старого формата (документ на каждое слово: <кто>~<sha1>, поля who, key, h). Запускается при старте сервера;
 *  когда старых документов нет, это один пустой запрос. Перенос и удаление — в одной транзакции, поэтому прерывать безопасно. */
export async function migrateHist(db: Firestore): Promise<number> {
  const old = (await db.collection('reviewHist').where('key', '>=', '').get()).docs
  const byUser = new Map<string, DocumentReference[]>()
  for (const d of old) { const who = d.get('who') as string; byUser.set(who, [...(byUser.get(who) ?? []), d.ref]) }
  let count = 0
  for (const [who, refs] of byUser) {
    for (let i = 0; i < refs.length; i += 100) {
      await db.runTransaction(async (tx) => {
        const cur = await readHist(tx, db, who), add: Map_ = {}, done: DocumentReference[] = []
        for (const ref of refs.slice(i, i + 100)) {
          const d = (await tx.get(ref)).data()
          if (!d) continue
          add[histKey(d.key)] = (d.h ?? []) as ReviewHist[]; done.push(ref)
        }
        writeHist(tx, db, who, cur, add)
        done.forEach((r) => tx.delete(r))
      })
      count += Math.min(100, refs.length - i)
    }
  }
  return count
}
