// Review — «Твой словарь»: слова и фразы из пройденных уроков и их сила (расчёт — pages/review/utils.ts).
// С сервером: словарь в базе у каждого своего (GET/POST /review, server/review.ts). Ответы считаются здесь же сразу,
// а на сервер уходят пачкой (только изменённые записи) через пару секунд; нет сети — ждут в этом браузере и уйдут потом.
// Без сервера (демо, локальная разработка) — только в этом браузере (localStorage), как раньше.
import { reactive } from 'vue'
import { tagHits, type Topic } from '../../utils/skills'
import { applyHits, hitsOf, exName, keyOf, type RItem, type AlgoCfg, type RGrade } from './utils'
import { algo, ALGO_KEY as ALGO } from '../../stores/algo'
export { algo }
import type { Step } from '../../utils/lesson'
import { apiRequest, isDemo, API, fb } from '../../firebase'
import { FRESH_MS } from '../../stores/lazy'
import { ourKey } from '../../composables/useCardMedia'
import { showToast } from '../../composables/useToast'

const KEY = 'tma.review.v1', PEND = 'tma.review.pending.v1', OWNER = 'tma.review.owner.v1'
const BATCH = 200                                     // как REVIEW_LIMITS.batch на сервере
const online = () => !isDemo && !!API && !!fb
const read = <T>(k: string, d: T): T => { try { return JSON.parse(localStorage.getItem(k) ?? 'null') ?? d } catch { return d } }
const write = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch { /* приватный режим */ } }

export const review = reactive<{ items: Record<string, RItem>; sync: 'local' | 'loading' | 'synced' | 'error' }>({
  items: read(KEY, {}), sync: online() ? 'loading' : 'local',
})
/** Настройки алгоритма (FSRS): с сервера; без сервера — в этом браузере */
let algoLoaded = false
export async function loadAlgo(force = false) {
  if (!online() || (algoLoaded && !force)) return
  try { const r = await apiRequest('/review/settings'); if (r.ok) { Object.assign(algo, await r.json()); write(ALGO, { ...algo }); algoLoaded = true } } catch { /* сеть — останутся прежние */ }
}
/** Сохранить настройки (преподаватель). true — сохранено */
export async function saveAlgo(cfg: AlgoCfg): Promise<boolean> {
  if (online()) {
    try { const r = await apiRequest('/review/settings', { method: 'PUT', body: JSON.stringify(cfg) }); if (!r.ok) return false; Object.assign(algo, await r.json()) } catch { return false }
  } else Object.assign(algo, cfg)
  write(ALGO, { ...algo }); return true
}
const pending = new Set<string>(read<string[]>(PEND, []))            // ключи, которые ещё не ушли на сервер
const save = () => { write(KEY, review.items); write(PEND, [...pending]) }

let timer: ReturnType<typeof setTimeout> | undefined, busy = false, inflight: Promise<void> = Promise.resolve()
const later = (ms: number) => { clearTimeout(timer); timer = setTimeout(push, ms) }
function push() { inflight = pushNow(); return inflight }
async function pushNow() {
  if (!online() || busy || !pending.size) return
  busy = true
  const keys = [...pending].slice(0, BATCH)
  const items = Object.fromEntries(keys.filter((k) => review.items[k]).map((k) => [k, review.items[k]]))
  try {
    const r = await apiRequest('/review', { method: 'POST', body: JSON.stringify({ items }) })
    if (!r.ok) throw new Error(String(r.status))
    keys.forEach((k) => pending.delete(k)); save(); review.sync = 'synced'
    if (pending.size) later(300)
  } catch { review.sync = 'error'; later(20_000) }                 // нет сети / сервер спит — повторим
  finally { busy = false }
}

/** Загрузить свой словарь с сервера (при открытии Review и просмотра курса). owner — кто вошёл: сменился — чужое не отправляем.
 *  Словарь у каждого свой и правится отсюда, поэтому прочитанный меньше минуты назад заново не читается (вход на Review и в курс подряд — один запрос);
 *  force — прочитать в любом случае. */
let pulledAt = 0
export async function syncReview(owner?: string | number | null, o: { force?: boolean } = {}) {
  if (!online()) { review.sync = 'local'; return }
  const me = owner == null ? null : String(owner), was = read<string | null>(OWNER, null)
  if (!o.force && pulledAt && Date.now() - pulledAt < FRESH_MS && !(me && was !== me)) { loadAlgo(); if (pending.size && !busy) later(0); return }
  if (me && was !== me) {
    if (was !== null) { review.items = {}; pending.clear() }            // в этом браузере был другой пользователь
    else Object.keys(review.items).forEach((k) => pending.add(k))      // первый раз с сервером — словарь из браузера переезжает в базу
    write(OWNER, me); save()
  }
  review.sync = 'loading'
  loadAlgo()
  try {
    const r = await apiRequest('/review')
    if (!r.ok) throw new Error(String(r.status))
    const srv = ((await r.json()) as { items?: Record<string, RItem> }).items ?? {}
    for (const k of pending) if (review.items[k]) srv[k] = review.items[k]      // ещё не отправленное — новее серверного
    review.items = srv; save(); review.sync = 'synced'; pulledAt = Date.now()
    if (pending.size) later(0)
  } catch { review.sync = 'error' }
}

/** Ответ на экран урока → в словарь */
export function recordStep(step: Step, res: { ok?: boolean | null; wrong?: number[]; grade?: RGrade; took?: number }, ctx: { lesson?: string; course?: string; topic?: Topic; screen?: { key: string; text: string; tr?: string; ek?: string; unit?: string }; noTags?: boolean } = {}) {
  // слова экрана + его навыки и тема урока (вкладка «Грамматика и навыки»)
  // + сам экран (память упражнения — для «Повторения» Chapter); только проверяемые ответы
  const scr = ctx.screen && res.ok != null ? [{ key: ctx.screen.key, kind: 'screen' as const, text: ctx.screen.text, tr: ctx.screen.tr ?? '', ...(ctx.screen.ek ? { ek: ctx.screen.ek } : {}), ...(ctx.screen.unit ? { unit: ctx.screen.unit } : {}), ok: res.ok, ...(res.grade ? { g: res.grade } : {}), ...(res.took != null ? { sec: res.took } : {}) }] : []          // 4 кнопки — только памяти экрана («Повторение» Chapter); навыки и темы остаются верно / неверно
  const hits = [...hitsOf(step, res).map((h) => ({ ...h, ek: step.kind })), ...(ctx.noTags ? [] : tagHits(step, res, ctx.topic)), ...scr]          // noTags — «Повторить эти слова»: только слова, навыки считаются по урокам; if (!hits.length) return
  applyHits(review.items, hits, { ex: exName(step), lesson: ctx.lesson, course: ctx.course }, Date.now(), { ...algo })
  for (const h of hits) { const k = h.key ?? keyOf(h.text); if (review.items[k]) pending.add(k) }
  save(); if (online()) later(2000)
}


/** Слово, которое ученик добавил сам — выбрал в уроке (WordPop) или вписал в Review: ложится как «Новое», без оценки */
export function addWord(word: { text: string; tr?: string; kind?: 'word' | 'phrase' }, ctx: { lesson?: string; course?: string; courseId?: string; ex?: string }) {
  const key = keyOf(word.text); if (!key) return
  applyHits(review.items, [{ ...word, ok: null }], { ex: 'Выбрано в уроке', ...ctx })
  const x = review.items[key]          // слово уже было — берём то, что ученик вписал сейчас
  if (word.tr) x.tr = word.tr
  if (word.kind && x.kind !== 'screen') x.kind = word.kind
  if (ctx.courseId) x.courseId = ctx.courseId          // по нему «Повторить сейчас» берёт слова своего курса
  pending.add(key); save(); if (online()) later(1500)
}

/** Ответ на карточке в «Повторить эти слова»: 1–4, как в колодах */
export function answerWord(key: string, g: 1 | 2 | 3 | 4) {
  const x = review.items[key]; if (!x) return
  applyHits(review.items, [{ key, text: x.text, ok: g > 1, g, steps: true }], { ex: 'Карточка', lesson: 'Повторение слов' }, Date.now(), { ...algo })
  pending.add(key); save(); if (online()) later(1500)
}

/** «Избранное» (как закладка в Busuu): звёздочка в словаре или закладка на экране урока. Слова ещё нет в словаре — сначала
 *  запишем его из экрана («встречалось»). Возвращает, в избранном ли теперь слово */
export function toggleFav(key: string, from?: { step: Step; lesson?: string; course?: string }): boolean {
  if (!review.items[key] && from) recordStep(from.step, { ok: null }, { lesson: from.lesson, course: from.course })
  const x = review.items[key]; if (!x) return false
  if (x.fav) delete x.fav; else x.fav = true
  pending.add(key); save(); if (online()) later(1500)
  return !!x.fav
}

/** Звук слов, который мы сами загрузили в хранилище (папка d/words). Звук из уроков (t/…/c/…) и чужие ссылки — не наши, их не трогаем. */
const ownAudio = (u?: string) => { const k = ourKey(u); return !!k && /^t\/[^/]+\/d\/words\//.test(k) }
/** Удалить файлы звука из хранилища и сказать об этом: «Звук удалён» / «Удалено звуков: N» / ошибка. Не бросает — ошибки только в тосте. */
export async function dropAudio(urls: (string | undefined)[]): Promise<void> {
  const own = [...new Set(urls)].filter((u): u is string => !!u && ownAudio(u))
  if (!own.length || !online()) return
  const done = await Promise.all(own.map(async (u) => {
    try { return (await apiRequest('/media/delete', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: ourKey(u) }) })).ok } catch { return false }
  }))
  const n = done.filter(Boolean).length
  if (n) showToast(n === 1 ? 'Звук удалён' : `Удалено звуков: ${n}`)
  if (n < own.length) showToast('Файл звука не удалился с сервера — он остался в хранилище', null, 'bad')
}

/** Поправить слово прямо на карточке: текст, перевод, звук (audio: '' — убрать). Ключ записи не меняется — история и сила остаются. */
export function editWord(key: string, patch: { text?: string; tr?: string; audio?: string }): boolean {
  const x = review.items[key]; if (!x) return false
  const text = patch.text?.trim(), old = x.audio
  if (text) x.text = text.slice(0, 200)
  if (patch.tr != null) x.tr = patch.tr.trim().slice(0, 200)
  if (patch.audio != null) { if (patch.audio) x.audio = patch.audio; else delete x.audio }
  if (old && old !== x.audio) void dropAudio([old])          // заменили или убрали звук — старый файл не нужен
  pending.add(key); save(); if (online()) later(800)
  return true
}

/** «Очистить» — свой словарь целиком, и на сервере. Сначала ждём отправку, которая уже в пути, — иначе она вернула бы слова на сервер.
 *  true — очищено (без сервера — только в этом браузере), false — сервер не ответил. */
export async function resetReview(): Promise<boolean> {
  clearTimeout(timer); await inflight.catch(() => {})
  const files = Object.values(review.items).map((x) => x.audio)
  review.items = {}; pending.clear(); save(); pulledAt = 0
  if (!online()) return true
  try { const r = await apiRequest('/review/reset', { method: 'POST', body: '{}' }); if (r.ok) void dropAudio(files); return r.ok } catch { return false }
}

/** Преподаватель: удалить отдельные слова из своего словаря — и в браузере, и на сервере. false — сервер не ответил. */
export async function removeReview(keys: string[]): Promise<boolean> {
  clearTimeout(timer); await inflight.catch(() => {})
  const files = keys.map((k) => review.items[k]?.audio)          // звук слов — удалим из хранилища, когда сервер подтвердит
  for (const k of keys) { delete review.items[k]; pending.delete(k) }
  save()
  if (!online()) return true
  try { const r = await apiRequest('/review/remove', { method: 'POST', body: JSON.stringify({ keys }) }); if (r.ok) void dropAudio(files); return r.ok } catch { return false }
}
