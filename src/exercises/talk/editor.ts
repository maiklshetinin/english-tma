// «Как собирается» и «Запрос в API» для «Разговора с Gemini» (окно JSON в редакторе). Подхватывается сам — по имени папки (../editorTools.ts):
// ни строки в реестре, ни правок в requests.ts / assemble.ts; удалили папку talk — исчезли и эти разделы.
import { talkCfg, talkSystem, LANGS } from './defaults'
import { docMsg } from './docfile'
import { liveSetup, sttSetup, micOpts, audioMsg, imageMsg } from '../../utils/live'
import { evalBody } from '../../utils/speech'
import { reqOf } from '../../utils/overlay'
import { post, ws, AUDIO, PCM, auto, type Req } from '../_core/api'
import type { Part } from '../assemble'

/** что уйдёт в Gemini из JSON экрана — по частям; warn — чего не хватает, чтобы работало как задумано */
function assemble(raw: any): { parts: Part[]; warn: string[] } {
  const parts: Part[] = [], warn: string[] = []
    const c = talkCfg(raw)
    parts.push({ to: 'Gemini Live · роль (systemInstruction): lock + prompt', text: talkSystem(c) })
    parts.push({ to: 'Первая реплика (от ученика, чтобы Gemini начала): opener', text: c.opener || '‹нет — Gemini ждёт, пока ученик заговорит›' })
    parts.push({ to: 'Голос, модель, язык (не текст)', text: `${c.voice} · ${c.model} · ${c.lang}` })
    if (raw.ptt) parts.push({ to: 'Рация: Gemini ответила не на языке разговора — отправим guard', text: c.guard || '‹пусто — не просим›' })
    parts.push({ to: '«Оценивать речь» · роль: evalPrompt', text: c.evalPrompt.replace(/\{lang\}/g, LANGS[c.lang]?.ru ?? 'польский') })
    parts.push({ to: '«Оценивать речь» · рядом с записью: evalAsk', text: c.evalAsk.replace('{context}', '‹реплики Gemini›').replace('{transcript}', '‹что сказал ученик›') })
    if (!c.evalAsk.includes('{transcript}')) warn.push('В evalAsk нет {transcript} — оценка речи не увидит расшифровку')
    if (!talkSystem(c)) warn.push('Роль пустая (lock и prompt) — Gemini не знает, кого играть')
  return { parts, warn }
}

/** какие объекты уйдут по сети с этим экраном (собираются теми же функциями, что и при отправке) */
function requests(raw: any): Req[] {
  const out: Req[] = []
    const c: any = talkCfg(raw), ptt = raw.ptt === true
    out.push({ to: 'Разговор · Live API', via: ws, body: liveSetup({ model: auto(c.model, 'auto: модель из подвала или свежая Live-модель ключа'), system: talkSystem(c), voice: c.voice, lang: c.lang, temperature: c.temperature, silenceMs: c.silenceMs, endSens: c.endSens, manual: ptt, extra: reqOf(c, 'live') }), own: 'live',
      note: 'Модель не приняла язык и паузы — переподключаемся без них' })
    if (c.opener) out.push({ to: 'Первая реплика (чтобы Gemini начала)', via: 'WebSocket, второе сообщение', body: { realtimeInput: { text: c.opener } } })
    out.push({ to: 'Голос ученика', via: 'WebSocket, каждые 100 мс' + (ptt ? ' — пока зажата кнопка' : ''), body: ptt ? [{ realtimeInput: { activityStart: {} } }, audioMsg(PCM), { realtimeInput: { activityEnd: {} } }] : audioMsg(PCM) })
    if (!ptt) out.push({ to: 'Картинка в разговор (кнопка 🖼 в шапке)', via: 'WebSocket, при выборе файла: кадр, следом — подсказка текстом', body: [imageMsg('‹JPEG до 1024 px, base64›'), { realtimeInput: { text: LANGS[c.lang as keyof typeof LANGS].image } }] })
    if (!ptt) out.push({ to: 'JSON или PDF в разговор (кнопка + в поле ввода)', via: 'WebSocket, вместе с сообщением: текст файла (PDF сначала читает Gemini обычным запросом), следом — подпись ученика или подсказка', body: { realtimeInput: { text: docMsg({ kind: 'json', text: '‹содержимое файла›', chars: 0, cut: false }, 'file.json', LANGS[c.lang as keyof typeof LANGS].file) } } })
    out.push({ to: 'Микрофон браузера', via: 'navigator.mediaDevices.getUserMedia — не API, но решает, что услышит модель', body: micOpts(c.noiseSuppression) })
    if (ptt) {
      out.push({ to: 'Рация · расшифровка своей речи', via: ws, body: sttSetup('‹свежая …transcribe-live ключа›', c.lang, reqOf(c, 'transcribe')), own: 'transcribe' })
      if (c.guard) out.push({ to: 'Gemini ответила не на языке разговора', via: 'WebSocket, в тот же разговор', body: { realtimeInput: { text: c.guard } } })
    }
    out.push({ to: '«Оценивать речь» · Gemini API', via: post('‹модель оценки: выбор в подвале или первая у ключа›'), body: evalBody({ prompt: c.evalPrompt, ask: c.evalAsk, lang: c.lang, context: '‹реплики Gemini›', transcript: '‹что сказал ученик›', audio: AUDIO, extra: reqOf(c, 'eval') }), own: 'eval' })
  return out
}

export default { assemble, requests }
