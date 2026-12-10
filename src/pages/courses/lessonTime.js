// Время по урокам за сегодня (07.12.2026): на карточке Chapter у урока — сколько потрачено и мини-путь «кружок = вопрос, над ним время».
// Берётся из той же пачки, что уходит в журнал заходов (utils/runlog.js → send): в ней по каждому экрану накопленные sec и ответил / нет.
// Пачка за заход приходит много раз и каждый раз с итогом захода, поэтому пишем по run — ПЕРЕЗАПИСЬЮ, а сумму считаем при чтении: двойного счёта нет.
// Пишется в момент отправки, а дошло ли до сервера — не важно (это «что я делал»). Живёт один календарный день: новый день — пустой объект.
// Хранится только в этом браузере: tma.lessonTime.<курс> = { d: 'YYYY-MM-DD', items: { <урок>: { runs: { <run>: { at, sec, fin, steps: { <экран>: [сек, 1 — ответил, сколько раз ответил] } } } } } }
// 08.12.2026: третье число — сколько раз ответили на экран за заход (ошибка → экран вернулся, или урок прошли заново): сумма по заходам = «×N» на кружке карточки урока, как в плеере.
// Старые записи без третьего числа читаются как раньше (ответил = 1 раз).
// 10.12.2026: «Повторение» и «Повторить навыки» пишутся сюда же (id rv-… / sk-…) — в «сегодня» по курсу и по главе они теперь тоже считаются (allLT, repeatSecs).
import { dayOf, isDone } from '../../utils/runlog'

export const LT_KEY = (cid) => 'tma.lessonTime.' + cid
const fresh = (now) => ({ d: dayOf(now), items: {} })

/** сегодняшний объект курса (если сохранён за другой день — пустой) */
export function readLT(cid, now = Date.now()) {
  try {
    const v = JSON.parse(localStorage.getItem(LT_KEY(cid)) || 'null')
    if (v && v.d === dayOf(now) && v.items && typeof v.items === 'object') return v
  } catch { /* приватный режим / битый json */ }
  return fresh(now)
}

/** Записать пачку журнала (то, что отправляет makeRunLog). Возвращает новый объект курса. */
// 09.12.2026: счёт общий с журналом — только выполненные упражнения и их «время выполнения» (took от плеера).
// Просто заход в урок и сидение на экране не считаются. tooks = { <экран>: { <место в очереди>: сек } }
export function addLT(cid, itemId, body, tooks = {}, now = Date.now()) {
  const lt = readLT(cid, now)
  const steps = {}
  for (const [id, e] of Object.entries(body?.steps ?? {})) {
    const took = Object.values(tooks[id] ?? {}), done = isDone(e) || took.length > 0
    const sec = took.length ? took.reduce((a, b) => a + b, 0) : done ? e.sec || 0 : 0          // без took (экран без замера) — время экрана
    steps[id] = [Math.max(0, sec), done ? 1 : 0, Math.max(0, Math.min(100, Math.round(e.t || 0)))]
  }
  if (!Object.values(steps).some((s) => s[1])) return lt          // ничего не выполнил — нечего считать
  const it = (lt.items[itemId] ??= { runs: {} })
  it.runs[body.run] = { at: body.at ?? now, sec: Object.values(steps).reduce((a, s) => a + s[0], 0), fin: !!body.fin, steps }
  try { localStorage.setItem(LT_KEY(cid), JSON.stringify(lt)) } catch { /* приватный режим */ }
  return lt
}

/** Урок за сегодня: { total — сек, passes — сек каждого захода (по порядку), steps: { <экран>: { sec — сумма заходов, done — ответил хоть раз, n — сколько раз всего прошли экран } } } или null */
export function viewLT(lt, itemId, now = Date.now()) {
  if (!lt || lt.d !== dayOf(now)) return null
  const it = lt.items?.[itemId]; if (!it) return null
  const runs = Object.values(it.runs).sort((a, b) => a.at - b.at)
  if (!runs.length) return null
  const steps = {}
  for (const r of runs) for (const [id, [sec, d, t]] of Object.entries(r.steps)) { const s = (steps[id] ??= { sec: 0, done: false, n: 0 }); s.sec += sec; if (d) s.done = true; s.n += Math.max(d ? 1 : 0, t || 0) }
  return { total: runs.reduce((a, r) => a + r.sec, 0), passes: runs.map((r) => r.sec), steps }
}

/** Всего за сегодня по списку уроков (шапка Chapter) */
export const dayLT = (lt, ids, now = Date.now()) => ids.reduce((a, id) => a + (viewLT(lt, id, now)?.total ?? 0), 0)

/** Всё за сегодня по курсу — и уроки, и «Повторение» (rv-…), и «Повторить навыки» (sk-…): сумма по всем записям, какие id ни были. */
export const allLT = (lt, now = Date.now()) => (!lt || lt.d !== dayOf(now) ? 0 : Object.keys(lt.items ?? {}).reduce((a, id) => a + (viewLT(lt, id, now)?.total ?? 0), 0))

/** Время повторений за сегодня по экранам: { <экран>: сек } — чтобы отнести его к главе, где экран живёт. */
export function repeatSecs(lt, now = Date.now()) {
  const out = {}
  if (!lt || lt.d !== dayOf(now)) return out
  for (const id of Object.keys(lt.items ?? {})) {
    if (!/^(rv|sk)-/.test(id)) continue
    for (const [sid, s] of Object.entries(viewLT(lt, id, now)?.steps ?? {})) out[sid] = (out[sid] ?? 0) + s.sec
  }
  return out
}

/** «заход / захода / заходов» */
export const runWord = (n) => (n % 10 === 1 && n % 100 !== 11 ? 'заход' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? 'захода' : 'заходов')
