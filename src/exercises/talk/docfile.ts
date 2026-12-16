// JSON и PDF в чат «Разговора» (16.12.2026): файл ложится в поле, как картинка, и уходит в Live ТЕКСТОМ вместе с сообщением ученика.
// Live принимает только звук, кадры и текст, поэтому JSON читается как есть (сжимается в одну строку), а PDF сначала читает Gemini (utils/pdfText.js) — сюда приходит уже текст.
export type DocKind = 'json' | 'pdf'
export interface Doc { kind: DocKind; text: string; chars: number; cut: boolean }

export const MAX_JSON = 500 * 1024          // байт: больше — слишком много для разговора
export const MAX_PDF = 10 * 1024 * 1024
export const MAX_CHARS = 40_000             // знаков текста, которые уходят в Live: длиннее — обрезаем (контекст разговора не резиновый)

type FileLike = { name?: string; type?: string }
export const isJsonFile = (f: FileLike) => /json/i.test(f?.type ?? '') || /\.json$/i.test(f?.name ?? '')
export const isPdfFile = (f: FileLike) => /pdf/i.test(f?.type ?? '') || /\.pdf$/i.test(f?.name ?? '')

/** Обрезать до max знаков: cut — что-то отрезали */
export function clip(text: string, max = MAX_CHARS): { text: string; cut: boolean } {
  const t = String(text ?? '')
  return t.length > max ? { text: t.slice(0, max), cut: true } : { text: t, cut: false }
}

/** JSON-файл → документ. Разобрался — отдаём одной строкой без отступов (меньше знаков), не разобрался — как есть */
export function jsonDoc(raw: string): Doc {
  const src = String(raw ?? '').replace(/^\uFEFF/, '').trim()
  let t = src
  try { t = JSON.stringify(JSON.parse(src)) } catch { /* не JSON — отдаём текст как есть */ }
  const c = clip(t)
  return { kind: 'json', text: c.text, chars: t.length, cut: c.cut }
}

/** Текст, который достал Gemini из PDF → документ */
export function pdfDoc(raw: string): Doc {
  const t = String(raw ?? '').replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim()
  const c = clip(t)
  return { kind: 'pdf', text: c.text, chars: t.length, cut: c.cut }
}

/** Что уходит в Live: файл целиком, потом — подпись ученика (или подсказка по языку, чтобы Gemini отреагировала сама) */
export function docMsg(doc: Doc, name: string, tail: string): string {
  const head = `Attached file "${name || 'file'}" (${doc.kind === 'pdf' ? 'PDF' : 'JSON'}):`
  const end = doc.cut ? `\n[file cut: first ${doc.text.length} of ${doc.chars} characters]` : ''
  return `${head}\n${doc.text}${end}\n[end of file]\n\n${tail}`.trim()
}
