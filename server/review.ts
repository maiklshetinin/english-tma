// Review — «Твой словарь»: слова и фразы из пройденных уроков курса и их сила 0–100 (расчёт — на сайте, src/utils/review.ts).
// Документ review/<пользователь> (как srs: id ученика, у преподавателя — 'teacher_<uid>'), поле items — { ключ: запись }.
// Сайт присылает только изменённые записи (пачкой, в конце урока или раз в пару секунд); сервер проверяет форму и пишет
// ТОЛЬКО в документ самого пользователя. Преподаватель может прочитать словарь своего ученика (для карточки ученика).
// Настройки алгоритма (FSRS: желаемое запоминание, максимальный интервал) — config/reviewAlgo, общие для всех.
// Размер: документ Firestore — до 1 МБ, поэтому записей не больше LIMIT_ITEMS, история у слова — последние HIST.
import type { Firestore, FieldValue as FV } from 'firebase-admin/firestore'
import { fail } from './errors.js'
import { makeAccess } from './access.js'
import { histRef, dropHist } from './reviewHist.js'
import { str, id } from './clean.js'
import type { TokenUser } from './types.js'

export interface ReviewHist { t: number; ok: boolean | null; ex: string; lesson?: string; g?: 1 | 2 | 3 | 4; sec?: number }      // sec — время выполнения, с; g — оценка ученика на 4 кнопках (1 Снова … 4 Легко); нет — «Хорошо» / «Снова» по ok
export interface ReviewItem {
  key: string; kind: 'word' | 'phrase' | 'skill' | 'topic' | 'screen'; text: string; tr: string; image?: string; audio?: string
  s: number; due: number; seen: number; ok: number; bad: number; hist: ReviewHist[]; course?: string; lesson?: string; courseId?: string; lessonId?: string
  ek?: string; unit?: string          // только у экранов: kind упражнения (kp, talk…) и название Chapter — для тега и пути в «Словаре»
  f?: ReviewMem                     // память по FSRS (считает сайт); нет — слово только встречалось или запись старая
  fav?: true                        // «Избранное» — закладка в уроке / звёздочка в словаре (18.11.2026)
}
/** FSRS: стабильность (дни), сложность 1–10, время последнего ответа, ответов, провалов, состояние 0–3 */
export interface ReviewMem { s: number; d: number; last: number; n: number; l: number; st: number; step?: number; due?: number }      // step, due — у экранов: шаг изучения и когда подойдёт (мс)
/** Настройки алгоритма повторений (общие для всех учеников; меняет преподаватель) */
export interface ReviewAlgo { retention: number; maxDays: number; deckRetention: number; deckMaxDays: number }      // deck… — для колод
export const ALGO_DEFAULT: ReviewAlgo = { retention: 0.9, maxDays: 36500, deckRetention: 0.9, deckMaxDays: 36500 }
export interface ReviewResponse { items: Record<string, ReviewItem> }
/** Снимок навыка / темы за месяц (для «Аналитики прогресса»): память FSRS после последнего ответа в этом месяце и сам ответ.
 *  Память меняется только от ответов, поэтому по снимку сайт точно считает, как держалось на конец месяца. mon: { 'ГГГГ-ММ': { ключ: снимок } } */
export interface ReviewSnap { f: ReviewMem; t: number; ok: boolean | null }
export type ReviewMonths = Record<string, Record<string, ReviewSnap>>
export const MONTHS_KEEP = 24
/** Месяц ответа — по Москве (как расписание и «сегодня» в приложении) */
export const monthOf = (t: number) => new Date(t + 3 * 3_600_000).toISOString().slice(0, 7)
/** Записать снимки навыков и тем из изменённых записей (меняет mon на месте; старше MONTHS_KEEP месяцев — убрать) */
export function snapMonths(mon: ReviewMonths, list: ReviewItem[]): ReviewMonths {
  for (const x of list) {
    if ((x.kind !== 'skill' && x.kind !== 'topic') || !x.f) continue
    const last = x.hist.find((h) => h.ok !== null), t = last?.t ?? x.f.last
    ;(mon[monthOf(t)] ??= {})[x.key] = { f: x.f, t, ok: last ? last.ok : null }
  }
  for (const m of Object.keys(mon).sort().slice(0, -MONTHS_KEEP)) delete mon[m]
  return mon
}
export interface ReviewDeps { db: Firestore; FieldValue: Pick<typeof FV, 'serverTimestamp' | 'arrayUnion'> }

export const REVIEW_LIMITS = { items: 1200, batch: 200, hist: 8, key: 500, text: 500 }
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const TMAX = 4_102_444_800_000                       // 2100 год — время в мс не дальше
const ms = (v: unknown, what: string) => { const n = Number(v); if (!Number.isInteger(n) || n < 0 || n > TMAX) throw fail(400, `bad ${what}`); return n }
const cnt = (v: unknown, what: string) => { const n = Number(v ?? 0); if (!Number.isInteger(n) || n < 0 || n > 1e6) throw fail(400, `bad ${what}`); return n }

/** Текст и перевод: длинное режем, а не отклоняем — иначе из-за одной фразы вся пачка не сохраняется */
const cut = (v: unknown, what: string, required = false) => str(typeof v === 'string' ? v.trim().slice(0, REVIEW_LIMITS.text).trim() : v, what, REVIEW_LIMITS.text, required)

/** Одна запись словаря: только известные поля нужных типов и длины */
export function cleanReviewItem(v: unknown, histMax = REVIEW_LIMITS.hist): ReviewItem {
  if (!isObj(v)) throw fail(400, 'bad review item')
  const key = str(v.key, 'key', REVIEW_LIMITS.key, true)
  if (key.startsWith('__')) throw fail(400, 'bad key')
  if (!['word', 'phrase', 'skill', 'topic', 'screen'].includes(v.kind as string)) throw fail(400, 'bad kind')
  const tag = v.kind === 'skill' || v.kind === 'topic' || v.kind === 'screen'      // навык / тема грамматики / экран урока — ключ «skill:…» / «topic:…» / «screen:курс:урок:экран»
  if (tag ? !key.startsWith(v.kind + ':') : /^(skill|topic|screen):/.test(key)) throw fail(400, 'bad key')
  const s = Number(v.s); if (!Number.isFinite(s) || s < 0 || s > 100) throw fail(400, 'bad strength')
  if (!Array.isArray(v.hist)) throw fail(400, 'bad hist')
  const hist = v.hist.slice(0, histMax).map((h): ReviewHist => {
    if (!isObj(h) || (h.ok !== null && typeof h.ok !== 'boolean')) throw fail(400, 'bad hist')
    const lesson = str(h.lesson, 'lesson', 120)
    if (h.g != null && ![1, 2, 3, 4].includes(h.g as number)) throw fail(400, 'bad hist')
    const sec = typeof h.sec === 'number' && Number.isInteger(h.sec) && h.sec >= 0 && h.sec <= 86_400 ? h.sec : undefined          // кривое время просто отбрасываем — пачку не теряем
    return { t: ms(h.t, 'time'), ok: h.ok as boolean | null, ex: str(h.ex, 'exercise', 60), ...(lesson ? { lesson } : {}), ...(h.g ? { g: h.g as 1 | 2 | 3 | 4 } : {}), ...(sec !== undefined ? { sec } : {}) }
  })
  const out: ReviewItem = { key, kind: v.kind as ReviewItem['kind'], text: cut(v.text, 'text', true), tr: cut(v.tr, 'translation'),
    s: Math.round(s * 10) / 10, due: ms(v.due, 'due'), seen: ms(v.seen, 'seen'), ok: cnt(v.ok, 'ok'), bad: cnt(v.bad, 'bad'), hist }
  if (v.f != null) out.f = cleanMem(v.f)
  if (v.fav === true) out.fav = true
  for (const k of ['image', 'audio'] as const) { const x = str(v[k], k, 500); if (x) out[k] = x }
  for (const k of ['course', 'lesson', 'courseId', 'lessonId'] as const) { const x = str(v[k], k, 120); if (x) out[k] = x }
  for (const [k, max] of [['ek', 40], ['unit', 120]] as const) { const x = typeof v[k] === 'string' ? (v[k] as string).trim().slice(0, max) : ''; if (x) out[k] = x }          // подпись, а не ключ: длинное режем, а не отклоняем всю пачку
  return out
}

function cleanMem(v: unknown): ReviewMem {
  if (!isObj(v)) throw fail(400, 'bad memory')
  const n = (x: unknown, what: string, a: number, b: number) => { const k = Number(x); if (!Number.isFinite(k) || k < a || k > b) throw fail(400, `bad ${what}`); return k }
  return { s: n(v.s, 'stability', 0, 1e6), d: n(v.d, 'difficulty', 1, 10), last: ms(v.last, 'time'), n: cnt(v.n, 'reps'), l: cnt(v.l, 'lapses'), st: Math.round(n(v.st, 'state', 0, 3)),
    ...(v.step != null ? { step: Math.round(n(v.step, 'step', 0, 9)) } : {}), ...(v.due != null ? { due: ms(v.due, 'due') } : {}) }
}
/** Настройки: желаемое запоминание 0.70–0.97, максимальный интервал 7–36500 дней — для Review и отдельно для колод */
export function cleanAlgo(v: unknown): ReviewAlgo {
  if (!isObj(v)) throw fail(400, 'bad settings')
  const ret = (x: unknown) => { const r = Number(x); if (!Number.isFinite(r) || r < 0.7 || r > 0.97) throw fail(400, 'bad retention'); return Math.round(r * 100) / 100 }
  const max = (x: unknown) => { const m = Number(x); if (!Number.isInteger(m) || m < 7 || m > 36500) throw fail(400, 'bad max interval'); return m }
  const retention = ret(v.retention), maxDays = max(v.maxDays)
  return { retention, maxDays, deckRetention: v.deckRetention == null ? ALGO_DEFAULT.deckRetention : ret(v.deckRetention), deckMaxDays: v.deckMaxDays == null ? ALGO_DEFAULT.deckMaxDays : max(v.deckMaxDays) }
}

export function makeReview({ db, FieldValue }: ReviewDeps) {
  const col = () => db.collection('review')
  const access = makeAccess(db)
  const mine = async (user: TokenUser): Promise<string> => {
    if (user.role === 'teacher') return `teacher_${user.uid}`
    const sid = await access.ownStudentId(user)
    if (!sid) throw fail(403, 'forbidden')
    return sid
  }
  const items = (d: { items?: Record<string, ReviewItem> } | undefined) => d?.items ?? {}
  const months = (d: { mon?: ReviewMonths } | undefined): ReviewMonths => d?.mon ?? {}

  return {
    /** Свой словарь; преподаватель с studentId — словарь ученика */
    async get(user: TokenUser, studentId?: unknown): Promise<ReviewResponse> {
      if (studentId != null && studentId !== '') {
        if (user.role !== 'teacher') throw fail(403, 'forbidden')
        return { items: items((await col().doc(id(studentId, 'student id')).get()).data()) }
      }
      return { items: items((await col().doc(await mine(user)).get()).data()) }
    },

    /** Вся история одного слова (новые сверху); преподаватель с studentId — ученика */
    async history(user: TokenUser, key: unknown, studentId?: unknown): Promise<{ hist: ReviewHist[] }> {
      if (studentId && user.role !== 'teacher') throw fail(403, 'forbidden')
      const who = studentId ? id(studentId, 'student id') : await mine(user)
      const d = (await histRef(db, who, str(key, 'key', REVIEW_LIMITS.key, true)).get()).data()
      return { hist: [...((d?.h ?? []) as ReviewHist[])].sort((a, b) => b.t - a.t) }
    },

    /** Изменённые записи → в свой словарь (остальные не трогаем) */
    async save(user: TokenUser, input: unknown): Promise<{ count: number }> {
      const raw = isObj(input) ? input.items : null
      if (!isObj(raw)) throw fail(400, 'bad body')
      const list = Object.values(raw).filter((v) => !(isObj(v) && typeof v.key === 'string' && v.key.length > REVIEW_LIMITS.key))          // запись с огромным ключом пропускаем, остальные сохраняем
      if (list.length > REVIEW_LIMITS.batch) throw fail(413, 'too many items')
      const clean = list.map((v) => cleanReviewItem(v, 20)), docId = await mine(user)
      let count = 0
      await db.runTransaction(async (tx) => {
        const ref = col().doc(docId), d = (await tx.get(ref)).data(), cur = { ...items(d) }
        const full = clean.map((x) => [x.key, [...(cur[x.key]?.hist ?? []), ...x.hist]] as const)
        for (const x of clean) cur[x.key] = { ...x, hist: x.hist.slice(0, REVIEW_LIMITS.hist) }
        count = Object.keys(cur).length
        if (count > REVIEW_LIMITS.items) throw fail(413, 'too many words')
        tx.set(ref, { items: cur, mon: snapMonths({ ...months(d) }, clean), updatedAt: FieldValue.serverTimestamp() })          // mon — снимки по месяцам (навыки и темы)
        for (const [key, h] of full) if (h.length) tx.set(histRef(db, docId, key), { who: docId, key, h: FieldValue.arrayUnion(...h) }, { merge: true })          // повторы arrayUnion не добавляет
      })
      return { count }
    },

    /** Настройки алгоритма (читают все — по ним сайт считает повторы) */
    async algo(): Promise<ReviewAlgo> {
      const d = (await db.collection('config').doc('reviewAlgo').get()).data()
      try { return d ? cleanAlgo(d) : ALGO_DEFAULT } catch { return ALGO_DEFAULT }
    },
    /** Изменить настройки (только преподаватель — проверка в маршруте) */
    async setAlgo(input: unknown): Promise<ReviewAlgo> {
      const a = cleanAlgo(input)
      await db.collection('config').doc('reviewAlgo').set({ ...a, updatedAt: FieldValue.serverTimestamp() })
      return a
    },

    /** Снимки навыков и тем по месяцам: свои; преподаватель с studentId — ученика */
    async months(user: TokenUser, studentId?: unknown): Promise<ReviewMonths> {
      if (studentId != null && studentId !== '') {
        if (user.role !== 'teacher') throw fail(403, 'forbidden')
        return months((await col().doc(id(studentId, 'student id')).get()).data())
      }
      return months((await col().doc(await mine(user)).get()).data())
    },

    /** Преподаватель: удалить отдельные слова / записи — { keys, studentId? } из словаря ученика, без studentId — из своего */
    async remove(user: TokenUser, input: unknown): Promise<{ count: number }> {
      const b = isObj(input) ? input : {}
      if (!Array.isArray(b.keys) || !b.keys.length || b.keys.length > REVIEW_LIMITS.batch) throw fail(400, 'bad keys')
      const keys = new Set(b.keys.map(String))
      const docId = b.studentId != null && b.studentId !== '' ? id(b.studentId, 'student id') : await mine(user)
      let count = 0
      await db.runTransaction(async (tx) => {
        const ref = col().doc(docId), d = (await tx.get(ref)).data()
        if (!d) return
        const cur = Object.fromEntries(Object.entries(items(d)).filter(([k]) => !keys.has(k)))
        count = Object.keys(cur).length
        tx.set(ref, { ...d, items: cur, updatedAt: FieldValue.serverTimestamp() })
      })
      await dropHist(db, docId, [...keys])
      return { count }
    },

    /** «Очистить»: свой словарь целиком */
    async reset(user: TokenUser): Promise<void> {
      const who = await mine(user)
      await col().doc(who).delete(); await dropHist(db, who)
    },
  }
}
