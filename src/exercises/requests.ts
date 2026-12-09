// «Запрос в API» (24.11.2026): какие объекты уходят по сети из JSON экрана или курса — как их увидит программист.
// Собираются теми же функциями, что и при отправке (liveSetup, sttSetup, evalBody…),
// с подставленными промптами и своими полями из request — показ не расходится с отправкой.
// Вместо ответа ученика, звука и т. п. — метки ‹…›; ключ API не показываем.
import { kpCfg, kpReady, fill } from './kp/defaults'
import { heardTool } from './kp/session'
import { editorOf } from './editorTools'
import { ws, PCM, type Req } from './_core/api'
import { liveSetup, sttSetup, audioMsg } from '../utils/live'
import { kpPlain } from '../utils/ai'
import { reqOf } from '../utils/overlay'

export type { Req }

export function requests(raw: any): Req[] {
  const out: Req[] = []
  if (!raw || typeof raw !== 'object') return out
  if (raw.kind === 'kp') {
    const c: any = kpReady(kpCfg(raw))
    const q = { question: raw.text || '‹вопрос›', reference: raw.ideal || '‹эталон›' }
    // Live-стенографист: одна сессия на всё упражнение; модель присылает польскую запись услышанного (heard), слова эталона в ней ищет приложение
    out.push({ to: 'Live · стенографист · Live API (на всё упражнение)', via: ws, body: liveSetup({ model: '‹auto: свежая Live-модель ключа›', system: fill(c.ballPrompt, { question: q.question, reference: kpPlain(q.reference) }), lang: c.lang, temperature: 0.2, tools: heardTool(c.ballTool), extra: reqOf(c, 'ballLive') }), own: 'ballLive',
      note: 'Микрофон включается один раз; после каждой паузы модель вызывает heard' })
    out.push({ to: 'Live · дальше — голос кусками, пока микрофон включён', via: 'WebSocket, каждые 100 мс', body: audioMsg(PCM) })
    out.push({ to: 'Transcribe Live · вторая расшифровка того же звука', via: ws, body: sttSetup('‹свежая …transcribe-live ключа›', c.lang), note: 'Работает рядом с Live; выключается переключателем на экране' })
  } else out.push(...(editorOf(raw.kind)?.requests?.(raw) ?? []))
  return out
}
