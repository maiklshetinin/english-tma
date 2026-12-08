// Список текстовых моделей Gemini ключа и их подписи — для «Теста речи» (utils/speech.js, SpeechReport.vue).
const API = 'https://generativelanguage.googleapis.com/v1beta/models'
const MK = 'tma.kp.models'
const rd = (k, d) => { try { return JSON.parse(localStorage.getItem(k) ?? 'null') ?? d } catch { return d } }
const wr = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch { /* приватный режим */ } }
const ver = (n) => parseFloat((n.match(/gemini-(\d+(?:\.\d+)?)/) ?? [])[1] ?? '0')

/** «gemini-3.5-flash-lite» → «Gemini 3.5 Flash Lite» */
export const checkName = (m) => String(m || '').replace(/^gemini-/, 'Gemini ').replace(/-/g, ' ').replace(/\b(flash|lite|pro|preview|latest)\b/g, (x) => x[0].toUpperCase() + x.slice(1))
/** Лимит модели у бесплатного проекта — подпись в списке (из AI Studio → Rate limit, 20.11.2026) */
export const limitOf = (m) => (/lite/i.test(m) ? '500 в сутки' : /flash/i.test(m) ? '20 в сутки' : '')

/** Текстовые модели ключа для проверки: Flash Lite — сверху (их лимит больше), потом Flash; новее — выше. Кэш на сутки */
export async function checkModels(key, fetcher = fetch) {
  const c = rd(MK, { at: 0, list: [] })
  if (c.list.length && Date.now() - c.at < 864e5) return c.list
  try {
    const r = await fetcher(API + '?pageSize=1000', { headers: { 'x-goog-api-key': key } })
    if (!r.ok) return c.list
    const list = (JSON.parse(await r.text()).models ?? []).filter((m) => (m.supportedGenerationMethods ?? []).includes('generateContent'))
      .map((m) => String(m.name).replace(/^models\//, ''))
      .filter((n) => /^gemini-/.test(n) && /flash/i.test(n) && !/(tts|image|live|audio|embed|vision|native|computer|robotics|exp|omni|transcribe|latest)/i.test(n))
      .sort((a, b) => (/lite/i.test(b) ? 1 : 0) - (/lite/i.test(a) ? 1 : 0) || (/preview/i.test(a) ? 1 : 0) - (/preview/i.test(b) ? 1 : 0) || ver(b) - ver(a) || a.length - b.length)
    if (list.length) wr(MK, { at: Date.now(), list })
    return list.length ? list : c.list
  } catch { return c.list }
}
