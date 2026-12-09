// Список учеников одним документом (07.12.2026): studentsView/all = { v: 1, alive: { <id>: Student }, archived: { <id>: ArchivedStudent } }.
// Раньше «Главная» и «Ученики» на каждом холодном старте сервера читали все записи учеников (~30 документов).
// Документ — производная копия: правда по-прежнему в students/<id>. Нет документа (или он без метки v, или в нём запись без имени) — копия собирается
// из учеников в транзакции и сохраняется (и заново — раз в 6 часов, на случай правок мимо сервера). Любая правка ученика обновляет копию (students.ts), а правки из login.ts и content.ts — сбрасывают или правят её.
import type { Firestore, FieldValue as FV } from 'firebase-admin/firestore'
import { cached, dropCache } from './cache.js'
import type { ArchivedStudent, Student, StudentDoc } from './types.js'

// Что отдаём на сайт (без служебных полей)
export const pub = (id: string, x: StudentDoc): Student => ({
  id, name: x.name, level: x.level, color: x.color, username: x.username || '', streak: x.streak ?? 0, coins: x.coins ?? 0,
  status: x.status || 'invited', tgId: x.tgId ?? null, photoUrl: x.photoUrl || '', price: x.price ?? 0, priceHistory: x.priceHistory ?? [{ from: '', price: x.price ?? 0 }], payment: x.payment,
  lastSeenAt: typeof x.lastSeenAt === 'number' ? x.lastSeenAt : null,
})
export const iso = (t: unknown): string | null => (t && typeof (t as any).toDate === 'function' ? (t as any).toDate().toISOString() : null)   // Timestamp → ISO
const clean = <T>(x: T): T => JSON.parse(JSON.stringify(x))        // Firestore не принимает undefined

export const VIEW_KEY = 'students:view'
const VIEW_TTL = 6 * 3_600_000          // копия старше — пересобираем: правку учеников руками в консоли Firebase она подхватит не позже чем через 6 часов
export const viewRef = (db: Firestore) => db.collection('studentsView').doc('all')
const archivedPub = (id: string, x: StudentDoc, archivedAt: string | null): ArchivedStudent => ({ ...pub(id, x), archivedAt })

/** сбросить копию списка учеников (для правок учеников вне students.ts): соберётся заново при следующем чтении */
export const viewDrop = async (db: Firestore) => { try { await viewRef(db).delete() } catch (e) { console.error('studentsView: копия не сброшена:', (e as Error).message) } finally { dropCache(db, VIEW_KEY) } }

export function makeStudentsView(db: Firestore, FieldValue: Pick<typeof FV, 'delete'>) {
  const ref = () => viewRef(db)
  const by = (a: { id: string }, b: { id: string }) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  type View = { alive: Student[]; archived: ArchivedStudent[] }
  const parse = (d: Record<string, unknown>): View | null => {
    if (d.v !== 1 || !(Date.now() - Number(d.at) < VIEW_TTL)) return null
    const alive = Object.entries((d.alive ?? {}) as Record<string, Student>), archived = Object.entries((d.archived ?? {}) as Record<string, ArchivedStudent>)
    if ([...alive, ...archived].some(([, x]) => !x?.name)) return null          // запись без имени — копию испортили частичной правкой
    return { alive: alive.map(([id, x]) => ({ ...x, id })).sort(by), archived: archived.map(([id, x]) => ({ ...x, id })).sort(by) }
  }
  /** Ученики: активные и архивные — из одного документа (1 чтение); нет копии — собираем из записей и сохраняем */
  const read = async (): Promise<View> => (await cached(db, VIEW_KEY, async () => {
    const s = await ref().get(), v = s.exists ? parse(s.data() as Record<string, unknown>) : null
    if (v) return { size: 1, v }
    let built: View = { alive: [], archived: [] }, n = 0
    await db.runTransaction(async (tx) => {
      const q = await tx.get(db.collection('students')); n = q.docs.length
      const alive: Record<string, Student> = {}, archived: Record<string, ArchivedStudent> = {}
      for (const d of q.docs as { id: string; data: () => unknown; get: (f: string) => unknown }[]) { const x = d.data() as StudentDoc; if (x.archived) archived[d.id] = archivedPub(d.id, x, iso(d.get('archivedAt'))); else alive[d.id] = pub(d.id, x) }
      tx.set(ref(), clean({ v: 1, at: Date.now(), alive, archived }))
      built = { alive: Object.entries(alive).map(([id, x]) => ({ ...x, id })).sort(by), archived: Object.entries(archived).map(([id, x]) => ({ ...x, id })).sort(by) }
    })
    return { size: 1 + n, v: built }
  })).v
  // Правки копии. Не вышло записать — копию стираем (соберётся заново), чтобы не осталось устаревшей.
  const safe = async (fn: () => Promise<unknown>) => { try { await fn() } catch (e) { console.error('studentsView: правка не записана, копия сброшена:', (e as Error).message); await ref().delete().catch(() => undefined) } finally { dropCache(db, VIEW_KEY) } }
  const merge = (m: Record<string, unknown>) => ref().set(clean(m), { merge: true })
  return {
    read,
    /** активный ученик создан или записан целиком */
    put: (s: Student) => safe(() => merge({ alive: { [s.id]: s } })),
    /** поля активного ученика (монеты, «в сети») */
    patch: (id: string, fields: Partial<Student>) => safe(() => merge({ alive: { [id]: fields } })),
    /** в архив */
    archive: (id: string, x: StudentDoc, at: string) => safe(() => ref().set({ alive: { [id]: FieldValue.delete() }, archived: { [id]: clean(archivedPub(id, x, at)) } }, { merge: true })),
    /** из архива */
    restore: (s: Student) => safe(() => ref().set({ alive: { [s.id]: clean(s) }, archived: { [s.id]: FieldValue.delete() } }, { merge: true })),
    /** удалён навсегда */
    remove: (id: string) => safe(() => ref().set({ alive: { [id]: FieldValue.delete() }, archived: { [id]: FieldValue.delete() } }, { merge: true })),
    /** сбросить копию: пересоберётся при следующем чтении */
    drop: () => safe(() => ref().delete()),
  }
}
