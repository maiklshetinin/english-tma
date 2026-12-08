// «Как собирается» (21.11.2026): что именно уйдёт в чат и в модели из JSON экрана — по форме упражнения (ответ по смыслу, разговор, рация). Те же функции, что и при проверке (kpCfg, fill, talkCfg, talkSystem), — показ не расходится с отправкой.
// Вместо ответа ученика и т. п. — метки ‹…›. warn — чего не хватает, чтобы работало как задумано.
import { kpCfg, kpReady, kpShown, fill } from './kp/defaults'
import { talkCfg, talkSystem, talkRole, LANGS } from './talk/defaults'

export interface Part { to: string; text: string }
const plain = (t: unknown) => String(t ?? '').replace(/\*\*(.+?)\*\*/g, '$1').replace(/==(.+?)==/g, '$1').replace(/^• /gm, '- ')
const cut = (t: string, n = 240) => (t.length > n ? t.slice(0, n).trimEnd() + ' …' : t)
const join = (xs: string[], sep: string) => xs.map((x) => x.trim()).filter(Boolean).join(sep)

/** own — какие настройки у экрана свои (исключения); остальные — общие упражнения курса (плитка меню) или умолчания кода */
export function assemble(raw: any): { parts: Part[]; warn: string[]; own: string[] } {
  const parts: Part[] = [], warn: string[] = []
  if (!raw || typeof raw !== 'object') return { parts, warn, own: [] }
  const keys = raw.kind === 'kp' ? Object.keys(kpShown(raw)) : raw.kind === 'talk' ? Object.keys(talkCfg(raw)) : []
  const own = keys.filter((k) => raw[k] !== undefined)
  if (raw.kind === 'kp') {
    const c = kpCfg(raw)
    const v = { question: raw.text || '‹вопрос›', reference: raw.ideal ? cut(plain(raw.ideal)) : '‹эталон›' }
    if (!raw.text) warn.push('Нет вопроса (text)')
    if (!raw.ideal) warn.push('Нет эталона (ideal) — открывать нечего')
    parts.push({ to: 'Live · стенографист · роль (systemInstruction): ballPrompt', text: fill(kpReady(c).ballPrompt, v) })
    parts.push({ to: 'Live · функция heard: ballTool', text: c.ballTool })
    parts.push({ to: 'Язык и порог зачёта (не текст)', text: `${c.lang} · зачёт от ${c.pass}%` })
  } else if (raw.kind === 'talk') {
    const c = talkCfg(raw)
    parts.push({ to: 'Gemini Live · роль (systemInstruction): lock + prompt', text: talkRole(c, raw) })
    parts.push({ to: 'Первая реплика (от ученика, чтобы Gemini начала): opener', text: c.opener || '‹нет — Gemini ждёт, пока ученик заговорит›' })
    parts.push({ to: 'Голос, модель, язык (не текст)', text: `${c.voice} · ${c.model} · ${c.lang}` })
    if (raw.ptt) parts.push({ to: 'Рация: Gemini ответила не на языке разговора — отправим guard', text: c.guard || '‹пусто — не просим›' })
    parts.push({ to: '«Оценивать речь» · роль: evalPrompt', text: fill(c.evalPrompt, { lang: LANGS[c.lang]?.ru ?? 'польский' }) })
    parts.push({ to: '«Оценивать речь» · рядом с записью: evalAsk', text: c.evalAsk.replace('{context}', '‹реплики Gemini›').replace('{transcript}', '‹что сказал ученик›') })
    if (!c.evalAsk.includes('{transcript}')) warn.push('В evalAsk нет {transcript} — оценка речи не увидит расшифровку')
    if (!talkSystem(c)) warn.push('Роль пустая (lock и prompt) — Gemini не знает, кого играть')
  }
  return { parts, warn, own }
}
