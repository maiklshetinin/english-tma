// Связь с внешним миром: Firebase (вход по токену), адрес нашего сервера и запросы к нему.
// Вынесено отдельно, чтобы сторы и composables могли им пользоваться, не импортируя друг друга по кругу.
import { initializeApp } from 'firebase/app'
import { connectAuthEmulator, getAuth } from 'firebase/auth'

const env = import.meta.env
export const tg = window.Telegram?.WebApp
export const API: string | undefined = env.VITE_API_URL            // https://….onrender.com
export const BOT_USERNAME: string | undefined = env.VITE_BOT_USERNAME   // для кнопки входа в браузере
export const fb = env.VITE_FIREBASE_API_KEY
  ? getAuth(initializeApp({ apiKey: env.VITE_FIREBASE_API_KEY, authDomain: env.VITE_FIREBASE_AUTH_DOMAIN, projectId: env.VITE_FIREBASE_PROJECT_ID, appId: env.VITE_FIREBASE_APP_ID }))
  : null
/** Дев-режим (npm run local / npm run dev, vite --mode emu): подписанный initData берётся из .env.emu (tools/local.mjs) вместо Telegram;
 *  в обычной сборке (другой mode) эти переменные не читаются вовсе. VITE_AUTH_EMULATOR — адрес эмулятора Firebase Auth (только полный локальный стек). */
const emu = env.MODE === 'emu'
if (fb && emu && env.VITE_AUTH_EMULATOR) connectAuthEmulator(fb, env.VITE_AUTH_EMULATOR, { disableWarnings: true })
/** Данные входа: из Telegram, а в дев-режиме — подписанные скриптом. Пусто — обычный браузер. */
export const initData: string = tg?.initData || (emu && env.VITE_DEV_INIT_DATA) || ''
/** Локальная разработка без Telegram: сервера нет, данные — демо в памяти. */
export const isDemo = !initData && !!env.DEV

/** Выход нужен только в браузере: в Telegram вход автоматический. */
export const canLogout = !initData && !!fb

/** Заголовки «живого» соединения (useLive): X-Live-Cid — чтобы сервер не слал «обнови» тому, кто сам правил. */
export const liveHeaders: Record<string, string> = {}

/** Подслушка запросов для вкладки «Сеть» панели разработчика (composables/useNetLog.js ставит её при старте) */
export interface NetTap { start(e: { method: string; path: string; body?: unknown }): number; end(id: number, r: Response | null, err?: unknown): void }
export const net: { tap: NetTap | null } = { tap: null }

/** Запрос к нашему серверу с Firebase ID-токеном (он сам обновляется). */
export const apiFetch = async (path: string, opts: RequestInit = {}): Promise<Response> => {
  const id = net.tap?.start({ method: (opts.method || 'GET').toUpperCase(), path, body: opts.body }) ?? 0
  try {
    const token = await fb?.currentUser?.getIdToken()
    const r = await fetch(`${API}${path}`, { ...opts, headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }), ...liveHeaders, ...opts.headers } })
    if (id) net.tap?.end(id, r)
    return r
  } catch (e) { if (id) net.tap?.end(id, null, e); throw e }
}

/** То же, но сетевая ошибка превращается в понятное сообщение (бесплатный Render может спать до ~30 с). */
export async function apiRequest(path: string, opts?: RequestInit): Promise<Response> {
  try { return await apiFetch(path, opts) } catch { throw new Error('Сервер не отвечает. Если он спал — подождите полминуты и повторите.') }
}
