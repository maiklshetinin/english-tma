// «Как собирается» и «Запрос в API» для «Ответа по смыслу» (окно JSON в редакторе). Подхватывается само — по имени папки (editorTools.ts):
// ни строки в requests.ts / assemble.ts; удалили папку kp — исчезли и эти разделы.
import { kpCfg } from './defaults'
import { sttSetup } from './live'
import { ws, type Req } from '../../_core/api'
import type { Part } from '../../assemble'

/** что уйдёт в модели из JSON экрана — по частям; warn — чего не хватает, чтобы работало как задумано. Промптов у экрана нет: Transcribe только пишет услышанное */
function assemble(raw: any): { parts: Part[]; warn: string[] } {
  const parts: Part[] = [], warn: string[] = []
  const c = kpCfg(raw)
  if (!raw.text) warn.push('Нет вопроса (text)')
  if (!raw.ideal) warn.push('Нет эталона (ideal) — открывать нечего')
  parts.push({ to: 'Моделям текст не уходит', text: `Transcribe Live пишет речь ученика ${c.lang === 'en-US' ? 'по-английски' : 'по-польски'}, слова эталона в ней ищет приложение (kp/cover.js).` })
  parts.push({ to: 'Язык и порог зачёта (не текст)', text: `${c.lang} · зачёт от ${c.pass}%` })
  return { parts, warn }
}

/** какие объекты уйдут по сети с этим экраном (собираются теми же функциями, что и при отправке) */
function requests(raw: any): Req[] {
  const c = kpCfg(raw)
  return [{ to: 'Transcribe Live · расшифровка речи', via: ws, body: sttSetup('‹свежая …transcribe-live ключа›', c.lang), note: 'Микрофон включается один раз; расшифровка идёт, пока он включён' }]
}

export default { assemble, requests }
