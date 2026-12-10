// Кэш снимков экранов (значки в меню «Exercise» — ExerciseMini, карточки на доске — StepShot): раз рисуем живым LessonPlayer, снимаем в картинку
// (html-to-image) и кладём в IndexedDB; дальше — обычный <img>, без монтирования плеера (06.12.2026 — доска и меню тормозили из-за десятков живых экранов).
// Отдельная база, чтобы не трогать tma-course-media (там видео и фото курса).
// Когда снимки устарели (поменяли LessonPlayer, стили карточки или шаблон) — поднять MINI_VER: ключ другой, старые не подходят и сами пересоберутся.
import { toCanvas, getFontEmbedCSS } from 'html-to-image'

export const MINI_VER = 1
const DB = 'tma-mini-shots', ST = 's'
let dbp = null
const db = () => (dbp ??= new Promise((ok, no) => {
  const r = indexedDB.open(DB, 1)
  r.onupgradeneeded = () => r.result.createObjectStore(ST)
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error)
}).catch((e) => { dbp = null; throw e }))
const tx = async (mode, fn) => {
  const d = await db()
  return new Promise((ok, no) => { const t = d.transaction(ST, mode), r = fn(t.objectStore(ST)); t.oncomplete = () => ok(r?.result ?? null); t.onerror = t.onabort = () => no(t.error) })
}

// Отладка (пока смотрим, как это работает): логи «[mini]» в консоли и значок состояния на плитке. Выключить: localStorage.miniShotsDebug = 'off'
export const DEBUG = (() => { try { return localStorage.getItem('miniShotsDebug') !== 'off' } catch { return true } })()
export const log = (...a) => DEBUG && console.log('%c[mini]', 'color:#1278b0;font-weight:700', ...a)
const stat = { hit: 0, made: 0, fail: 0, wait: 0 }

export const shotKey = (id, size) => `${id}:${size}:v${MINI_VER}`
export const shotsOn = () => { try { return localStorage.getItem('miniShots') !== 'off' } catch { return true } }          // выключатель: localStorage.miniShots = 'off'
/** короткий хеш строки (FNV-1a) — для ключа снимка экрана по его содержимому */
export const hashOf = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) } return (h >>> 0).toString(36) }

// снимок = { url, w, h }: ссылка на картинку и размер элемента (в css-пикселях) в момент съёмки — чтобы <img> встал на то же место
const mem = new Map()                                    // ключ → снимок (один на всех, у кого такой же ключ; ссылки не отзываем — их десятки, не тысячи)
const failed = new Set()                                 // не получилось снять (чужие картинки и т. п.) — в эту сессию не пробуем снова
const entryOf = (key, v) => { const blob = v instanceof Blob ? v : v.blob, e = { url: URL.createObjectURL(blob), w: v.w || 0, h: v.h || 0, size: blob.size }; mem.set(key, e); return e }

/** снимок из памяти, если уже подняли из базы (без ожидания) */
export const peek = (key) => mem.get(key) ?? null
/** снимок из IndexedDB → { url, w, h } или null, если его там нет */
export async function cached(key) {
  if (mem.has(key)) return mem.get(key)
  try {
    const v = await tx('readonly', (s) => s.get(key))
    if (v) { const e = entryOf(key, v); stat.hit++; DEBUG && console.debug('[mini] из кэша', key, Math.round(e.size / 1024) + ' КБ'); return e }
  } catch { /* нет IndexedDB — живой экран */ }
  return null
}

// снимаем по одному и в паузах между кадрами, чтобы не дёргать доску
let chain = Promise.resolve(), warmed = false, fontP = null
const idle = () => new Promise((r) => (window.requestIdleCallback ? requestIdleCallback(r, { timeout: 800 }) : setTimeout(r, 50)))
const frames = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
const SAFARI = typeof navigator !== 'undefined' && /^((?!chrome|android).)*safari/i.test(navigator.userAgent)
// шрифты для снимков собираем один раз (иначе html-to-image читает и скачивает их на каждый кадр)
const fonts = (el) => (fontP ??= getFontEmbedCSS(el).catch(() => { fontP = null; return undefined }))

/**
 * снять el (корень значка / экрана) и сохранить; вернёт { url, w, h } или null.
 * hooks.start() — снимаем прямо сейчас; hooks.ok() — перед самой съёмкой: false = передумали (экран выбрали, правят и т. п.)
 */
export function shoot(key, el, hooks = {}) {
  if (failed.has(key)) return Promise.resolve(null)
  if (mem.has(key)) return Promise.resolve(mem.get(key))
  stat.wait++; log(`в очереди: ${key} (впереди ${stat.wait - 1})`)
  const job = chain.then(() => capture(key, el, hooks))
  chain = job.catch(() => {})
  return job
}
async function capture(key, el, hooks) {
  const t0 = performance.now()
  try {
    if (mem.has(key)) { stat.wait--; return mem.get(key) }
    await idle(); await document.fonts?.ready; await frames()
    if (!el?.isConnected) { stat.wait--; log('пропуск (элемента уже нет на экране):', key); return null }
    if (hooks.ok && !hooks.ok()) { stat.wait--; log('пропуск (передумали):', key); return null }
    const w = el.offsetWidth, h = el.offsetHeight; if (!w || !h) { stat.wait--; log('пропуск (нулевой размер):', key); return null }
    hooks.start?.(); log('снимаю:', key)
    const opts = { pixelRatio: 2, width: w, height: h, fontEmbedCSS: await fonts(el), filter: (n) => !n.classList?.contains('dbg') }          // метку состояния в снимок не берём
    if (SAFARI && !warmed) { warmed = true; await toCanvas(el, opts).catch(() => {}) }          // Safari в первый раз рисует без шрифтов и картинок — прогревочный кадр
    const c = await toCanvas(el, opts)
    const blob = await new Promise((ok) => c.toBlob(ok, 'image/webp', 0.9))
    if (!blob) throw new Error('empty')
    try { await tx('readwrite', (s) => s.put({ blob, w, h }, key)) } catch { /* места нет — покажем из памяти, в следующий раз снимем снова */ }
    const e = entryOf(key, { blob, w, h })
    stat.wait--; stat.made++
    log(`готово: ${key} · ${Math.round(performance.now() - t0)} мс · ${w}×${h} · ${Math.round(blob.size / 1024)} КБ · всего снято ${stat.made}, из кэша ${stat.hit}, ошибок ${stat.fail}, в очереди ${stat.wait}`)
    return e
  } catch (e) { failed.add(key); stat.wait--; stat.fail++; DEBUG && console.warn('[mini] не вышло:', key, e); return null }
}

/** снять el прямо сейчас, без очереди и без записи в базу — снимок «как сейчас» (с ответами на экране); → { url, w, h, size } или null. Ссылку отзывает тот, кто взял (URL.revokeObjectURL) */
export async function grab(el) {
  try {
    await document.fonts?.ready; await frames()
    const w = el?.offsetWidth, h = el?.offsetHeight; if (!el?.isConnected || !w || !h) return null
    const c = await toCanvas(el, { pixelRatio: 2, width: w, height: h, fontEmbedCSS: await fonts(el), filter: (n) => !n.classList?.contains('dbg') })
    const blob = await new Promise((ok) => c.toBlob(ok, 'image/webp', 0.9)); if (!blob) return null
    log(`снимок «как сейчас»: ${w}×${h} · ${Math.round(blob.size / 1024)} КБ (в базу не пишется)`)
    return { url: URL.createObjectURL(blob), w, h, size: blob.size }
  } catch (e) { DEBUG && console.warn('[mini] не вышло (снимок «как сейчас»):', e); return null }
}

export const didFail = (key) => failed.has(key)
export const markFailed = (key, why) => { failed.add(key); log('остаётся живым:', key, '—', why) }
/** сбросить все снимки (если что-то выглядит не так, а MINI_VER поднимать не хочется) */
export async function clearShots() {
  try { await tx('readwrite', (s) => s.clear()) } catch { /* нечего чистить */ }
  mem.forEach((e) => URL.revokeObjectURL(e.url)); mem.clear(); failed.clear(); log('кэш снимков очищен')
}
if (DEBUG && typeof window !== 'undefined') window.clearShots = clearShots          // в консоли: clearShots()
