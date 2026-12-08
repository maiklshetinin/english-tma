// «Запрос в API» (24.11.2026): какие объекты уходят по сети из JSON экрана или курса — как их увидит программист.
// Собираются теми же функциями, что и при отправке (liveSetup, sttSetup, evalBody…),
// с подставленными промптами и своими полями из request — показ не расходится с отправкой.
// Вместо ответа ученика, звука и т. п. — метки ‹…›; ключ API не показываем.
import { kpCfg, kpReady, fill } from './kp/defaults'
import { heardTool } from './kp/session'
import { talkCfg, talkRole, LANGS } from './talk/defaults'
import { liveSetup, sttSetup, micOpts, audioMsg, imageMsg, LIVE_URL } from '../utils/live'
import { kpPlain } from '../utils/ai'
import { evalBody } from '../utils/speech'
import { reqOf } from '../utils/overlay'

export interface Req { to: string; via: string; body: unknown; note?: string; own?: string }
const GEN = 'https://generativelanguage.googleapis.com/v1beta/models/'
const post = (m: string) => `POST ${GEN}${m}:generateContent  ·  x-goog-api-key: ‹ключ›`
const ws = `WebSocket ${LIVE_URL}?key=‹ключ› — первое сообщение`
const AUDIO = '‹звук WAV, base64›', PCM = '‹PCM 16 кГц, 100 мс, base64›'
const auto = (m: string, what: string) => (!m || m === 'auto' ? `‹${what}›` : m)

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
  } else if (raw.kind === 'talk') {
    const c: any = talkCfg(raw), ptt = raw.ptt === true
    out.push({ to: 'Разговор · Live API', via: ws, body: liveSetup({ model: auto(c.model, 'auto: модель из подвала или свежая Live-модель ключа'), system: talkRole(c, raw), voice: c.voice, lang: c.lang, temperature: c.temperature, silenceMs: c.silenceMs, endSens: c.endSens, manual: ptt, extra: reqOf(c, 'live') }), own: 'live',
      note: 'Модель не приняла язык и паузы — переподключаемся без них' })
    if (c.opener) out.push({ to: 'Первая реплика (чтобы Gemini начала)', via: 'WebSocket, второе сообщение', body: { realtimeInput: { text: c.opener } } })
    out.push({ to: 'Голос ученика', via: 'WebSocket, каждые 100 мс' + (ptt ? ' — пока зажата кнопка' : ''), body: ptt ? [{ realtimeInput: { activityStart: {} } }, audioMsg(PCM), { realtimeInput: { activityEnd: {} } }] : audioMsg(PCM) })
    if (!ptt) out.push({ to: 'Картинка в разговор (кнопка 🖼 в шапке)', via: 'WebSocket, при выборе файла: кадр, следом — подсказка текстом', body: [imageMsg('‹JPEG до 1024 px, base64›'), { realtimeInput: { text: LANGS[c.lang as keyof typeof LANGS].image } }] })
    out.push({ to: 'Микрофон браузера', via: 'navigator.mediaDevices.getUserMedia — не API, но решает, что услышит модель', body: micOpts(c.noiseSuppression) })
    if (ptt) {
      out.push({ to: 'Рация · расшифровка своей речи', via: ws, body: sttSetup('‹свежая …transcribe-live ключа›', c.lang, reqOf(c, 'transcribe')), own: 'transcribe' })
      if (c.guard) out.push({ to: 'Gemini ответила не на языке разговора', via: 'WebSocket, в тот же разговор', body: { realtimeInput: { text: c.guard } } })
    }
    out.push({ to: '«Оценивать речь» · Gemini API', via: post('‹модель оценки: выбор в подвале или первая у ключа›'), body: evalBody({ prompt: c.evalPrompt, ask: c.evalAsk, lang: c.lang, context: '‹реплики Gemini›', transcript: '‹что сказал ученик›', audio: AUDIO, extra: reqOf(c, 'eval') }), own: 'eval' })
  }
  return out
}
