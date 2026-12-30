// Полная история ответов: документ reviewHist/<кто>~<sha1 ключа>, по одному на слово / упражнение. В review остаются последние ответы (для расчётов).
import { createHash } from 'node:crypto'
import type { Firestore } from 'firebase-admin/firestore'

export const histRef = (db: Firestore, who: string, key: string) => db.collection('reviewHist').doc(`${who}~${createHash('sha1').update(key).digest('hex')}`)

/** Удалить историю: всю у пользователя или только по перечисленным ключам */
export async function dropHist(db: Firestore, who: string, keys?: string[]): Promise<void> {
  const refs = keys ? keys.map((k) => histRef(db, who, k)) : (await db.collection('reviewHist').where('who', '==', who).get()).docs.map((d) => d.ref)
  for (let i = 0; i < refs.length; i += 400) { const b = db.batch(); refs.slice(i, i + 400).forEach((r) => b.delete(r)); await b.commit() }
}
