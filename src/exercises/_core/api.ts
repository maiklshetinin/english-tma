// Общее для «Запрос в API» (24.11.2026): как показать запрос по сети — ему нужны и requests.ts, и <тип>/editor.ts.
const LIVE_URL = 'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent'          // адрес Live API — для подписи «Запрос в API» (у каждого упражнения свой live.js)

export interface Req { to: string; via: string; body: unknown; note?: string; own?: string }
export const GEN = 'https://generativelanguage.googleapis.com/v1beta/models/'
export const post = (m: string) => `POST ${GEN}${m}:generateContent  ·  x-goog-api-key: ‹ключ›`
export const ws = `WebSocket ${LIVE_URL}?key=‹ключ› — первое сообщение`
export const AUDIO = '‹звук WAV, base64›', PCM = '‹PCM 16 кГц, 100 мс, base64›'
export const auto = (m: string, what: string) => (!m || m === 'auto' ? `‹${what}›` : m)
