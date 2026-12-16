// Текст из PDF через Gemini (16.12.2026): в Live-разговор PDF не отправить (он принимает звук, кадры и текст), поэтому сначала обычный generateContent
// с файлом (inlineData) просит переписать текст, а в разговор уходит уже он. Работает и со сканами. Ключи — как у оценки речи: 429 → следующий ключ.
import { ai, mark, retryMs, errText, listModels, bestModel } from '../../utils/gemini'

const API = 'https://generativelanguage.googleapis.com/v1beta/models/'
export const WAIT_PDF = 90_000          // PDF читается дольше короткого запроса
export const PDF_ASK = 'Перепиши весь текст из этого PDF как есть, в порядке чтения. Таблицы — строками, колонки через « | ». Ничего не объясняй, не добавляй от себя, не сокращай. Нет текста — верни пустой ответ.'

export const pdfBody = (data, ask = PDF_ASK) => ({ contents: [{ role: 'user', parts: [{ inlineData: { mimeType: 'application/pdf', data } }, { text: ask }] }], generationConfig: {} })

/** base64 без префикса data: */
export async function b64(blob) {
  const u = new Uint8Array(await blob.arrayBuffer()); let s = ''
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, Array.from(u.subarray(i, i + 0x8000)))
  return btoa(s)
}

const BUSY = (e) => e?.status === 404 || e?.status >= 500
async function one(key, model, body, fetcher) {
  const ac = typeof AbortController !== 'undefined' ? new AbortController() : null, tm = ac && setTimeout(() => ac.abort(), WAIT_PDF)
  let r
  try { r = await fetcher(API + encodeURIComponent(model) + ':generateContent', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify(body), ...(ac ? { signal: ac.signal } : {}) }) }
  catch { clearTimeout(tm); const to = !!ac?.signal.aborted, e = new Error(to ? `Модель «${model}» не ответила за ${WAIT_PDF / 1000} с` : 'Нет связи с Google'); e.status = to ? 504 : 0; e.net = !to; throw e }
  clearTimeout(tm)
  const raw = await r.text()
  if (!r.ok) { let msg = raw; try { msg = JSON.parse(raw).error?.message ?? raw } catch { /* не JSON */ } const e = new Error(errText(r.status, msg, model)); e.status = r.status; e.wait = retryMs(raw); throw e }
  return JSON.parse(raw).candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? ''
}

/** PDF (File / Blob) → текст. Ошибки — по-русски, готовы для тоста */
export async function pdfText(file, { fetcher = fetch } = {}) {
  if (!ai.keys.length) throw new Error('Нужен ключ Gemini в профиле')
  const body = pdfBody(await b64(file))
  let last = null
  for (const x of ai.keys) {
    try {
      let text
      try { text = await one(x.key, ai.model, body, fetcher) }
      catch (e) {
        if (!BUSY(e)) throw e
        const names = await listModels(x.key, fetcher).catch(() => []), tried = [ai.model]          // модель недоступна или перегружена — до двух запасных
        let err = e
        for (let i = 0; i < 2; i++) {
          const m = bestModel(names, tried, i === 1); if (!m) break
          tried.push(m)
          try { text = await one(x.key, m, body, fetcher); err = null; break } catch (e2) { err = e2; if (!BUSY(e2)) throw e2 }
        }
        if (err) throw err
      }
      mark(x, true)
      if (!String(text).trim()) throw Object.assign(new Error('В PDF не нашлось текста'), { empty: true })
      return text
    } catch (e) {
      if (e.empty || e.net) throw e
      last = e
      if (e.status === 429) { mark(x, false, e); continue }          // квота этого ключа — берём следующий
      mark(x, false, e); throw e
    }
  }
  throw last || new Error('Не удалось прочитать PDF')
}
