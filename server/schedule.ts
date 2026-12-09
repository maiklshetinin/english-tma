// Расписание: уроки и недели. Неделя появляется в базе с первым уроком и исчезает с последним; листать можно любые недели. Сайт НЕ ходит в Firestore напрямую — только через эти функции.
// Тест: node schedule.test.mjs
//
// Что лежит в базе:
//  • lessons/<id>   — сущность УРОКА: { date, hour, weekStart, studentIds: [...], createdBy, createdAt }.
//                     Учеников в уроке может быть несколько (групповое занятие) — это просто массив studentIds.
//  • schedule/<понедельник недели, YYYY-MM-DD> — НЕДЕЛЯ: { weekStart, slots: { "2026-10-26_09": "<lessonId>", … } }.
//                     Ключ слота — дата и час, значение — id урока. Один слот = один урок (преподаватель один).
//                     + lessons: { <id урока>: копия урока (дата, час, ученики, проведён, цены, отмены, заметка…) } — копия для быстрого чтения недели одним документом
//                     (07.12.2026). Появляется при первом чтении недели; дальше каждая правка урока обновляет её в той же транзакции. Правда — в lessons/<id>:
//                     сломалась копия — удалите поле lessons у документа недели, она соберётся заново.
// «Текущая» и «следующая» неделя вычисляются по дате (часовой пояс SCHEDULE_TZ), поэтому ничего не нужно «переносить»:
// в понедельник следующая неделя сама становится текущей, а старые недели остаются в базе как история.
import type { Firestore, FieldValue as FV, Transaction, DocumentReference } from 'firebase-admin/firestore'
import { fail } from './login.js'
import { priceAt } from './price.js'
import { STICKER_COLORS } from './types.js'
import type { DoneInput, Lesson, LessonDoc, LessonInput, ScheduleResponse, ScheduleWeek, SlotInput, StudentsInput, TokenUser, WeekDoc, CancelInput, DetailsInput, StickerColor } from './types.js'

export const HOUR_MIN = 8, HOUR_MAX = 22                 // как в таблице на сайте: 08:00 … 22:00
const ID = /^[\w-]{1,64}$/
const MAX_GROUP = 12
const WINDOW_DAYS = 730                                 // уроки можно ставить на ±2 года от текущей недели

const pad = (n: number) => String(n).padStart(2, '0')
const toYmd = (d: Date) => d.toISOString().slice(0, 10)
const parseYmd = (s: unknown): Date | null => {                                  // 'YYYY-MM-DD' → Date (UTC, полночь) или null, если даты не существует
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null
  const d = new Date(s + 'T00:00:00Z')
  return Number.isNaN(d.getTime()) || toYmd(d) !== s ? null : d
}
export const addDays = (s: string, n: number) => { const d = parseYmd(s)!; d.setUTCDate(d.getUTCDate() + n); return toYmd(d) }
export const weekStartOf = (s: string) => addDays(s, -((parseYmd(s)!.getUTCDay() + 6) % 7))      // понедельник той недели, где лежит дата
export const todayIn = (tz: string, now: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
export const slotKey = (date: string, hour: number) => `${date}_${pad(hour)}`

const canceledOf = (x: Pick<LessonDoc, 'studentIds' | 'canceled'>) => Object.fromEntries(Object.entries(x.canceled ?? {}).filter(([k]) => x.studentIds.includes(k)))   // только ученики этого урока
export const MINUTES = [0, 15, 30, 45]
const NOTE_MAX = 300
const pub = (id: string, x: Pick<LessonDoc, 'date' | 'hour' | 'studentIds' | 'done' | 'prices' | 'names' | 'canceled' | 'minute' | 'note' | 'trial' | 'color'>): Lesson => {
  const canceled = canceledOf(x)
  return { id, date: x.date, hour: x.hour, studentIds: [...x.studentIds], done: !!x.done, ...(x.done ? { prices: { ...(x.prices ?? {}) } } : {}),
    ...(x.names && Object.keys(x.names).length ? { names: { ...x.names } } : {}), ...(Object.keys(canceled).length ? { canceled } : {}),
    ...(x.minute ? { minute: x.minute } : {}), ...(x.note ? { note: x.note } : {}), ...(x.trial ? { trial: true } : {}), ...(x.trial && x.color ? { color: x.color } : {}) }
}
const byTime = (a: Lesson, b: Lesson) => a.date.localeCompare(b.date) || a.hour - b.hour
/** Урок глазами ученика: только он сам, только его цена и отметка «отменил»; без заметки преподавателя и чужих имён. */
const forStudent = (l: Lesson, me: string): Lesson => {
  const { names: _n, note: _note, canceled, prices, ...rest } = l
  return { ...rest, studentIds: [me], ...(prices ? { prices: me in prices ? { [me]: prices[me] } : {} } : {}), ...(canceled?.[me] ? { canceled: { [me]: canceled[me] } } : {}) }
}
const HISTORY_MAX = 1000
/** Копия урока внутри документа недели (07.12.2026): всё, что нужно pub() и heal(); без служебных createdBy/createdAt/doneAt и пустых полей. */
const EMB = ['date', 'hour', 'weekStart', 'studentIds', 'trial', 'color', 'done', 'prices', 'names', 'canceled', 'minute', 'note'] as const
const emb = (x: Partial<LessonDoc>) => Object.fromEntries(EMB.filter((k) => x[k] !== undefined && x[k] !== null).map((k) => [k, x[k]])) as Partial<LessonDoc>
/** копия недели сходится со слотами: те же уроки (дрейф ловим здесь — иначе неделя пересоберётся из уроков) */
const sameIds = (lm: Record<string, unknown>, slots: Record<string, string>) => { const a = Object.keys(lm).sort(), b = Object.values(slots).sort(); return a.length === b.length && a.every((x, i) => x === b[i]) }

import { cached, dropCache } from './cache.js'
import { makeStudentsView } from './studentsView.js'
export interface ScheduleDeps { db: Firestore; FieldValue: Pick<typeof FV, 'serverTimestamp' | 'delete'>; tz?: string; now?: () => Date }

export function makeSchedule({ db, FieldValue, tz = 'Europe/Moscow', now = () => new Date() }: ScheduleDeps) {
  const lessons = () => db.collection('lessons'), weeks = () => db.collection('schedule'), students = () => db.collection('students')
  let earn: { at: number; by: Record<string, Record<string, number>> } | null = null      // запас для earnings()
  const EARN_MS = 30 * 60_000
  let warnedIdx = false
  const liveWeeks = () => { const w = weekStartOf(todayIn(tz, now())); return [w, addDays(w, 7)] }   // [текущая, следующая]
  // Кэш (cache.ts): уроки недели читаем из базы один раз, дальше — из памяти; правка урока сбрасывает только свою неделю (touch).
  // Тут же — история ученика ('hist:'), список недель ('weeks') и доход (earn): их сбрасывает любая правка уроков.
  type WeekRow = { id: string; data: LessonDoc }
  // Уроки недели (07.12.2026): лежат ещё и внутри документа недели schedule/<ws>.lessons — читаем одним документом вместо ~40 уроков.
  // Копию ведут все правки уроков в той же транзакции (weekLoader); нет копии (старая неделя) или она не сходится со слотами — собираем из уроков
  // и сохраняем (в транзакции, чтобы правка не проскочила между чтением и записью). Источник правды — по-прежнему коллекция lessons.
  const weekData = async (ws: string): Promise<WeekRow[]> => (await cached(db, 'w:' + ws, async () => {
    const ref = weeks().doc(ws), snap = await ref.get()
    const lm = snap.get('lessons') as Record<string, Partial<LessonDoc>> | undefined, slots = (snap.get('slots') || {}) as Record<string, string>
    if (snap.exists && lm && sameIds(lm, slots)) return { size: 1, rows: Object.entries(lm).map(([id, data]) => ({ id, data: data as LessonDoc })) }
    if (!snap.exists) { const q = await lessons().where('weekStart', '==', ws).get(); return { size: 1 + q.docs.length, rows: q.docs.map((d) => ({ id: d.id, data: d.data() as LessonDoc })) } }
    let rows: WeekRow[] = [], n = 0
    await db.runTransaction(async (tx) => {
      const s2 = await tx.get(ref), q = await tx.get(lessons().where('weekStart', '==', ws))
      rows = q.docs.map((d: { id: string; data: () => unknown }) => ({ id: d.id, data: d.data() as LessonDoc })); n = q.docs.length
      if (s2.exists && rows.length) tx.set(ref, { weekStart: ws, slots: s2.get('slots') || {}, lessons: Object.fromEntries(rows.map((r) => [r.id, emb(r.data)])) })
    })
    return { size: 1 + n, rows }
  })).rows
  const studentsList = makeStudentsView(db, FieldValue)          // активные ученики одним документом (studentsView.ts)
  const aliveIds = async () => new Set((await studentsList.read()).alive.map((x) => x.id))
  // Снимки закрытых месяцев (07.12.2026): lessonMonths/<ГГГГ-ММ> — все уроки месяца как их отдаёт range. Прошлый месяц почти не меняется,
  // поэтому «Информация» и доход читают один документ на месяц, а не все уроки (~70 в месяц). Снимок строится сам при первом чтении;
  // любая правка урока в закрытом месяце удаляет снимок этого месяца (touch) — он построится заново. Текущий и будущие месяцы — как раньше, из недель.
  const snaps = () => db.collection('lessonMonths')
  const dirty = new Set<string>()                  // месяцы, снимок которых надо считать устаревшим, даже если удалить его не вышло
  const curMonth = () => todayIn(tz, now()).slice(0, 7)
  const monthsOfWeek = (ws: string) => [...new Set([ws, addDays(ws, 6)].map((d) => d.slice(0, 7)))]
  async function dropSnaps(yms: string[]): Promise<void> {
    const closed = [...new Set(yms)].filter((ym) => ym < curMonth()); if (!closed.length) return
    closed.forEach((ym) => dirty.add(ym)); dropCache(db, ...closed.map((ym) => 'mon:' + ym))
    await Promise.all(closed.map(async (ym) => { try { await snaps().doc(ym).delete(); dirty.delete(ym) } catch (e) { console.error('lessonMonths: снимок', ym, 'не удалён, будет пересобран:', (e as Error).message) } }))
  }
  const touch = async (...wss: (string | undefined)[]) => { const w = wss.filter(Boolean) as string[]; dropCache(db, 'hist:', 'weeks', 'firstmonth', ...w.map((x) => 'w:' + x)); earn = null; await dropSnaps(w.flatMap(monthsOfWeek)) }
  const touchAll = async (yms: string[] = []) => { dropCache(db, 'w:', 'hist:', 'weeks', 'firstmonth'); earn = null; await dropSnaps(yms) }
  /** Месяц самого раннего урока в базе (1 чтение) — с него начинаются снимки; нет уроков — undefined */
  const firstMonth = async (): Promise<string | undefined> => (await cached(db, 'firstmonth', async () => ({ size: 1, m: ((await lessons().orderBy('date').limit(1).get()).docs[0]?.get('date') as string | undefined)?.slice(0, 7) }))).m

  // Недели читаем и пишем целиком внутри транзакции: сначала все чтения, потом save() — одним махом
  // lessons — копия уроков недели (см. weekData): есть только у собранной недели и сходящаяся со слотами; правка урока обновляет её тут же
  type LoadedWeek = { ref: DocumentReference; ws: string; slots: WeekDoc['slots']; lessons?: Record<string, Partial<LessonDoc>> }
  const weekLoader = (tx: Transaction) => {
    const cache = new Map<string, LoadedWeek>()
    return {
      async get(ws: string): Promise<LoadedWeek> {
        if (!cache.has(ws)) {
          const ref = weeks().doc(ws), s = await tx.get(ref), slots = { ...((s.get('slots') || {}) as WeekDoc['slots']) }, lm = s.get('lessons') as Record<string, Partial<LessonDoc>> | undefined
          cache.set(ws, { ref, ws, slots, ...(lm && sameIds(lm, slots) ? { lessons: { ...lm } } : {}) })
        }
        return cache.get(ws)!
      },
      // Неделя живёт в базе, только пока в ней есть уроки: опустела — документ недели удаляется.
      // fieldsOnly — правка полей урока без слотов: пишем только недели с копией уроков (чтобы не трогать лишнего)
      save(fieldsOnly = false) { for (const w of cache.values()) { if (fieldsOnly && !w.lessons) continue; Object.keys(w.slots).length ? tx.set(w.ref, { weekStart: w.ws, slots: w.slots, ...(w.lessons ? { lessons: w.lessons } : {}) }) : tx.delete(w.ref) } },
    }
  }
  // Окно, в которое можно ставить уроки: от двух лет назад до двух лет вперёд (любые недели, не только текущая и следующая)
  const inWindow = (ws: string) => { const cur = liveWeeks()[0]; return ws >= addDays(cur, -WINDOW_DAYS) && ws <= addDays(cur, WINDOW_DAYS) }
  const slotOf = (input: Partial<SlotInput> | undefined) => {                                // проверка «куда»: дата, час и неделя в пределах окна
    const date = input?.date, hour = input?.hour
    if (typeof date !== 'string' || !parseYmd(date)) throw fail(400, 'bad date')
    if (typeof hour !== 'number' || !Number.isInteger(hour) || hour < HOUR_MIN || hour > HOUR_MAX) throw fail(400, 'bad hour')
    const ws = weekStartOf(date)
    if (!inWindow(ws)) throw fail(400, 'date outside schedule window')
    return { date, hour, ws, key: slotKey(date, hour) }
  }
  const checkId = (id: unknown) => { if ((typeof id !== 'string' && typeof id !== 'number') || !ID.test(String(id))) throw fail(400, 'bad id'); return String(id) }
  // id записи ученика из токена — только если она не в архиве и всё ещё привязана к этому аккаунту; иначе null
  const meOf = async (user: TokenUser): Promise<string | null> => {
    if (user.role !== 'student' || !user.studentId) return null
    const st = await students().doc(String(user.studentId)).get()
    return st.exists && !st.get('archived') && `tg:${st.get('tgId')}` === user.uid ? String(user.studentId) : null
  }

  // Список учеников урока: 1–12 без дублей, каждый существует и не в архиве
  const studentIdsOf = async (raw: unknown): Promise<string[]> => {
    const ids = [...new Set((Array.isArray(raw) ? raw : []).map(checkId))]
    if (!ids.length || ids.length > MAX_GROUP) throw fail(400, `studentIds: 1–${MAX_GROUP}`)
    for (const id of ids) { const st = await students().doc(id).get(); if (!st.exists || st.get('archived')) throw fail(404, 'student not found') }
    return ids
  }

  const nextMonth = (ym: string) => { const [y, m] = ym.split('-').map(Number); return m === 12 ? `${y + 1}-01` : `${y}-${pad(m + 1)}` }
  const monthEnd = (ym: string) => { const [y, m] = ym.split('-').map(Number); return toYmd(new Date(Date.UTC(y, m, 0))) }
  /** Все уроки закрытого месяца (как range): из снимка, нет снимка — читаем уроки месяца и сохраняем его (пустой месяц не сохраняем) */
  const monthLessons = async (ym: string): Promise<Lesson[]> => (await cached(db, 'mon:' + ym, async () => {
    if (!dirty.has(ym)) { const sn = await snaps().doc(ym).get(); if (sn.exists) return { size: 1, ls: sn.get('lessons') as Lesson[] } }
    const docs = (await lessons().where('date', '>=', ym + '-01').where('date', '<=', monthEnd(ym)).get()).docs
    const ls = docs.map((d) => pub(d.id, d.data() as LessonDoc)).sort(byTime)
    if (ls.length) await snaps().doc(ym).set({ ym, n: ls.length, lessons: ls })
    else if (dirty.has(ym)) await snaps().doc(ym).delete().catch(() => undefined)
    dirty.delete(ym)
    return { size: docs.length || 1, ls }
  })).ls.map((l) => ({ ...l }))
  /** Уроки периода из недель (кэш) — для текущего и будущих месяцев; период длиннее 10 недель — напрямую по дате */
  const liveRange = async (a: string, b: string): Promise<Lesson[]> => {
    if ((Date.parse(b) - Date.parse(a)) / 864e5 > 70) return (await lessons().where('date', '>=', a).where('date', '<=', b).get()).docs.map((d) => pub(d.id, d.data() as LessonDoc))
    const wss: string[] = []; for (let ws = weekStartOf(a); ws <= b; ws = addDays(ws, 7)) wss.push(ws)
    return (await Promise.all(wss.map(weekData))).flat().filter((d) => d.data.date >= a && d.data.date <= b).map((d) => pub(d.id, d.data))
  }

  return {
    liveWeeks,

    // Недели, которые есть в базе (в них есть уроки) — по возрастанию. По ним сайт листает назад; вперёд — сколько угодно.
    async weeksList(): Promise<string[]> {
      return cached(db, 'weeks', async () => (await weeks().get()).docs.filter((d) => Object.keys(d.get('slots') || {}).length).map((d) => d.id).sort())
    },

    // Одна неделя целиком (для листания): преподаватель — все уроки; понедельник в формате YYYY-MM-DD
    async week(start: unknown): Promise<ScheduleWeek> {
      const ws = typeof start === 'string' ? start : ''
      if (!parseYmd(ws) || weekStartOf(ws) !== ws) throw fail(400, 'week must be a Monday YYYY-MM-DD')
      const docs = (await weekData(ws)).map((d) => pub(d.id, d.data))
      return { weekStart: ws, lessons: docs.sort(byTime) }
    },

    // Самоочистка: из НЕпроведённых уроков двух живых недель убираем учеников, которых нет среди активных (удалены из базы вручную
    // или в архиве); урок, где никого не осталось, удаляется и освобождает слот. Проведённые уроки — история денег, их не трогаем.
    // Так в расписании не бывает «невидимых» уроков, занимающих ячейку. Возвращает, сколько уроков поправлено.
    // pre — уже прочитанные уроки недель (list читает их сам — чтобы не читать дважды)
    async heal(pre?: Map<string, WeekRow[]>): Promise<number> {
      const alive = await aliveIds()          // ученики — из кэша (раньше читались второй раз при каждом открытии расписания)
      let fixed = 0
      for (const ws of liveWeeks()) {
        for (const d of pre?.get(ws) ?? await weekData(ws)) {
          if (d.data.done || d.data.studentIds.every((x) => alive.has(x))) continue
          const ref = lessons().doc(d.id)
          await db.runTransaction(async (tx) => {
            const l = await tx.get(ref); if (!l.exists || l.get('done')) return
            const rest = (l.get('studentIds') as string[]).filter((x) => alive.has(x))
            if (rest.length === l.get('studentIds').length) return
            fixed++
            const W = weekLoader(tx), w = await W.get(l.get('weekStart')), k = slotKey(l.get('date'), l.get('hour'))
            if (rest.length) { if (w.lessons) w.lessons[d.id] = emb({ ...(l.data() as LessonDoc), studentIds: rest }); tx.update(ref, { studentIds: rest }); W.save(true); return }
            if (w.slots[k] === d.id) delete w.slots[k]
            if (w.lessons) delete w.lessons[d.id]
            tx.delete(ref); W.save()
          })
        }
      }
      if (fixed) await touchAll(liveWeeks().flatMap(monthsOfWeek))
      if (fixed) console.log(`  → расписание: убраны ученики-«сироты» из ${fixed} урок(ов)`)
      return fixed
    },

    // Ученик удалён навсегда: убираем его из ВСЕХ уроков (и прошлых недель). Проведённый урок остаётся как история: id и цена
    // ученика в нём сохраняются, а имя записывается в names, чтобы урок читался. Непроведённый — без него; пустой — удаляется.
    async purgeStudent(studentId: string, name: string): Promise<void> {
      checkId(studentId); const yms = new Set<string>()
      for (const d of (await lessons().where('studentIds', 'array-contains', studentId).get()).docs) {
        yms.add(String(d.get('date')).slice(0, 7))
        await db.runTransaction(async (tx) => {
          const l = await tx.get(d.ref); if (!l.exists) return
          const x = l.data() as LessonDoc
          if (!x.studentIds.includes(studentId)) return
          const W = weekLoader(tx), w = await W.get(x.weekStart), k = slotKey(x.date, x.hour)
          if (x.done) { const names = { ...(x.names ?? {}), [studentId]: name || 'Удалённый ученик' }; if (w.lessons) w.lessons[d.id] = emb({ ...x, names }); tx.update(d.ref, { names }); W.save(true); return }
          const rest = x.studentIds.filter((s) => s !== studentId)
          if (rest.length) { if (w.lessons) w.lessons[d.id] = emb({ ...x, studentIds: rest }); tx.update(d.ref, { studentIds: rest }); W.save(true); return }
          if (w.slots[k] === d.id) delete w.slots[k]
          if (w.lessons) delete w.lessons[d.id]
          tx.delete(d.ref); W.save()
        })
      }
      await touchAll([...yms])
    },

    // Преподаватель — все уроки двух недель; ученик — только свои (и без чужих учеников в списке); остальным — пусто
    // История уроков одного ученика за всё время (для календаря по месяцам): ученик — только свои (как в list), преподаватель — ?studentId.
    // Не больше HISTORY_MAX последних уроков.
    // 07.12.2026: прошлые (закрытые) месяцы — из снимков lessonMonths (общие с «Информацией», по документу на месяц), уроки ученика с начала текущего месяца —
    // запросом array-contains + date (нужен индекс lessons: studentIds + date из firestore.indexes.json). Нет индекса — читаем все уроки ученика, как раньше (дороже).
    async history(user: TokenUser, studentId?: unknown): Promise<Lesson[]> {
      let sid: string | null = null, asStudent = false
      if (user.role === 'teacher') sid = checkId(studentId)
      else { sid = await meOf(user); asStudent = true }
      if (!sid) return []
      const all = (await cached(db, 'hist:' + sid, async () => {
        const pubs = (docs: { id: string; data: () => unknown }[]) => docs.map((d) => pub(d.id, d.data() as LessonDoc))
        const cur = curMonth(); let rows: Lesson[] = [], size = 0
        try {
          const q = await lessons().where('studentIds', 'array-contains', sid!).where('date', '>=', cur + '-01').get()
          rows = pubs(q.docs); size = q.docs.length
          const first = await firstMonth()
          if (first) for (let ym = first; ym < cur; ym = nextMonth(ym)) rows.push(...(await monthLessons(ym)).filter((l) => l.studentIds.includes(sid!)))
        } catch (e) {
          if (!/index/i.test((e as Error).message ?? '')) throw e
          if (!warnedIdx) { warnedIdx = true; console.warn('lessons: нет индекса studentIds + date (firestore.indexes.json) — история ученика читает все его уроки') }
          const q = await lessons().where('studentIds', 'array-contains', sid!).get(); rows = pubs(q.docs); size = q.docs.length
        }
        return { size, rows: rows.sort(byTime).slice(-HISTORY_MAX) }
      })).rows
      return asStudent ? all.map((l) => forStudent(l, sid!)) : all
    },

    // Доход по ученикам (раздел «Ученики»: «за месяц» и «за всё время») — только проведённые уроки, по цене, зафиксированной при отметке;
    // кто отменил — не считаем. Ответ: { id ученика: { 'YYYY-MM': сумма } }. Держим в памяти (EARN_MS), любая правка уроков сбрасывает запас.
    // 07.12.2026: прошлые месяцы — из снимков (один документ на месяц), текущий — из недель; раньше читались все проведённые уроки за всё время.
    // Проведённый урок с датой в будущем месяце сюда попадёт, когда месяц наступит.
    async earnings(): Promise<Record<string, Record<string, number>>> {
      if (earn && Date.now() - earn.at < EARN_MS) return earn.by
      const by: Record<string, Record<string, number>> = {}, cur = curMonth()
      const add = (l: Lesson) => {
        if (!l.done) return
        const m = l.date.slice(0, 7)
        for (const [sid, p] of Object.entries(l.prices ?? {})) {
          if (l.canceled?.[sid] || !(p > 0)) continue
          const x = (by[sid] ??= {}); x[m] = (x[m] ?? 0) + p
        }
      }
      const first = await firstMonth()
      if (first) {
        for (let ym = first; ym < cur; ym = nextMonth(ym)) (await monthLessons(ym)).forEach(add)
        ;(await liveRange(cur + '-01', monthEnd(cur))).forEach(add)
      }
      earn = { at: Date.now(), by }
      return by
    },
    dropEarnings() { earn = null },

    // Все уроки за период (раздел «Информация»: доходы по месяцам и неделям) — только преподавателю.
    // Даты включительно, период — не больше 400 дней. Индекс не нужен: диапазон по одному полю date.
    // 07.12.2026: закрытые (прошлые) месяцы — снимками, по одному документу на месяц; текущий и будущие — из недель, как раньше.
    async range(from: unknown, to: unknown): Promise<Lesson[]> {
      const day = (v: unknown) => { if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v))) throw fail(400, 'bad date'); return v }
      const a = day(from), b = day(to)
      if (a > b || (Date.parse(b) - Date.parse(a)) / 864e5 > 400) throw fail(400, 'bad range')
      const cur = curMonth(), out: Lesson[] = []; let live = ''
      for (let ym = a.slice(0, 7); ym <= b.slice(0, 7); ym = nextMonth(ym)) {
        if (ym < cur) out.push(...(await monthLessons(ym)).filter((l) => l.date >= a && l.date <= b))
        else if (!live) live = ym + '-01' > a ? ym + '-01' : a
      }
      if (live) out.push(...await liveRange(live, b))
      return out.sort(byTime)
    },

    async list(user: TokenUser): Promise<ScheduleResponse> {
      const [cur, next] = liveWeeks()
      let me: string | null = null, pre: Map<string, WeekRow[]> | null = null
      if (user.role === 'teacher') {
        pre = new Map([[cur, await weekData(cur)], [next, await weekData(next)]])
        if (await this.heal(pre)) pre = null                     // что-то поправили — перечитаем свежие
      } else me = await meOf(user)
      const read = async (ws: string): Promise<ScheduleWeek> => {
        if (user.role !== 'teacher' && !me) return { weekStart: ws, lessons: [] }
        let docs = (pre?.get(ws) ?? await weekData(ws)).map((d) => pub(d.id, d.data))
        if (me) docs = docs.filter(l => l.studentIds.includes(me)).map(l => forStudent(l, me!))      // ученик: только он сам и только его цена
        return { weekStart: ws, lessons: docs.sort(byTime) }
      }
      return { current: await read(cur), next: await read(next) }
    },

    // Новый урок в слот. studentIds — один ученик (обычный урок) или несколько (группа).
    // trial: true — стикер-закладка (цвет — color): всегда бесплатный, без учеников, только текст (note); занимает слот, в деньгах не участвует, ученикам не виден.
    async create(input: Partial<LessonInput> | undefined, by: string): Promise<Lesson> {
      const raw = Array.isArray(input?.studentIds) ? input.studentIds : input?.studentId != null ? [input.studentId] : []
      const slot = slotOf(input)
      const trial = input?.trial === true
      const ids = trial ? [] : await studentIdsOf(raw)
      const note = trial && typeof input?.note === 'string' ? input.note.trim().slice(0, NOTE_MAX) : ''
      const color = trial && STICKER_COLORS.includes(input?.color as StickerColor) ? input!.color : undefined
      const minute = MINUTES.includes(input?.minute as number) ? (input!.minute as number) : 0           // можно сразу указать начало внутри часа
      const ref = lessons().doc(), data = { date: slot.date, hour: slot.hour, studentIds: ids, ...(minute ? { minute } : {}), ...(trial ? { trial: true } : {}), ...(note ? { note } : {}), ...(color ? { color } : {}) }
      await db.runTransaction(async (tx) => {
        const W = weekLoader(tx), w = await W.get(slot.ws)
        if (w.slots[slot.key]) throw fail(409, 'slot busy')
        w.slots[slot.key] = ref.id
        if (w.lessons) w.lessons[ref.id] = emb({ ...data, weekStart: slot.ws })
        tx.set(ref, { ...data, weekStart: slot.ws, createdBy: by, createdAt: FieldValue.serverTimestamp() })
        W.save()
      })
      await touch(slot.ws)
      return pub(ref.id, data)
    },

    // Перенос урока в пустой слот (другая неделя тоже можно)
    async move(id: string, input: Partial<SlotInput> | undefined): Promise<Lesson> {
      checkId(id); const slot = slotOf(input); let out: Lesson | undefined, was = ''
      await db.runTransaction(async (tx) => {
        const ref = lessons().doc(id), l = await tx.get(ref)
        if (!l.exists) throw fail(404, 'lesson not found')
        if (l.get('done')) throw fail(409, 'lesson already conducted')
        was = l.get('weekStart')
        const W = weekLoader(tx), from = await W.get(l.get('weekStart')), to = await W.get(slot.ws)
        out = pub(id, { ...(l.data() as LessonDoc), date: slot.date, hour: slot.hour })
        const fromKey = slotKey(l.get('date'), l.get('hour'))
        if (fromKey === slot.key) return                       // уже в этом слоте
        if (to.slots[slot.key]) throw fail(409, 'slot busy')
        delete from.slots[fromKey]
        to.slots[slot.key] = id
        if (from.lessons) delete from.lessons[id]
        if (to.lessons) to.lessons[id] = emb({ ...(l.data() as LessonDoc), date: slot.date, hour: slot.hour, weekStart: slot.ws })
        tx.update(ref, { date: slot.date, hour: slot.hour, weekStart: slot.ws })
        W.save()
      })
      await touch(was, slot.ws)
      return out!
    },

    // Состав урока (группа): новый список учеников целиком — так можно добавить и убрать сразу нескольких.
    // Проведённый урок не меняем (цены уже зафиксированы) — сначала снимите отметку. Пустой урок нельзя: для этого есть «Убрать урок».
    async setStudents(id: string, input: Partial<StudentsInput> | undefined): Promise<Lesson> {
      checkId(id)
      const ids = await studentIdsOf(input?.studentIds); let out: Lesson | undefined, ws = ''
      await db.runTransaction(async (tx) => {
        const ref = lessons().doc(id), l = await tx.get(ref)
        if (!l.exists) throw fail(404, 'lesson not found')
        if (l.get('done')) throw fail(409, 'lesson already conducted')
        if (l.get('trial')) throw fail(409, 'trial lesson has no students')                 // пробный урок всегда бесплатный и без учеников
        const canceled = canceledOf({ studentIds: ids, canceled: l.get('canceled') })      // убранный из урока — и его отметка «отменил» уходит
        const W = weekLoader(tx), w = await W.get(l.get('weekStart'))
        if (w.lessons) w.lessons[id] = emb({ ...(l.data() as LessonDoc), studentIds: ids, canceled })
        tx.update(ref, { studentIds: ids, canceled }); W.save(true)
        out = pub(id, { ...(l.data() as LessonDoc), studentIds: ids, canceled }); ws = l.get('weekStart')
      })
      await touch(ws)
      return out!
    },

    // Начало внутри часа (минута 0/15/30/45 — например, урок в 18:30 в слоте 18:00) и заметка преподавателя. Можно и у проведённого урока.
    async setDetails(id: string, input: Partial<DetailsInput> | undefined): Promise<Lesson> {
      checkId(id)
      const patch: Partial<LessonDoc> = {}
      if (input?.minute !== undefined) { if (!MINUTES.includes(input.minute as number)) throw fail(400, 'minute: 0, 15, 30 or 45'); patch.minute = input.minute }
      if (input?.note !== undefined) { if (typeof input.note !== 'string') throw fail(400, 'note must be string'); patch.note = input.note.trim().slice(0, NOTE_MAX) }
      if (input?.color !== undefined) { if (!STICKER_COLORS.includes(input.color)) throw fail(400, 'color: ' + STICKER_COLORS.join(', ')); patch.color = input.color }      // цвет стикера-закладки
      if (!Object.keys(patch).length) throw fail(400, 'nothing to change')
      let out: Lesson | undefined, ws = ''
      await db.runTransaction(async (tx) => {
        const ref = lessons().doc(id), l = await tx.get(ref)
        if (!l.exists) throw fail(404, 'lesson not found')
        const W = weekLoader(tx), w = await W.get(l.get('weekStart'))
        if (w.lessons) w.lessons[id] = emb({ ...(l.data() as LessonDoc), ...patch })
        tx.update(ref, patch); W.save(true)
        out = pub(id, { ...(l.data() as LessonDoc), ...patch }); ws = l.get('weekStart')
      })
      await touch(ws)
      return out!
    },

    // «Отменил ученик» (по его причине, без оплаты) или вернуть. Урок остаётся в слоте; в группе отмечается каждый ученик отдельно.
    // Проведённый урок не трогаем (цены зафиксированы) — сначала снимите отметку «проведён».
    async setCanceled(id: string, input: Partial<CancelInput> | undefined): Promise<Lesson> {
      checkId(id)
      const sid = checkId(input?.studentId)
      if (typeof input?.canceled !== 'boolean') throw fail(400, 'canceled must be boolean')
      const on = input.canceled; let out: Lesson | undefined, ws = ''
      await db.runTransaction(async (tx) => {
        const ref = lessons().doc(id), l = await tx.get(ref)
        if (!l.exists) throw fail(404, 'lesson not found')
        const d = l.data() as LessonDoc
        if (!d.studentIds.includes(sid)) throw fail(404, 'student not in lesson')
        if (d.done) throw fail(409, 'lesson already conducted')
        const canceled = { ...canceledOf(d) }
        if (on) canceled[sid] = canceled[sid] || now().toISOString(); else delete canceled[sid]
        const W = weekLoader(tx), w = await W.get(d.weekStart)
        if (w.lessons) w.lessons[id] = emb({ ...d, canceled })
        tx.update(ref, { canceled }); W.save(true)
        out = pub(id, { ...d, canceled }); ws = d.weekStart
      })
      await touch(ws)
      return out!
    },

    // Два урока меняются слотами
    async swap(aId: string, bId: string): Promise<void> {
      checkId(aId); checkId(bId)
      if (aId === bId) throw fail(400, 'same lesson')
      let wss: string[] = []
      await db.runTransaction(async (tx) => {
        const [a, b] = [await tx.get(lessons().doc(aId)), await tx.get(lessons().doc(bId))]
        if (!a.exists || !b.exists) throw fail(404, 'lesson not found')
        if (a.get('done') || b.get('done')) throw fail(409, 'lesson already conducted')
        const W = weekLoader(tx), wa = await W.get(a.get('weekStart')), wb = await W.get(b.get('weekStart'))
        const ka = slotKey(a.get('date'), a.get('hour')), kb = slotKey(b.get('date'), b.get('hour'))
        wa.slots[ka] = bId; wb.slots[kb] = aId
        const na = { ...(a.data() as LessonDoc), date: b.get('date'), hour: b.get('hour'), weekStart: b.get('weekStart') }, nb = { ...(b.data() as LessonDoc), date: a.get('date'), hour: a.get('hour'), weekStart: a.get('weekStart') }
        if (wa.lessons) delete wa.lessons[aId]; if (wb.lessons) delete wb.lessons[bId]
        const wOf = (ws: string) => (ws === a.get('weekStart') ? wa : wb)
        if (wOf(na.weekStart).lessons) wOf(na.weekStart).lessons![aId] = emb(na)
        if (wOf(nb.weekStart).lessons) wOf(nb.weekStart).lessons![bId] = emb(nb)
        tx.update(a.ref, { date: b.get('date'), hour: b.get('hour'), weekStart: b.get('weekStart') })
        tx.update(b.ref, { date: a.get('date'), hour: a.get('hour'), weekStart: a.get('weekStart') })
        W.save(); wss = [a.get('weekStart'), b.get('weekStart')]
      })
      await touch(...wss)
    },

    // «Урок проведён» / снять отметку. При отметке цена каждого ученика фиксируется (по истории цен на время урока) и дальше не меняется.
    // Проведённый урок нельзя переносить, менять местами и удалять — сначала снимите отметку.
    async setDone(id: string, input: Partial<DoneInput> | undefined): Promise<Lesson> {
      checkId(id)
      if (typeof input?.done !== 'boolean') throw fail(400, 'done must be boolean')
      const done = input.done; let out: Lesson | undefined, ws = ''
      await db.runTransaction(async (tx) => {
        const ref = lessons().doc(id), l = await tx.get(ref)
        if (!l.exists) throw fail(404, 'lesson not found')
        const d = l.data() as LessonDoc
        if (!!d.done === done) { out = pub(id, d); return }                      // уже в нужном состоянии — ничего не меняем (цены не пересчитываются)
        if (!done && Object.keys(d.names ?? {}).length) throw fail(409, 'lesson has deleted students')   // в уроке ученик, удалённый навсегда: снять отметку — потерять его цену в истории
        if (!done) for (const sid of d.studentIds) {                             // в уроке архивный ученик: без отметки его убрала бы самоочистка — и деньги с ним
          const st = await tx.get(students().doc(sid)); if (!st.exists || st.get('archived')) throw fail(409, 'lesson has archived students')
        }
        const off = canceledOf(d)
        if (done && !d.trial && d.studentIds.every((sid) => off[sid])) throw fail(409, 'all students canceled')     // отменили все — проводить нечего (пробный урок — можно, он без учеников)
        const prices: Record<string, number> = {}
        // отменившие ученики не платят: их цены в урок не попадают
        if (done) for (const sid of d.studentIds.filter((x) => !off[x])) { const st = await tx.get(students().doc(sid)); prices[sid] = st.exists ? priceAt(st.data() as any, d.date, d.hour) : 0 }
        const W = weekLoader(tx), w = await W.get(d.weekStart)
        if (w.lessons) w.lessons[id] = emb({ ...d, done, prices })
        tx.update(ref, done ? { done: true, prices, doneAt: FieldValue.serverTimestamp() } : { done: false, prices: {}, doneAt: null }); W.save(true)
        out = pub(id, { ...d, done, prices }); ws = d.weekStart
      })
      await touch(ws)
      return out!
    },

    // Урок удаляется, слот освобождается
    async remove(id: string): Promise<void> {
      checkId(id); let ws = ''
      await db.runTransaction(async (tx) => {
        const ref = lessons().doc(id), l = await tx.get(ref)
        if (!l.exists) throw fail(404, 'lesson not found')
        if (l.get('done')) throw fail(409, 'lesson already conducted')
        const W = weekLoader(tx), w = await W.get(l.get('weekStart')), k = slotKey(l.get('date'), l.get('hour'))
        if (w.slots[k] === id) delete w.slots[k]
        if (w.lessons) delete w.lessons[id]
        tx.delete(ref); W.save(); ws = l.get('weekStart')
      })
      await touch(ws)
    },

    // Ученика архивировали: убираем его из НЕпроведённых уроков двух живых недель; если урок остался без учеников — удаляем его.
    // Проведённые уроки не трогаем: ученик и его зафиксированная цена остаются (сайт показывает его серым, «в архиве»).
    async dropStudent(studentId: string): Promise<void> {
      for (const ws of liveWeeks()) {
        for (const d of (await lessons().where('weekStart', '==', ws).get()).docs) {
          if (!d.get('studentIds').includes(studentId) || d.get('done')) continue      // проведённый урок — история денег: ученик в нём остаётся
          await db.runTransaction(async (tx) => {
            const l = await tx.get(d.ref); if (!l.exists || l.get('done')) return
            const rest = l.get('studentIds').filter((x: string) => x !== studentId)
            const W = weekLoader(tx), w = await W.get(ws), k = slotKey(l.get('date'), l.get('hour'))
            if (rest.length) { if (w.lessons) w.lessons[d.id] = emb({ ...(l.data() as LessonDoc), studentIds: rest }); tx.update(d.ref, { studentIds: rest }); W.save(true); return }
            if (w.slots[k] === d.id) delete w.slots[k]
            if (w.lessons) delete w.lessons[d.id]
            tx.delete(d.ref); W.save()
          })
        }
      }
      await touchAll(liveWeeks().flatMap(monthsOfWeek))
    },
  }
}
