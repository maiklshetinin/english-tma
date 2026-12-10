// «Как собирается» и «Запрос в API» для «Ответа по смыслу» (окно JSON в редакторе). Подхватывается само — по имени папки (editorTools.ts):
// ни строки в requests.ts / assemble.ts; удалили папку kp — исчезли и эти разделы.
import { kpCfg, kpReady, fill } from './defaults'
import { heardTool } from './session'
import { liveSetup, sttSetup, audioMsg } from '../../utils/live'
import { kpPlain } from '../../utils/ai'
import { reqOf } from '../../utils/overlay'
import { ws, PCM, type Req } from '../_core/api'
import type { Part } from '../assemble'

const plain = (t: unknown) => String(t ?? '').replace(/\*\*(.+?)\*\*/g, '$1').replace(/==(.+?)==/g, '$1').replace(/^• /gm, '- ')
const cut = (t: string, n = 240) => (t.length > n ? t.slice(0, n).trimEnd() + ' …' : t)

/** что уйдёт в модели из JSON экрана — по частям; warn — чего не хватает, чтобы работало как задумано */
function assemble(raw: any): { parts: Part[]; warn: string[] } {
  const parts: Part[] = [], warn: string[] = []
  const c = kpCfg(raw)
  const v = { question: raw.text || '‹вопрос›', reference: raw.ideal ? cut(plain(raw.ideal)) : '‹эталон›' }
  if (!raw.text) warn.push('Нет вопроса (text)')
  if (!raw.ideal) warn.push('Нет эталона (ideal) — открывать нечего')
  parts.push({ to: 'Live · стенографист · роль (systemInstruction): ballPrompt', text: fill(kpReady(c).ballPrompt, v) })
  parts.push({ to: 'Live · функция heard: ballTool', text: c.ballTool })
  parts.push({ to: 'Язык и порог зачёта (не текст)', text: `${c.lang} · зачёт от ${c.pass}%` })
  return { parts, warn }
}

/** какие объекты уйдут по сети с этим экраном (собираются теми же функциями, что и при отправке) */
function requests(raw: any): Req[] {
  const out: Req[] = []
  const c: any = kpReady(kpCfg(raw))
  const q = { question: raw.text || '‹вопрос›', reference: raw.ideal || '‹эталон›' }
  // Live-стенографист: одна сессия на всё упражнение; модель присылает польскую запись услышанного (heard), слова эталона в ней ищет приложение
  out.push({ to: 'Live · стенографист · Live API (на всё упражнение)', via: ws, body: liveSetup({ model: '‹auto: свежая Live-модель ключа›', system: fill(c.ballPrompt, { question: q.question, reference: kpPlain(q.reference) }), lang: c.lang, temperature: 0.2, tools: heardTool(c.ballTool), extra: reqOf(c, 'ballLive') }), own: 'ballLive',
    note: 'Микрофон включается один раз; после каждой паузы модель вызывает heard' })
  out.push({ to: 'Live · дальше — голос кусками, пока микрофон включён', via: 'WebSocket, каждые 100 мс', body: audioMsg(PCM) })
  out.push({ to: 'Transcribe Live · вторая расшифровка того же звука', via: ws, body: sttSetup('‹свежая …transcribe-live ключа›', c.lang), note: 'Работает рядом с Live; выключается переключателем на экране' })
  return out
}

export default { assemble, requests }
