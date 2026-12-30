// Ученики и приглашения. Сайт НЕ ходит в Firestore напрямую: всё идёт через эти функции на сервере,
// а доступ определяется ролью из проверенного токена. Тест: node students.test.mjs
import { dropHist } from './reviewHist.js'
import crypto from 'node:crypto'
import type { Firestore, FieldValue as FV } from 'firebase-admin/firestore'
import { fail } from './login.js'
import { LEVELS } from './types.js'
import { cleanUsername, isUsername } from './tgphoto.js'
import { addDays } from './schedule.js'
import { dropAfterWrites } from './cache.js'
import { freeColor, spreadColors } from './colors.js'
import { makeStudentsView, pub, iso } from './studentsView.js'
import type { ArchivedStudent, Level, PriceChange, Student, StudentDoc, StudentInput, TokenUser } from './types.js'

export { LEVELS }
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

const ID = /^[\w-]{1,64}$/
const SEEN_WRITE_MS = 10 * 60_000       // «в сети»: в базу — не чаще раза в 10 минут

// Цена из запроса: пусто → 0, иначе число 0–100000 с точностью до копеек; остальное — 400
const parsePrice = (raw: unknown): number => {
  const n = raw == null || raw === '' ? 0 : Number(raw)
  if (!Number.isFinite(n) || n < 0 || n > 100000) throw fail(400, 'bad price')
  return Math.round(n * 100) / 100
}
// Ключ «ближайший следующий час» в часовом поясе расписания: 'YYYY-MM-DDTHH'. Новая цена действует для уроков, которые начнутся с него;
// урок текущего часа (уже идёт) и всё прошедшее остаются по старой цене.
export function nextHourKey(tz: string, now: Date): string {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(now).map((x) => [x.type, x.value]))
  const h = Number(p.hour) + 1, date = `${p.year}-${p.month}-${p.day}`
  return h === 24 ? `${addDays(date, 1)}T00` : `${date}T${String(h).padStart(2, '0')}`
}

export interface StudentsDeps {
  db: Firestore; FieldValue: Pick<typeof FV, 'serverTimestamp' | 'delete'>
  tz?: string; now?: () => Date                                  // часовой пояс расписания и «сейчас» (для тестов)
  photoByUsername?: (username: string) => Promise<string>      // фото по нику из Telegram; не передан — фото не ищем
}

export function makeStudents({ db, FieldValue, photoByUsername, tz = 'Europe/Moscow', now = () => new Date() }: StudentsDeps) {
  const col = () => db.collection('students')
  // Список учеников — одним документом studentsView/all (studentsView.ts), из памяти сервера (cache.ts); любая правка учеников обновляет и его
  const view = makeStudentsView(db, FieldValue)
  const seenMem = new Map<string, { uid: string; at: number; wrote: number }>()      // «в сети» — в памяти (см. seen)
  const withSeen = (x: Student): Student => { const at = seenMem.get(x.id)?.at; return at && at > (x.lastSeenAt ?? 0) ? { ...x, lastSeenAt: at } : x }

  const api = {
    // «В сети»: ученик открыл приложение — раз в минуту сообщает (зелёная точка у преподавателя, как в Telegram).
    // Чтобы не тратить чтения и записи базы каждую минуту: время держим в памяти сервера (преподавателям оно уходит сразу
    // через живое соединение — index.ts → live), а в базу пишем не чаще раза в 10 минут (для подписи «был(а) … назад» после
    // перезапуска сервера). Запись ученика читаем один раз — проверить, что она его. Возвращает { id, at } или null (не чаще раза в 30 с).
    async seen(user: TokenUser): Promise<{ id: string; at: number } | null> {
      if (user.role !== 'student' || !user.studentId) return null
      const sid = String(user.studentId), ref = col().doc(sid), t = now().getTime()
      let m = seenMem.get(sid)
      if (!m || m.uid !== user.uid) {
        const d = await ref.get()
        if (!d.exists || d.get('archived') || `tg:${d.get('tgId')}` !== user.uid) return null
        m = { uid: user.uid, at: 0, wrote: Number(d.get('lastSeenAt')) || 0 }; seenMem.set(sid, m)
      }
      if (t - m.at < 30_000) return null
      m.at = t
      if (t - m.wrote >= SEEN_WRITE_MS) { m.wrote = t; await ref.update({ lastSeenAt: t }); await view.patch(sid, { lastSeenAt: t }) }
      return { id: sid, at: t }
    },
    /** Кто отмечался за последние 5 минут: { studentId: время } — новому окну преподавателя при подключении */
    recentSeen(): Record<string, number> {
      const t = now().getTime(), out: Record<string, number> = {}
      for (const [id, m] of seenMem) if (m.at && t - m.at < 5 * 60_000) out[id] = m.at
      return out
    },
    // Преподаватель — все активные ученики; ученик — только своя запись, и только если она всё ещё привязана к его аккаунту
    async list(user: TokenUser): Promise<Student[]> {
      if (user.role === 'teacher') return (await view.read()).alive.map(withSeen)
      if (user.role === 'student' && user.studentId) {
        const d = await col().doc(String(user.studentId)).get()
        return d.exists && !d.get('archived') && `tg:${d.get('tgId')}` === user.uid ? [pub(d.id, d.data() as StudentDoc)] : []
      }
      return []
    },

    async create(input: Partial<StudentInput> | undefined, by: string): Promise<Student> {
      const name = String(input?.name ?? '').trim()
      const level = String(input?.level ?? 'A1') as Level
      const pack = Math.min(100, Math.max(1, Math.round(Number(input?.packageSize) || 8)))
      if (!name || name.length > 40) throw fail(400, 'name required (1–40 chars)')
      if (!(LEVELS as readonly string[]).includes(level)) throw fail(400, 'bad level')
      const username = cleanUsername(input?.username)
      if (username && !isUsername(username)) throw fail(400, 'bad username')
      const price = parsePrice(input?.price)
      let photoUrl = ''
      if (username && photoByUsername) { try { photoUrl = await photoByUsername(username) } catch { /* нет сети или Telegram не ответил — просто без фото */ } }
      const week = new Date(); week.setDate(week.getDate() + 7)
      const data: StudentDoc = {
        name, level, color: freeColor((await view.read()).alive, name), status: 'invited', archived: false, tgId: null, username, photoUrl, price, priceHistory: [{ from: '', price }],
        streak: 0, coins: 0, createdBy: by, createdAt: FieldValue.serverTimestamp(),
        payment: { status: 'due', until: ymd(week), lessonsLeft: 0, packageSize: pack },
      }
      const ref = await col().add(data), out = pub(ref.id, data)
      await view.put(out)
      return out
    },

    // Разовое перераспределение цветов (запускается при старте сервера, отметка — meta/colors-v2).
    // Сначала ученики без фото, среди них — у кого больше уроков за последние 4 недели. Прежние цвета сохраняются в отметке.
    async recolor(): Promise<number> {
      const mark = db.collection('meta').doc('colors-v2')
      if ((await mark.get()).exists) return 0
      const since = addDays(now().toISOString().slice(0, 10), -28), lessons = new Map<string, number>()
      for (const d of (await db.collection('lessons').where('date', '>=', since).get()).docs)
        for (const id of (d.get('studentIds') as string[] | undefined) ?? []) lessons.set(id, (lessons.get(id) ?? 0) + 1)
      const list = (await col().get()).docs
        .map((d) => ({ id: d.id, ref: d.ref, ...(d.data() as StudentDoc) }))
        .filter((s) => !s.archived)
        .sort((a, b) => Number(!!a.photoUrl) - Number(!!b.photoUrl) || (lessons.get(b.id) ?? 0) - (lessons.get(a.id) ?? 0) || a.id.localeCompare(b.id))
      const before = Object.fromEntries(list.map((s) => [s.id, s.color]))
      const batch = db.batch()
      const changed = spreadColors(list).filter((s) => s.color !== before[s.id])
      for (const s of changed) batch.update(s.ref, { color: s.color })
      batch.set(mark, { at: FieldValue.serverTimestamp(), before })
      await batch.commit()
      await view.drop()
      return changed.length
    },

    // Имя и уровень (любое из полей). Имя 1–40 символов, уровень — из LEVELS. Архивного не правим.
    async update(id: string, input: { name?: unknown; level?: unknown } | undefined): Promise<Student> {
      if (!ID.test(id)) throw fail(400, 'studentId required')
      const patch: Partial<StudentDoc> = {}
      if (input?.name !== undefined) { const name = String(input.name ?? '').trim(); if (!name || name.length > 40) throw fail(400, 'name required (1–40 chars)'); patch.name = name }
      if (input?.level !== undefined) { if (!(LEVELS as readonly string[]).includes(String(input.level))) throw fail(400, 'bad level'); patch.level = String(input.level) as Level }
      if (!Object.keys(patch).length) throw fail(400, 'nothing to change')
      const ref = col().doc(id), st = await ref.get()
      if (!st.exists || st.get('archived')) throw fail(404, 'student not found')
      await ref.update(patch)
      const out = pub(id, { ...(st.data() as StudentDoc), ...patch })
      await view.put(out)
      return out
    },

    // Ник Telegram у уже созданного ученика: ставим ник и заново ищем фото по нему.
    // Пока ученик не открыл приглашение; после входа ник и фото приходят из его настоящего аккаунта.
    async setUsername(id: string, raw: unknown): Promise<Student> {
      if (!/^[\w-]{1,64}$/.test(id)) throw fail(400, 'studentId required')
      const username = cleanUsername(raw)
      if (!isUsername(username)) throw fail(400, 'bad username')
      const ref = col().doc(id), st = await ref.get()
      if (!st.exists || st.get('archived')) throw fail(404, 'student not found')
      if (st.get('tgId')) throw fail(409, 'student already linked to an account')
      let photoUrl = ''
      if (photoByUsername) { try { photoUrl = await photoByUsername(username) } catch { photoUrl = st.get('photoUrl') || '' } }   // сбой поиска — оставляем, что было
      await ref.update({ username, photoUrl })
      const out = pub(id, { ...(st.data() as StudentDoc), username, photoUrl })
      await view.put(out)
      return out
    },

    // Новая цена урока. Действует для уроков, что начнутся со следующего часа; прошедшие уроки остаются по старой цене (см. PriceChange).
    async setPrice(id: string, raw: unknown): Promise<Student> {
      if (!/^[\w-]{1,64}$/.test(id)) throw fail(400, 'studentId required')
      const price = parsePrice(raw)
      const ref = col().doc(id), st = await ref.get()
      if (!st.exists || st.get('archived')) throw fail(404, 'student not found')
      const doc = st.data() as StudentDoc
      const was = doc.price ?? 0
      const history: PriceChange[] = [...(doc.priceHistory ?? [{ from: '', price: was }])]       // у старых записей истории нет: прежняя цена действовала всегда
      if (price !== was || !doc.priceHistory) {
        const from = nextHourKey(tz, now())
        if (price !== was) {
          if (history.at(-1)!.from === from) history[history.length - 1] = { from, price }         // вторая правка в тот же час заменяет первую, прошлое не трогаем
          else history.push({ from, price })
        }
        await ref.update({ price, priceHistory: history.slice(-200) })
      }
      const out = pub(id, { ...doc, price, priceHistory: history.slice(-200) })
      await view.put(out)
      return out
    },

    // Одноразовое приглашение для записи ученика
    async invite(studentId: string, by: string): Promise<string> {
      if (!/^[\w-]{1,64}$/.test(studentId)) throw fail(400, 'studentId required')
      const st = await col().doc(studentId).get()
      if (!st.exists || st.get('archived')) throw fail(404, 'student not found')
      const code = crypto.randomBytes(12).toString('base64url')
      await db.collection('invites').doc(code).set({ studentId, createdBy: by, createdAt: FieldValue.serverTimestamp() })
      return code
    },

    // Архив (для раздела «Архив» у преподавателя): сначала недавно архивированные
    async listArchived(): Promise<ArchivedStudent[]> {
      return [...(await view.read()).archived]
        .sort((a, b) => (b.archivedAt ?? '').localeCompare(a.archivedAt ?? '') || a.name.localeCompare(b.name))
    },

    // Вернуть из архива. Старый аккаунт доступ уже потерял (users/tg:<id> удалён при архивации), поэтому запись снова «ждёт приглашения»:
    // ученику нужна новая ссылка (её создаёт маршрут). Путь, прогресс слов и история уроков сохранились.
    async restore(id: string): Promise<Student> {
      if (!ID.test(id)) throw fail(400, 'studentId required')
      const ref = col().doc(id), st = await ref.get()
      if (!st.exists) throw fail(404, 'student not found')
      if (!st.get('archived')) throw fail(409, 'student is not archived')
      const patch = { archived: false, archivedAt: null, status: 'invited' as const, tgId: null }
      await ref.update(patch)
      const out = pub(id, { ...(st.data() as StudentDoc), ...patch })
      await view.restore(out)
      return out
    },

    // Удалить навсегда — только из архива. Расписание чистит schedule.purgeStudent (вызывается раньше, ему нужно имя);
    // здесь — сама запись, путь, прогресс повторений, приглашения, аккаунт и назначения колод.
    async purge(id: string): Promise<{ name: string }> {
      if (!ID.test(id)) throw fail(400, 'studentId required')
      const ref = col().doc(id), st = await ref.get()
      if (!st.exists) throw fail(404, 'student not found')
      if (!st.get('archived')) throw fail(409, 'archive the student first')
      const batch = db.batch()
      batch.delete(ref)
      batch.delete(db.collection('paths').doc(id))
      batch.delete(db.collection('srs').doc(id))
      await dropHist(db, id)
      batch.delete(db.collection('review').doc(id))          // «Твой словарь» ученика
      batch.delete(db.collection('courseProgress').doc(id))  // прохождение курсов
      for (const d of (await db.collection('invites').where('studentId', '==', id).get()).docs) batch.delete(d.ref)
      for (const d of (await db.collection('users').where('studentId', '==', id).get()).docs) batch.delete(d.ref)
      for (const d of (await db.collection('decks').where('assigned', 'array-contains', id).get()).docs)
        batch.update(d.ref, { assigned: (d.get('assigned') as string[]).filter((x) => x !== id) })
      await batch.commit()
      await view.remove(id)
      return { name: String(st.get('name') || '') }
    },

    /** Имя ученика, если он в архиве (для удаления навсегда); иначе 404 / 409. */
    async archivedName(id: string): Promise<string> {
      if (!ID.test(id)) throw fail(400, 'studentId required')
      const st = await col().doc(id).get()
      if (!st.exists) throw fail(404, 'student not found')
      if (!st.get('archived')) throw fail(409, 'archive the student first')
      return String(st.get('name') || '')
    },

    // Архив: скрывает запись, закрывает аккаунту доступ, гасит неиспользованные приглашения
    async archive(id: string): Promise<void> {
      const ref = col().doc(id), st = await ref.get()
      if (!st.exists) throw fail(404, 'student not found')
      const batch = db.batch()
      batch.update(ref, { archived: true, archivedAt: FieldValue.serverTimestamp() })
      if (st.get('tgId')) batch.delete(db.collection('users').doc(`tg:${st.get('tgId')}`))
      for (const d of (await db.collection('invites').where('studentId', '==', id).get()).docs) if (!d.get('usedBy')) batch.delete(d.ref)
      await batch.commit()
      await view.archive(id, st.data() as StudentDoc, now().toISOString())
    },
  }
  // кэш (cache.ts): после любой правки — сбросить прочитанное (students:, c:, g:)
  return dropAfterWrites(api, db, ['students:', 'c:', 'g:'], ['seen', 'list', 'listArchived', 'recentSeen', 'archivedName'])
}
