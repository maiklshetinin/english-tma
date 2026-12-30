// Курсы у ученика: преподаватель назначает курс (courses/<id>.assigned — id учеников), ученик проходит его в своём «Пути»,
// прогресс — courseProgress/<id ученика>: { c: { <курс>: { done, lessons: { <задание>: { ok, all, sec, at } } } } }.
//  • done — сколько заданий курса подряд пройдено (как progress у курса в редакторе): следующее — «Сейчас». Перескочить вперёд нельзя,
//    пройти заново уже пройденное — можно (результат обновится).
//  • Ученик видит только назначенные ему курсы и только их файлы; пишет только свой прогресс. Преподаватель видит прогресс любого ученика.
//  • Преподаватель проходит любой курс («Как видит ученик») по тем же правилам, что ученик: по порядку, ошибки уходят
//    в чекпоинт, прогресс хранится (courseProgress/teacher_<uid>, как словарь Review) и сбрасывается кнопкой.
//  • Журнал (21.11.2026): каждый заход в урок — отдельная запись lessonLogs/<кто>_<run>: какие экраны пройдены, верно / ошибка / без оценки,
//    сколько секунд, с какой попытки и что ответил. Пишется по ходу урока (пачкой раз в несколько секунд и при закрытии), поэтому видно и
//    незаконченный урок. Читается во вкладке Review «Журнал» — по дням: сколько уроков, сколько минут, результат каждого.
import { dropHist } from './reviewHist.js'
import type { Firestore, FieldValue as FV, DocumentReference, SetOptions } from 'firebase-admin/firestore'
import { fail } from './errors.js'
import { makeAccess } from './access.js'
import { id as cleanId } from './clean.js'
import { cached, dropCache, patchCache } from './cache.js'
import type { TokenUser } from './types.js'
import { patchIndex, type Course, type CourseItem } from './courses.js'

export interface LessonRun { ok: number; all: number; sec: number; at: number; miss?: string[] }          // miss — экраны урока, где ученик ошибся (из них собирается чекпоинт Chapter)
export interface CourseRun { done: number; lessons: Record<string, LessonRun> }
/** Пройденный урок для «Аналитики прогресса» — экраны коротко: только то, по чему сайт узнаёт шаблон и его теги */
export interface StepBrief { id: string; kind: string; show?: string; bk?: string; bs?: string; phrase?: string; o?: number; tn?: 1; m?: 1 }
export interface LessonDone { course: string; courseTitle: string; id: string; title: string; unit: string; topic?: string; at: number; ok: number; all: number; sec: number; miss: string[]; steps: StepBrief[] }
const stepBrief = (s: Record<string, unknown>): StepBrief => {
  const o: StepBrief = { id: String(s.id ?? ''), kind: String(s.kind ?? '') }
  for (const k of ['show', 'bk', 'bs', 'phrase'] as const) if (typeof s[k] === 'string' && s[k]) o[k] = (s[k] as string).slice(0, 300)
  if (Array.isArray(s.opts) && s.opts.length) o.o = s.opts.length
  if (s.tn) o.tn = 1
  if (s.audio || s.video) o.m = 1
  return o
}
/** Журнал: экран в одном заходе — ok: верно / ошибка / null без оценки (разговор, «Повтори», интро), sec — сколько пробыл,
 *  t — сколько раз отвечал (ошибся — экран вернётся в конце урока), x — что ответил (текст), sc — балл ИИ «Ответа по смыслу» */
export interface StepLog { ok: boolean | null; sec: number; t: number; x?: string; sc?: number; at?: number }          // at — когда ответил (24.11.2026: журнал по упражнениям)
export interface RunLog { who: string; course: string; item: string; run: string; at: number; upd: number; sec: number; ok: number; all: number; n: number; fin: boolean; steps: Record<string, StepLog> }
/** Заход в журнале для экрана «Журнал»: + названия, номер попытки и экраны по порядку урока (не дошёл — без ok) */
export interface RunView extends Omit<RunLog, 'who' | 'steps'> { courseTitle: string; title: string; type: string; unit: string; try: number; steps: (Partial<StepLog> & { id: string; kind: string; w: string; a?: 1 })[] }          // a: 1 — в дне текст ответа не отдаётся, но ответ был (разговор без оценки: ok null, балла нет — иначе строка не считается пройденной, 16.12.2026)
const RUN_RE = /^[A-Za-z0-9]{6,32}$/, LOG_MAX = 400
/** экран пройден — на него ответили (оценка, текст ответа или балл ИИ); просто открыл — нет */
export const answered = (e: StepLog) => e.ok !== null || e.t > 0 || !!e.x || e.sc != null
/** Суммы журнала (07.12.2026): документ logStats/<кто>_<ГГГГ-ММ> — по получасовым отрезкам UTC (поля n/s/o/b/p/q + номер отрезка).
 *  Журнал открывается 1–4 документами вместо всех заходов; день собирается из отрезков в поясе клиента. */
const BUCKET = 30 * 60_000, DAYS_SPAN = 92
export interface Agg { n: number; sec: number; ok: number; bad: number; ss: number; sn: number }
const AGG: [keyof Agg, string][] = [['n', 'n'], ['sec', 's'], ['ok', 'o'], ['bad', 'b'], ['ss', 'p'], ['sn', 'q']]
const FIELD_RE = /^([nsobpq])(-?\d+)$/
const AGG_OF: Record<string, keyof Agg> = Object.fromEntries(AGG.map(([k, l]) => [l, k]))
const ymOf = (b: number) => new Date(b * BUCKET).toISOString().slice(0, 7)
const ymsBetween = (a: number, b: number) => {          // месяцы (UTC) от a до b мс, по возрастанию
  const d = new Date(a), e = new Date(b), out: string[] = []
  let y = d.getUTCFullYear(), m = d.getUTCMonth()
  while (y < e.getUTCFullYear() || (y === e.getUTCFullYear() && m <= e.getUTCMonth())) { out.push(`${y}-${String(m + 1).padStart(2, '0')}`); if (++m > 11) { m = 0; y++ } }
  return out
}
/** вклад захода в суммы: отрезок → суммы по отвеченным экранам (то же, что раньше считал runDays) */
export function contrib(r?: { at: number; steps?: Record<string, StepLog> }): Map<number, Agg> {
  const m = new Map<number, Agg>()
  for (const s of Object.values(r?.steps ?? {})) {
    if (!answered(s)) continue
    const b = Math.floor((s.at ?? r!.at) / BUCKET), g = m.get(b) ?? m.set(b, { n: 0, sec: 0, ok: 0, bad: 0, ss: 0, sn: 0 }).get(b)!
    g.n++; g.sec += s.sec || 0
    if (s.ok === true) g.ok++; else if (s.ok === false) g.bad++
    const sc = s.sc != null ? s.sc : s.ok === true ? 100 : s.ok === false ? 0 : null
    if (sc != null) { g.ss += sc; g.sn++ }
  }
  return m
}
/** «Аналитика» (07.12.2026): каждое отвеченное упражнение — запись в документе exLog/<кто>_<месяц по Москве> (как monthOf на клиенте):
 *  поле <заход>_<экран> = [курс, урок, когда, зачтено 1/0, оценивалось 1/0, секунд]. Заход пишется целиком — запись просто перезаписывается. */
export type ExRow = [string, string, number, number, number, number]
const MSK = 3 * 3_600_000, EX_ID = /^[\w-]{1,64}$/
const exMonth = (t: number) => new Date(t + MSK).toISOString().slice(0, 7)
export function exEntries(r?: { run: string; course: string; item: string; at: number; steps?: Record<string, StepLog> }): Map<string, ExRow> {
  const m = new Map<string, ExRow>()
  for (const [id, e] of Object.entries(r?.steps ?? {})) if (answered(e) && EX_ID.test(id)) m.set(`${r!.run}_${id}`, [r!.course, r!.item, e.at ?? r!.at, e.ok === true ? 1 : 0, e.ok === null ? 0 : 1, e.sec])
  return m
}
const plain = (v: unknown) => String(v ?? '').replace(/<[^>]*>/g, ' ').replace(/[*_{}[\]]/g, '').replace(/\s+/g, ' ').trim()
/** короткая подпись экрана в журнале: слово, фраза, вопрос — что есть */
const stepLabel = (s: Record<string, unknown>) => {
  for (const k of ['word', 'phrase', 'text']) { const t = plain(s[k]); if (t) return t.slice(0, 90) }
  if (Array.isArray(s.opts)) { const o = s.opts[s.kind === 'choice' ? Number(s.ans ?? 0) : 0] as { w?: unknown } | undefined; if (plain(o?.w)) return plain(o?.w).slice(0, 90) }
  if (Array.isArray(s.pairs)) return (s.pairs as { a?: unknown }[]).map((p) => plain(p.a)).filter(Boolean).join(', ').slice(0, 90)
  return ''
}
export interface LearnDeps { db: Firestore; FieldValue: Pick<typeof FV, 'serverTimestamp' | 'increment' | 'arrayUnion' | 'delete'>; get: (id: unknown) => Promise<Course & { assigned?: string[] }>; filesOf: (c: Course) => string[]; now?: () => number }

const tasksOf = (c: Pick<Course, 'items'>) => c.items.filter((x) => x.type !== 'unit')
/** «Повторение» (rv-…) и «Повторить навыки» (sk-…) — виртуальные уроки плеера: в курсе их нет, но заход в журнал пишется (30.11.2026) */
const WORD_RE = /^wd-[a-z0-9]{1,20}$/
const VIRT_RE = /^(rv|sk)-[A-Za-z0-9_-]{1,64}$/
const virtualItem = (id: string) => (VIRT_RE.test(id) ? ({ id, type: 'repeat', title: id.startsWith('sk-') ? 'Повторить навыки' : 'Повторение' } as unknown as CourseItem) : undefined)
const int = (v: unknown, max: number) => { const n = Number(v ?? 0); if (!Number.isInteger(n) || n < 0 || n > max) throw fail(400, 'bad number'); return n }
const run = (r: Partial<CourseRun> | undefined): CourseRun => ({ done: r?.done ?? 0, lessons: r?.lessons ?? {} })

export function makeLearn({ db, FieldValue, get, filesOf, now = Date.now }: LearnDeps) {
  const courses = () => db.collection('courses'), progress = () => db.collection('courseProgress')
  const access = makeAccess(db)
  const me = async (user: TokenUser) => { const sid = await access.ownStudentId(user); if (!sid) throw fail(403, 'forbidden'); return sid }
  const assignedTo = async (sid: string) => (await courses().where('assigned', 'array-contains', sid).get()).docs
  /** курс, назначенный этому ученику (иначе 404 — чужие курсы ученику «не существуют») */
  const mineCourse = async (sid: string, rawId: unknown) => {
    const c = await get(rawId).catch(() => null)
    if (!c || !(c.assigned ?? []).includes(sid)) throw fail(404, 'course not found')
    return c
  }
  const runsOf = async (sid: string): Promise<Record<string, CourseRun>> => (await progress().doc(sid).get()).data()?.c ?? {}
  const logs = () => db.collection('lessonLogs')
  // Журнал who целиком — из памяти сервера (cache.ts): раньше каждое «С места», «Журнал» (раз в 10 с) и «Аналитика» читали из базы все его заходы (~300 документов).
  // Правки журнала идут только отсюда: writeLog дописывает заход в кэш, остальное — сбрасывает его (logsDrop)
  const logKey = (who: string) => 'logs:' + who
  const logsOf = async (who: string): Promise<RunLog[]> => (await cached(db, logKey(who), async () => (await logs().where('who', '==', who).get()).docs.map((d) => d.data() as RunLog))).map((r) => ({ ...r }))
  const logsDrop = (who: string) => dropCache(db, logKey(who), `logr:${who}:`)
  // Строки нескольких дней — запросом по диапазону who + upd (нужен индекс из firestore.indexes.json), а не весь журнал
  const logsSince = async (who: string, from: number, to: number): Promise<RunLog[]> => (await cached(db, `logr:${who}:${from}:${to}`, async () => (await logs().where('who', '==', who).where('upd', '>=', from).where('upd', '<=', to).get()).docs.map((d) => d.data() as RunLog))).map((r) => ({ ...r }))
  const stats = () => db.collection('logStats')
  /** разница двух состояний захода в суммах: месяц → поле → на сколько изменилось (before нет — заход новый, after нет — удалён) */
  type Delta = Map<string, Record<string, number>>
  const statDelta = (before?: RunLog, after?: RunLog, into: Delta = new Map()): Delta => {
    const a = contrib(before), b = contrib(after)
    for (const k of new Set([...a.keys(), ...b.keys()])) for (const [f, l] of AGG) {
      const d = (b.get(k)?.[f] ?? 0) - (a.get(k)?.[f] ?? 0); if (!d) continue
      const p = into.get(ymOf(k)) ?? into.set(ymOf(k), {}).get(ymOf(k))!
      p[l + k] = (p[l + k] ?? 0) + d
    }
    return into
  }
  /** записать разницу в документы сумм (в транзакции или пачке) — через increment, документы создаются сами */
  const statSet = (w: { set(ref: DocumentReference, data: Record<string, unknown>, o: SetOptions): unknown }, who: string, delta: Delta) => {
    for (const [ym, p] of delta) w.set(stats().doc(`${who}_${ym}`), { who, ym, ...Object.fromEntries(Object.entries(p).map(([k, v]) => [k, FieldValue.increment(v)])) }, { merge: true })
  }
  const exLogs = () => db.collection('exLog')
  type ExPatch = Map<string, Record<string, unknown>>
  /** что поменялось в упражнениях захода → правки документов месяцев (новое — значением, исчезнувшее — delete) */
  const exDiff = (before?: RunLog, after?: RunLog, into: ExPatch = new Map()): ExPatch => {
    const a = exEntries(before), b = exEntries(after)
    const put = (ym: string, k: string, v: unknown) => { (into.get(ym) ?? into.set(ym, {}).get(ym)!)[k] = v }
    for (const [k, v] of b) {
      const o = a.get(k); if (o && JSON.stringify(o) === JSON.stringify(v)) continue
      if (o && exMonth(o[2]) !== exMonth(v[2])) put(exMonth(o[2]), k, FieldValue.delete())
      put(exMonth(v[2]), k, v)
    }
    for (const [k, o] of a) if (!b.has(k)) put(exMonth(o[2]), k, FieldValue.delete())
    return into
  }
  const exSet = (w: { set(ref: DocumentReference, data: Record<string, unknown>, o: SetOptions): unknown }, who: string, patch: ExPatch) => {
    for (const [ym, p] of patch) w.set(exLogs().doc(`${who}_${ym}`), { who, ym, ...p }, { merge: true })
  }
  async function dropEx(who: string) {
    try { const docs = (await exLogs().where('who', '==', who).get()).docs; for (let i = 0; i < docs.length; i += 400) { const b = db.batch(); docs.slice(i, i + 400).forEach((d) => b.delete(d.ref)); await b.commit() } }
    finally { dropCache(db, `ex:${who}`) }
  }
  /** стереть суммы who целиком (вместе с «Очистить журнал») */
  async function dropStats(who: string) {
    try { const docs = (await stats().where('who', '==', who).get()).docs; for (let i = 0; i < docs.length; i += 400) { const b = db.batch(); docs.slice(i, i + 400).forEach((d) => b.delete(d.ref)); await b.commit() } }
    finally { dropCache(db, `lstat:${who}:`) }
  }
  /** день в поясе клиента: tz — Date.getTimezoneOffset() (минуты, к западу от UTC положительные) */
  const dayKey = (t: number, tz: number) => new Date(t - tz * 60000).toISOString().slice(0, 10)
  type Item = CourseItem & { steps?: Record<string, unknown>[]; sub?: string }
  interface Spot { item: Item; unit: string }
  /** где сейчас в курсе лежат уроки (по id урока) и экраны (по id экрана) */
  const mapOf = (c: Course) => {
    const items = new Map<string, Spot>(), screens = new Map<string, Spot[]>()
    let unit = ''
    for (const item of c.items as Item[]) {
      if (item.type === 'unit') { unit = `${item.title ?? ''} ${item.sub ?? ''}`.trim(); continue }
      items.set(item.id, { item, unit })
      for (const st of item.steps ?? []) { const id = String(st.id); screens.set(id, [...(screens.get(id) ?? []), { item, unit }]) }
    }
    return { items, screens }
  }
  /** Под каким уроком и Chapter показать экран захода — по тому, где он лежит сейчас (упражнение перетащили — путь в журнале новый).
   *  Сам заход в базе не меняется. null — урока захода больше нет и экран нигде не найден */
  const placeOf = (map: ReturnType<typeof mapOf>, itemId: string, stepId: string): Spot | null => {
    const own = map.items.get(itemId), at = map.screens.get(stepId) ?? []
    const virt = virtualItem(itemId)          // «Повторение»: урок — тот, где лежит экран; заглушка — только если он не один (копии) или экрана в уроках нет (своё слово)
    if (virt) return at.length === 1 ? at[0] : { item: virt as Item, unit: at.length && at.every((p) => p.unit === at[0].unit) ? at[0].unit : '' }
    if (own?.item.type === 'checkpoint' || at.some((p) => p.item.id === itemId)) return own!          // чекпоинт собран из чужих экранов — не переносим
    return at.length === 1 ? at[0] : own ?? null          // на доске или копии в нескольких уроках — как было
  }
  // «С места» (07.12.2026): один документ resume/<кто>_<курс> — по каждому уроку: a_<урок> когда начат последний заход, f_<урок> закончен ли, d_<урок> какие экраны сделаны
  // (с последнего законченного захода). Пишется вместе с заходом, читается одним документом — журнал для «С места» не читается совсем
  const resumes = () => db.collection('resume')
  const resumeRef = (who: string, cid: string) => resumes().doc(`${who}_${cid}`)
  const RS_ITEM = /^[\w-]{1,64}$/
  /** стереть «С места» who (одного курса или всё): правка журнала задним числом — место заново копится с новых заходов */
  async function dropResume(who: string, course?: string) {
    try {
      if (course) await resumeRef(who, course).delete()
      else { const docs = (await resumes().where('who', '==', who).get()).docs; for (let i = 0; i < docs.length; i += 400) { const b = db.batch(); docs.slice(i, i + 400).forEach((d) => b.delete(d.ref)); await b.commit() } }
    } finally { dropCache(db, `rs:${who}:`) }
  }
  /** Суммы нужных месяцев: 1 документ на месяц (нет документа — в месяце ничего не было) */
  const monthSums = (who: string, yms: string[]) => Promise.all(yms.map((ym) => cached(db, `lstat:${who}:${ym}`, async () => { const d = await stats().doc(`${who}_${ym}`).get(); return (d.exists ? d.data() : {}) as Record<string, number> })))
  /** чей прогресс смотрим: свой; преподаватель с studentId — ученика, без — своё прохождение (teacher_<uid>) */
  const whoOf = async (user: TokenUser, studentId?: unknown) => studentId != null && studentId !== ''
    ? (user.role === 'teacher' ? cleanId(studentId, 'student id') : (() => { throw fail(403, 'forbidden') })())
    : user.role === 'teacher' ? `teacher_${user.uid}` : await me(user)
  /** стереть журнал who (весь или одного курса) — вместе со сбросом прогресса */
  async function dropLogs(who: string, course?: string) {
    const docs = (await logs().where('who', '==', who).get()).docs.filter((d) => !course || d.data().course === course)
    try {
      for (let i = 0; i < docs.length; i += 400) { const b = db.batch(); docs.slice(i, i + 400).forEach((d) => b.delete(d.ref)); await b.commit() }
      await dropResume(who, course)                                      // «С места» — тоже
      if (!course) { await dropStats(who); await dropEx(who) }          // журнал стёрт весь — суммы и упражнения аналитики тоже
      else if (docs.length) { const delta: Delta = new Map(), ex: ExPatch = new Map(); docs.forEach((d) => { statDelta(d.data() as RunLog, undefined, delta); exDiff(d.data() as RunLog, undefined, ex) }); const b = db.batch(); statSet(b, who, delta); exSet(b, who, ex); await b.commit() }          // курса — вычитаем его заходы
    } finally { logsDrop(who); dropCache(db, `lstat:${who}:`, `ex:${who}`) }
  }

  /** Записать заход в урок в журнал (весь заход целиком — повтор той же пачки ничего не портит) */
  async function writeLog(who: string, c: Course, input: unknown): Promise<{ ok: true }> {
    const b = (input ?? {}) as Record<string, unknown>
    const runId = String(b.run ?? ''); if (!RUN_RE.test(runId)) throw fail(400, 'bad run')
    const itemId = String(b.itemId ?? ''), item = tasksOf(c).find((x) => x.id === itemId) ?? virtualItem(itemId)
    if (!item) throw fail(400, 'bad item')
    const t = now(), at = Number(b.at)
    if (!Number.isInteger(at) || at <= 0 || at > t + 60_000) throw fail(400, 'bad at')
    const raw = b.steps ?? {}
    if (typeof raw !== 'object' || Array.isArray(raw) || Object.keys(raw).length > LOG_MAX) throw fail(400, 'bad steps')
    const known = new Set(c.items.flatMap((x) => ((x as { steps?: { id?: string }[] }).steps ?? []).map((s) => String(s.id))))      // чекпоинт собран из экранов других уроков
    const steps: Record<string, StepLog> = {}
    for (const [id, v] of Object.entries(raw as Record<string, unknown>)) {
      const word = VIRT_RE.test(itemId) && WORD_RE.test(id)          // своё слово ученика в «Повторении» — такого экрана в курсе нет
      if (!(known.has(id) || word) || !v || typeof v !== 'object') continue
      const o = v as Record<string, unknown>
      const e: StepLog = { ok: o.ok === true ? true : o.ok === false ? false : null, sec: int(o.sec, 24 * 3600), t: int(o.t, 100) }
      if (typeof o.x === 'string' && o.x.trim()) e.x = o.x.trim().slice(0, 400)
      if (o.sc != null) e.sc = int(o.sc, 100)
      { const a = Number(o.at); if (o.at != null && Number.isInteger(a) && a >= at && a <= t + 60_000) e.at = a }          // время ответа; неверное — без него (старые клиенты не шлют)
      steps[id] = e
    }
    const vals = Object.values(steps)
    const doc: RunLog = { who, course: c.id, item: itemId, run: runId, at, upd: t, sec: int(b.sec, 24 * 3600), n: int(b.n, 1000),
      ok: vals.filter((x) => x.ok === true).length, all: vals.filter((x) => x.ok !== null).length, fin: b.fin === true, steps }
    const ref = logs().doc(`${who}_${runId}`)
    let yms: string[] = []
    await db.runTransaction(async (tx) => {
      const old = (await tx.get(ref)).data() as RunLog | undefined
      if (old && (old.who !== who || old.course !== c.id || old.item !== itemId)) throw fail(409, 'run taken')
      if (old?.fin) doc.fin = true                                       // законченный заход назад «в процессе» не становится
      tx.set(ref, doc)
      const delta = statDelta(old, doc)                                  // суммы журнала: только разница с прошлой записью этого захода (повтор пачки — 0)
      statSet(tx, who, delta)
      yms = [...delta.keys()]
      exSet(tx, who, exDiff(old, doc))                                   // упражнения для «Аналитики»: только то, что изменилось с прошлой записи
      const done = Object.entries(steps).filter(([, e]) => answered(e)).map(([id]) => id)
      if (RS_ITEM.test(itemId) && (!old || old.fin !== doc.fin || done.some((id) => !(id in old.steps) || !answered(old.steps[id])))) {          // «С места»: законченный заход — экраны с нуля, иначе добавляем сделанные в этом заходе; ничего нового — не пишем
        tx.set(resumeRef(who, c.id), { who, course: c.id, ['a_' + itemId]: at, ['f_' + itemId]: doc.fin, ...(doc.fin ? { ['d_' + itemId]: [] } : done.length ? { ['d_' + itemId]: FieldValue.arrayUnion(...done) } : {}) }, { merge: true })
      }
    })
    dropCache(db, `logr:${who}:`, `rs:${who}:${c.id}`, `ex:${who}`, ...yms.map((ym) => `lstat:${who}:${ym}`))
    patchCache<RunLog[]>(db, logKey(who), (rows) => [...rows.filter((r) => r.run !== runId), doc])          // заход в кэше — на месте, без перечитывания журнала
    return { ok: true }
  }

  /** Записать результат задания в прохождение who (id ученика или teacher_<uid>) */
  async function save(who: string, c: Course, input: unknown): Promise<CourseRun> {
      const b = (input ?? {}) as Record<string, unknown>
      const itemId = String(b.itemId ?? ''), n = tasksOf(c).findIndex((x) => x.id === itemId)
      if (n < 0) throw fail(400, 'bad item')
      const res: LessonRun = { ok: int(b.ok, 1000), all: int(b.all, 1000), sec: int(b.sec, 24 * 3600), at: now() }
      if (res.ok > res.all) throw fail(400, 'bad score')
      if (b.miss != null) {                      // экраны с ошибкой — только этого задания
        if (!Array.isArray(b.miss) || b.miss.length > 200) throw fail(400, 'bad miss')
        const own = new Set((tasksOf(c)[n].steps ?? []).map((s) => (s as { id?: string }).id))
        const miss = [...new Set(b.miss.map(String))].filter((x) => own.has(x))
        if (miss.length) res.miss = miss
      }
      let out: CourseRun = { done: 0, lessons: {} }
      await db.runTransaction(async (tx) => {
        const ref = progress().doc(who), all: Record<string, CourseRun> = (await tx.get(ref)).data()?.c ?? {}
        const r = run(all[c.id])
        if (n > r.done) throw fail(409, 'not yet')                     // перескочить вперёд нельзя — ни ученику, ни преподавателю
        out = { done: Math.max(r.done, n + 1), lessons: { ...r.lessons, [itemId]: res } }
        tx.set(ref, { c: { ...all, [c.id]: out }, updatedAt: FieldValue.serverTimestamp() })
      })
      return out
  }

  return {
    /** Преподаватель: назначить курс ученику / снять */
    async assign(rawCourse: unknown, input: unknown) {
      const b = (input ?? {}) as { studentId?: unknown; on?: unknown }
      const sid = cleanId(b.studentId, 'student id'), on = b.on === true
      const c = await get(rawCourse)
      if (!(await db.collection('students').doc(sid).get()).exists) throw fail(404, 'student not found')
      let n = 0
      await db.runTransaction(async (tx) => {
        const ref = courses().doc(c.id), cur: string[] = (await tx.get(ref)).data()?.assigned ?? []
        const next = on ? [...new Set([...cur, sid])] : cur.filter((x) => x !== sid)
        if (next.length > 500) throw fail(413, 'too many students')
        tx.update(ref, { assigned: next }); n = next.length
      })
      await patchIndex(db, c.id, { assigned: n })          // число назначенных — в оглавление курсов (courses.ts)
      return { ok: true }
    },

    /** Ученик: свои курсы (без заданий) и свой прогресс */
    async myList(user: TokenUser) {
      const sid = await me(user), runs = await runsOf(sid)
      const list = (await assignedTo(sid)).map((d) => {
        const items = (d.data().items ?? []) as CourseItem[], total = items.filter((x) => x.type !== 'unit').length
        return { id: d.id, title: d.data().title ?? '', total, done: Math.min(run(runs[d.id]).done, total), updatedAt: d.data().updatedAt?.toMillis?.() }
      })
      return { courses: list.sort((a, b) => a.title.localeCompare(b.title)) }
    },

    /** Ученик: курс целиком (без черновиков с доски) + свой прогресс по нему */
    async myCourse(user: TokenUser, rawId: unknown) {
      const sid = await me(user), c = await mineCourse(sid, rawId)
      return { id: c.id, title: c.title, items: c.items, presets: c.presets ?? {}, run: run((await runsOf(sid))[c.id]) }          // presets — общие настройки упражнений курса (промпты)
    },

    /** Преподаватель: своё прохождение курса (для проверки чекпоинтов) */
    async teacherRun(user: TokenUser, rawId: unknown) {
      const c = await get(rawId)
      return run((await runsOf(`teacher_${user.uid}`))[c.id])
    },
    /** Преподаватель прошёл задание сам — так же, как ученик (по порядку), но любой курс */
    async teacherDone(user: TokenUser, rawId: unknown, input: unknown) {
      return save(`teacher_${user.uid}`, await get(rawId), input)
    },
    /** Преподаватель: стереть своё прохождение курса */
    async teacherReset(user: TokenUser, rawId: unknown) {
      const cid = cleanId(rawId, 'course id'), ref = progress().doc(`teacher_${user.uid}`)
      await db.runTransaction(async (tx) => {
        const all: Record<string, CourseRun> = { ...((await tx.get(ref)).data()?.c ?? {}) }
        if (!(cid in all)) return
        delete all[cid]; tx.set(ref, { c: all, updatedAt: FieldValue.serverTimestamp() })
      })
      await dropLogs(`teacher_${user.uid}`, cid)
      return run(undefined)
    },

    /** Ученик прошёл задание: { itemId, ok, all, sec } → прогресс */
    async done(user: TokenUser, rawId: unknown, input: unknown) {
      const sid = await me(user)
      return save(sid, await mineCourse(sid, rawId), input)
    },

    /** Ученик: заход в урок — в журнал (по ходу урока) */
    /** «С места» (26.11.2026): по каждому уроку курса — последний заход: закончен ли и какие экраны сделаны (свой журнал; преподаватель — свой).
     *  26.11.2026: «Продолжить с N-го» — новый заход, в нём только экраны с N-го. Поэтому сделанное — из всех заходов после последнего законченного (fin).
     *  07.12.2026: из одного документа resume/<кто>_<курс>, который пишет writeLog вместе с заходом; журнал не читается (раньше — все заходы ученика). */
    async resume(user: TokenUser, rawId: unknown) {
      const who = await whoOf(user), cid = String(rawId ?? '')
      const d = await cached(db, `rs:${who}:${cid}`, async () => { const x = await resumeRef(who, cid).get(); return (x.exists ? x.data() : {}) as Record<string, unknown> })
      const items: Record<string, { at: number; fin: boolean; done: string[] }> = {}
      for (const [k, v] of Object.entries(d)) {
        if (!k.startsWith('a_')) continue
        const id = k.slice(2), dn = d['d_' + id]
        items[id] = { at: Number(v), fin: d['f_' + id] === true, done: Array.isArray(dn) ? dn.map(String) : [] }
      }
      return { items }
    },
    async log(user: TokenUser, rawId: unknown, input: unknown) {
      const sid = await me(user)
      return writeLog(sid, await mineCourse(sid, rawId), input)
    },
    /** Преподаватель проходит курс сам — его заходы тоже в журнал */
    async teacherLog(user: TokenUser, rawId: unknown, input: unknown) {
      return writeLog(`teacher_${user.uid}`, await get(rawId), input)
    },
    /** Преподаватель: стереть журнал — { runs: [id захода] } выбранные заходы, без runs — весь; studentId — ученика, без — свой.
     *  Прогресс курса, словарь и чекпоинты не меняются. */
    async removeLogs(user: TokenUser, input: unknown) {
      const b = (input ?? {}) as { studentId?: unknown; runs?: unknown; run?: unknown; step?: unknown }
      const who = await whoOf(user, b.studentId)
      if (b.step != null) {          // одна запись журнала — одно упражнение из захода (25.11.2026): { run, step }
        const rid = String(b.run ?? ''), sid = String(b.step)
        if (!RUN_RE.test(rid) || !sid || sid.length > 64) throw fail(400, 'bad step')
        const ref = logs().doc(`${who}_${rid}`)          // id начинается с who — чужой заход так не тронуть
        try { await db.runTransaction(async (tx) => {
          const old = (await tx.get(ref)).data() as RunLog | undefined
          if (!old || !(sid in old.steps)) return
          const steps = { ...old.steps }; delete steps[sid]
          const vals = Object.values(steps), answered = vals.some((x) => x.ok !== null || !!x.x || x.sc != null || x.t > 0)
          const next: RunLog | undefined = answered ? { ...old, steps, sec: vals.reduce((a, x) => a + (x.sec || 0), 0), ok: vals.filter((x) => x.ok === true).length, all: vals.filter((x) => x.ok !== null).length } : undefined
          if (next) tx.set(ref, next); else tx.delete(ref)          // отвеченных экранов не осталось — заход пустой
          statSet(tx, who, statDelta(old, next)); exSet(tx, who, exDiff(old, next))
          tx.delete(resumeRef(who, old.course))          // что делал в этом заходе — из «С места» не вычесть: место курса копится заново
        }) } finally { logsDrop(who); dropCache(db, `lstat:${who}:`, `rs:${who}:`, `ex:${who}`) }
        return { ok: true }
      }
      if (b.runs == null) { await dropLogs(who); return { ok: true } }
      if (!Array.isArray(b.runs) || !b.runs.length || b.runs.length > 300) throw fail(400, 'bad runs')
      const ids = [...new Set(b.runs.map(String))]
      if (ids.some((r) => !RUN_RE.test(r))) throw fail(400, 'bad run')
      const olds = (await Promise.all(ids.map((r) => logs().doc(`${who}_${r}`).get()))).filter((d) => d.exists).map((d) => d.data() as RunLog)          // что вычесть из сумм
      const batch = db.batch(), delta: Delta = new Map()
      for (const r of ids) batch.delete(logs().doc(`${who}_${r}`))      // id начинается с who — чужой заход так не удалить
      const ex: ExPatch = new Map(); olds.forEach((o) => { statDelta(o, undefined, delta); exDiff(o, undefined, ex) }); statSet(batch, who, delta); exSet(batch, who, ex)
      new Set(olds.map((o) => o.course)).forEach((cid) => batch.delete(resumeRef(who, cid)))          // «С места» этих курсов — заново
      try { await batch.commit() } finally { logsDrop(who); dropCache(db, `lstat:${who}:`, `rs:${who}:`, `ex:${who}`) }
      return { ok: true }
    },
    /** «Журнал» (Review): заходы в уроки — новые сверху, до 300; свой, преподаватель с studentId — ученика.
     *  06.12.2026: opts.days — только эти дни (YYYY-MM-DD в поясе клиента, opts.tz = Date.getTimezoneOffset()): в заходах остаются
     *  пройденные экраны этих дней и без текста ответа — раскрытие дня в «Журнале» не тянет весь журнал. Без opts — как раньше. */
    async runLogs(user: TokenUser, studentId?: unknown, opts: { days?: string[]; tz?: number } = {}) {
      const who = await whoOf(user, studentId), tz0 = opts.tz ?? 0
      // дни заданы — только заходы, обновлённые от начала самого раннего дня (экран отвечен ≤ upd; 2 минуты запаса на часы клиента)
      // до конца самого позднего дня + 24 ч (заход мог остаться открытым); иначе весь журнал
      const ds = (opts.days ?? []).map((d) => Date.parse(d + 'T00:00:00Z') + tz0 * 60_000), first = Math.min(...ds) - 2 * 60_000, last = Math.max(...ds) + 2 * 86_400_000
      const all = ds.length && Number.isFinite(first) && Number.isFinite(last) ? await logsSince(who, first, last) : await logsOf(who)
      const tries: Record<string, number> = {}
      for (const r of [...all].sort((a, b) => a.at - b.at)) (r as RunLog & { try?: number }).try = tries[`${r.course}/${r.item}`] = (tries[`${r.course}/${r.item}`] ?? 0) + 1
      const want = opts.days ? new Set(opts.days) : null, tz = opts.tz ?? 0
      const dayOf = (r: RunLog, s: StepLog) => dayKey(s.at ?? r.at, tz)
      let recent = all.sort((a, b) => b.at - a.at).slice(0, 300)
      if (want) recent = recent.filter((r) => Object.values(r.steps).some((s) => answered(s) && want.has(dayOf(r, s))))      // чужие дни — без разбора курса
      const cs = new Map<string, { c: Course; map: ReturnType<typeof mapOf> } | null>()
      const out: RunView[] = []
      for (const r of recent) {
        if (!cs.has(r.course)) { const c = await get(r.course).catch(() => null); cs.set(r.course, c ? { c, map: mapOf(c) } : null) }
        const found = cs.get(r.course); if (!found) continue                      // курс удалили — его заходов нет
        const { c, map } = found, own = map.items.get(r.item)
        const byId = new Map(c.items.flatMap((x) => ((x as { steps?: Record<string, unknown>[] }).steps ?? []).map((s) => [String(s.id), s] as const)))
        let ids = [...new Set([...(own && own.item.type !== 'checkpoint' ? (own.item.steps ?? []).map((s) => String(s.id)) : []), ...Object.keys(r.steps)])]
        if (want) ids = ids.filter((id) => r.steps[id] && answered(r.steps[id]) && want.has(dayOf(r, r.steps[id])))
        // экраны одного захода могли разъехаться по разным урокам и Chapter — тогда заход показываем несколькими частями (run тот же)
        const parts = new Map<string, Spot & { ids: string[] }>()
        for (const id of ids) {
          const p = placeOf(map, r.item, id); if (!p) continue
          const key = `${p.item.id}|${p.unit}`
          ;(parts.get(key) ?? parts.set(key, { ...p, ids: [] }).get(key)!).ids.push(id)
        }
        if (!ids.length) { const virt = virtualItem(r.item) as Item | undefined, p = virt ? { item: virt, unit: '' } : own; if (p) parts.set('', { ...p, ids: [] }) }          // заход без экранов — строкой без них
        const { who: _w, steps: _s, ...rest } = r
        for (const { item, unit, ids: part } of parts.values()) {
          const steps = part.map((id) => { const s = byId.get(id) ?? {}; const { x: _x, ...st } = (r.steps[id] ?? {}) as StepLog; const word = WORD_RE.test(id), said = !!_x          // своё слово: тип и подпись берём из самой записи
            return { id, kind: word ? 'card' : String(s.kind ?? ''), w: word ? r.steps[id]?.x ?? '' : stepLabel(s), ...(want ? { ...st, ...(said ? { a: 1 as const } : {}) } : r.steps[id] ?? {}) } })
          const vals = part.flatMap((id) => (r.steps[id] ? [r.steps[id]] : []))
          const sums = parts.size > 1 ? { sec: vals.reduce((a, x) => a + (x.sec || 0), 0), ok: vals.filter((x) => x.ok === true).length, all: vals.filter((x) => x.ok !== null).length } : {}
          out.push({ ...rest, ...sums, try: (r as RunLog & { try: number }).try, courseTitle: c.title ?? '', title: item.title ?? '', type: item.type, unit, steps })
        }
      }
      return { runs: out }
    },
    /** Сводка «Журнала» по дням (06.12.2026): по каждому дню — упражнений n, время sec, зачтено ok, не зачтено bad, сумма баллов ss по sn оценённым.
     *  Строк упражнений нет — они приходят отдельно (runLogs с days). Новые дни сверху. Графики и «За 7 дней» считаются по ней.
     *  07.12.2026: из сумм (logStats, 1 документ на месяц), за последние 92 дня — журнал не читается; нет документа месяца — в нём ничего не было. */
    async runDays(user: TokenUser, studentId?: unknown, opts: { tz?: number; span?: number } = {}) {
      const who = await whoOf(user, studentId), tz = opts.tz ?? 0
      const t = now(), span = Math.min(Math.max(Math.round(opts.span ?? DAYS_SPAN), 1), 400), from = t - span * 86_400_000
      const fromDay = dayKey(from, tz), m = new Map<string, Agg & { day: string }>()
      for (const doc of await monthSums(who, ymsBetween(from, t + 86_400_000))) for (const [k, v] of Object.entries(doc)) {
        const f = FIELD_RE.exec(k); if (!f) continue
        const day = dayKey(Number(f[2]) * BUCKET, tz); if (day < fromDay) continue
        const g = m.get(day) ?? m.set(day, { day, n: 0, sec: 0, ok: 0, bad: 0, ss: 0, sn: 0 }).get(day)!
        g[AGG_OF[f[1]]] += Number(v)
      }
      return { days: [...m.values()].filter((g) => g.n > 0).sort((a, b) => (a.day < b.day ? 1 : -1)) }
    },

    /** Ученик: может ли он смотреть эти файлы (только файлы своих курсов) */
    async allowedKeys(user: TokenUser): Promise<Set<string>> {
      const sid = await me(user)
      return new Set((await assignedTo(sid)).flatMap((d) => filesOf({ ...(d.data() as Course), items: d.data().items ?? [], loose: [] })))
    },

    /** Преподаватель: сбросить прогресс ученика — { what: 'all' } словарь Review и прохождение всех курсов, { what: 'course', courseId } — один курс */
    async reset(rawSid: unknown, input: unknown) {
      const sid = cleanId(rawSid, 'student id'), b = (input ?? {}) as { what?: unknown; courseId?: unknown }
      if (!(await db.collection('students').doc(sid).get()).exists) throw fail(404, 'student not found')
      if (b.what === 'all') {
        const batch = db.batch()
        batch.delete(progress().doc(sid)); batch.delete(db.collection('review').doc(sid))
        await batch.commit(); await dropHist(db, sid); await dropLogs(sid); return { ok: true }
      }
      if (b.what !== 'course') throw fail(400, 'bad what')
      const cid = cleanId(b.courseId, 'course id')
      await db.runTransaction(async (tx) => {
        const ref = progress().doc(sid), all: Record<string, CourseRun> = { ...((await tx.get(ref)).data()?.c ?? {}) }
        if (!(cid in all)) return
        delete all[cid]; tx.set(ref, { c: all, updatedAt: FieldValue.serverTimestamp() })
      })
      await dropLogs(sid, cid)
      return { ok: true }
    },

    /** «Аналитика прогресса»: пройденные уроки всех курсов — когда, сколько верно, сколько времени и из каких экранов (по ним сайт
     *  считает теги: Чтение / Слух / Письмо / Речь, utils/lesson.ts). Свои; преподаватель с studentId — ученика, без — своё прохождение */
    async lessonsDone(user: TokenUser, studentId?: unknown) {
      const who = await whoOf(user, studentId)
      const runs = await runsOf(who), out: LessonDone[] = []
      for (const [cid, r] of Object.entries(runs)) {
        const c = await get(cid).catch(() => null); if (!c) continue          // курс удалили — его уроков в аналитике нет
        let unit = ''
        for (const it of (c.items ?? []) as (CourseItem & { steps?: Record<string, unknown>[]; topic?: string; sub?: string })[]) {
          if (it.type === 'unit') { unit = `${it.title ?? ''} ${it.sub ?? ''}`.trim(); continue }
          const lr = run(r).lessons[it.id]; if (!lr) continue
          out.push({ course: c.id, courseTitle: c.title ?? '', id: it.id, title: it.title ?? '', unit, ...(it.topic ? { topic: it.topic } : {}),
            at: lr.at, ok: lr.ok, all: lr.all, sec: lr.sec, miss: lr.miss ?? [], steps: (it.steps ?? []).map(stepBrief) })
        }
      }
      return { lessons: out.sort((a, b) => a.at - b.at) }
    },

    /** «Аналитика прогресса» (24.11.2026): пройденные упражнения — каждый экран, на который ответил в любом заходе (даже если урок не закончен).
     *  Вид — как у пройденного урока с одним экраном: так считают те же функции (utils/progress.ts).
     *  07.12.2026: из документов exLog (по одному на месяц) — журнал заходов не читается; названия и экраны берутся из курсов, как раньше. */
    async exercisesDone(user: TokenUser, studentId?: unknown) {
      const who = await whoOf(user, studentId)
      const months = await cached(db, `ex:${who}`, async () => (await exLogs().where('who', '==', who).get()).docs.map((d) => d.data() as Record<string, unknown>))
      const cs = new Map<string, Course | null>(), at = new Map<string, { c: Course; item: CourseItem & { topic?: string }; unit: string; byId: Map<string, Record<string, unknown>> } | null>()
      const out: LessonDone[] = []
      for (const doc of months) for (const [k, v] of Object.entries(doc)) {
        if (!Array.isArray(v) || k === 'who' || k === 'ym') continue
        const [course, itemId, when, ok, all, sec] = v as ExRow, stepId = k.slice(k.indexOf('_') + 1), key = course + '/' + itemId
        if (!at.has(key)) {
          if (!cs.has(course)) cs.set(course, await get(course).catch(() => null))
          const c = cs.get(course); let unit = '', item: (CourseItem & { topic?: string; sub?: string }) | undefined
          for (const it of (c?.items ?? []) as (CourseItem & { topic?: string; sub?: string })[]) {
            if (it.type === 'unit') unit = `${it.title ?? ''} ${it.sub ?? ''}`.trim()
            else if (it.id === itemId) { item = it; break }
          }
          at.set(key, c && item ? { c, item, unit, byId: new Map(c.items.flatMap((x) => ((x as { steps?: Record<string, unknown>[] }).steps ?? []).map((s) => [String(s.id), s] as const))) } : null)
        }
        const f = at.get(key); if (!f) continue
        const s = f.byId.get(stepId); if (!s) continue
        out.push({ course: f.c.id, courseTitle: f.c.title ?? '', id: f.item.id, title: f.item.title ?? '', unit: f.unit, ...(f.item.topic ? { topic: f.item.topic } : {}),
          at: when, ok, all, sec, miss: [], steps: [stepBrief(s)] })
      }
      return { ex: out.sort((a, b) => a.at - b.at) }
    },

    /** Преподаватель: курсы и прохождение ученика (назначенные — с прогрессом, остальные — чтобы назначить) */
    async ofStudent(rawSid: unknown) {
      const sid = cleanId(rawSid, 'student id'), runs = await runsOf(sid)
      const list = (await courses().get()).docs.map((d) => {
        const x = d.data(), items = (x.items ?? []) as CourseItem[], tasks = items.filter((t) => t.type !== 'unit')
        return { id: d.id, title: x.title ?? '', total: tasks.length, assigned: ((x.assigned ?? []) as string[]).includes(sid),
          run: run(runs[d.id]), tasks: tasks.map((t) => ({ id: t.id, type: t.type, title: t.title ?? '' })) }
      })
      return { courses: list.sort((a, b) => Number(b.assigned) - Number(a.assigned) || a.title.localeCompare(b.title)) }
    },
  }
}
