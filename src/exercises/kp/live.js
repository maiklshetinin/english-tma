// Расшифровка речи Gemini 3.5 Transcribe Live — для упражнения «Ответ по смыслу (exercises/kp)». Файл свой, ни с какими другими упражнениями не общий (20.12.2026).
// WebSocket прямо из браузера, ключ — из профиля (utils/gemini.js).
import { ai } from '../../utils/gemini'
import { overlay } from '../../utils/overlay'
const API = 'https://generativelanguage.googleapis.com/v1beta/models'
const WS = 'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key='
/** setup модели расшифровки (…transcribe-live): только текст сказанного */
export const sttSetup = (/** @type {string} */ model, /** @type {string} */ lang, /** @type {object | null} */ extra = null) => ({ setup: overlay({ model: 'models/' + model, generationConfig: { responseModalities: ['TEXT'] }, inputAudioTranscription: { languageCodes: lang ? [lang] : [] } }, extra) })
/** Микрофон браузера (getUserMedia) — не API, но решает, что услышит модель */
export const micOpts = (noiseSuppression = false) => ({ audio: { echoCancellation: true, noiseSuppression: !!noiseSuppression, autoGainControl: true, channelCount: 1 } })
const ver = (n) => parseFloat((n.match(/gemini-(\d+(?:\.\d+)?)/) ?? [])[1] ?? '0')
export const liveName = (m) => String(m).replace(/^gemini-/, 'Gemini ').replace(/-/g, ' ').replace(/\b(flash|live|native|audio|preview|dialog|lite)\b/g, (x) => x[0].toUpperCase() + x.slice(1))
const b64 = (bytes) => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(s) }
// обработчик микрофона: копит 100 мс и отдаёт в основной поток (AudioWorklet из строки — без отдельного файла); экспорт — и для записи целым аудио
export const WORKLET = `class Mic extends AudioWorkletProcessor { constructor() { super(); this.b = new Float32Array(1600); this.n = 0 }
  process(i) { const c = i[0] && i[0][0]; if (c) for (let k = 0; k < c.length; k++) { this.b[this.n++] = c[k]; if (this.n === 1600) { this.port.postMessage(this.b.slice()); this.n = 0 } } return true } }
registerProcessor('tma-mic', Mic)`
/** Расшифровка речи (20.11.2026, эксперимент): Gemini 3.5 Transcribe Live — только распознавание, без собеседника.
 *  Звук — как в разговоре (PCM 16 кГц кусками по 100 мс). Сервер шлёт interimInputTranscription — черновик, пока говорят
 *  (заменяется), и inputTranscription — готовый кусок после паузы (дописывается). Сессия — до 10 минут.
 *  on: { state(s, info), interim(text), final(text), level(0..1) } → { stop() } */
export const STT_MODEL = 'gemini-3.5-transcribe-live'
export function startTranscribe({ key, model = STT_MODEL, lang = 'pl-PL', rec = null, extra = null, ownMic = true, on = {} }) {          // ownMic: false (02.12.2026) — своего микрофона нет, звук присылают в push(pcm) (тот же, что идёт в Live-сессию шара)          // rec — массив: сюда же копятся куски звука (Int16Array) — для «Теста речи»
  let held = false
  let ws = null, mic = null, ctx = null, node = null, src = null, done = false, ready = false
  const pre = []          // звук, пришедший до готовности связи (ownMic: false) — не больше 3 с
  const sendPcm = (pcm) => ws.send(JSON.stringify({ realtimeInput: { audio: { data: b64(new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength)), mimeType: 'audio/pcm;rate=16000' } } }))
  // отпустить микрофон, не закрывая связь: хвост расшифровки ещё дойдёт
  const release = () => { mic?.getTracks().forEach((t) => t.stop()); node?.disconnect(); src?.disconnect(); ctx?.close().catch(() => {}); mic = node = src = ctx = null }
  function stop(reason = '') {
    if (done) return; done = true
    try { if (ws?.readyState === 1) ws.send(JSON.stringify({ realtimeInput: { audioStreamEnd: true } })) } catch { /* */ }
    setTimeout(() => { try { ws?.close() } catch { /* */ } }, 600)          // последние слова успевают прийти
    release()
    on.state?.(reason ? 'error' : 'ended', reason)
  }
  async function startMic() {
    const stream = await navigator.mediaDevices.getUserMedia(micOpts(false))
    if (done) { stream.getTracks().forEach((t) => t.stop()); return }          // выключили, пока браузер открывал микрофон
    mic = stream
    ctx = new AudioContext({ sampleRate: 16000 })
    await ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([WORKLET], { type: 'text/javascript' })))
    if (done) return
    src = ctx.createMediaStreamSource(mic); node = new AudioWorkletNode(ctx, 'tma-mic'); src.connect(node)
    node.port.onmessage = (e) => {
      if (done || ws?.readyState !== 1 || held) return          // «Пауза» в «Live (голос)» — не шлём
      const f = e.data; let sum = 0; const pcm = new Int16Array(f.length)
      for (let i = 0; i < f.length; i++) { const v = Math.max(-1, Math.min(1, f[i])); sum += v * v; pcm[i] = v * 32767 }
      on.level?.(Math.min(1, Math.sqrt(sum / f.length) * 4))
      rec?.push(pcm)
      ws.send(JSON.stringify({ realtimeInput: { audio: { data: b64(new Uint8Array(pcm.buffer)), mimeType: 'audio/pcm;rate=16000' } } }))
    }
  }
  on.state?.('connecting')
  ws = new WebSocket(WS + encodeURIComponent(key))
  ws.onopen = () => ws.send(JSON.stringify(sttSetup(model, lang, extra)))
  ws.onmessage = async (e) => {
    let m; try { m = JSON.parse(typeof e.data === 'string' ? e.data : await e.data.text()) } catch { return }
    if (m.setupComplete) {
      ready = true
      if (ownMic) { try { await startMic() } catch (err) { return stop(err?.name === 'NotAllowedError' ? 'Нет доступа к микрофону — разрешите его в браузере' : 'Микрофон не запустился: ' + (err?.message || err)) } }
      else while (pre.length) sendPcm(pre.shift())
      if (!done) on.state?.('live')
      return
    }
    const sc = m.serverContent
    if (sc?.interimInputTranscription?.text != null) on.interim?.(sc.interimInputTranscription.text)
    if (sc?.inputTranscription?.text) on.final?.(sc.inputTranscription.text)
    if (m.goAway) on.state?.('live', 'Google скоро закроет сессию — до 10 минут подряд')
  }
  ws.onerror = () => {}
  ws.onclose = (e) => {
    if (done) return
    const r = e.reason || ''
    stop(e.code === 1000 ? '' : /API key|key not valid/i.test(r) ? 'Ключ не принят Google' : /quota|exhaust|limit/i.test(r) ? 'Лимит модели расшифровки исчерпан' : !ready && /model|not found|not supported/i.test(r) ? `Модель «${model}» недоступна этому ключу: ${r}` : `Соединение закрылось (${e.code})${r ? ': ' + r : ''}`)
  }
  return { stop: () => stop(''), release, hold: (v) => { held = !!v },
    /** ownMic: false — кусок звука (Int16Array, 16 кГц) от хозяина микрофона */
    push: (pcm) => { if (done || held) return; if (ready && ws?.readyState === 1) sendPcm(pcm); else if (pre.length < 30) pre.push(pcm) },
    /** Звук кончился (рация: нажали «отправить») — распознать хвост сразу, не дожидаясь паузы; потом можно слать снова */
    flush: () => { if (ws?.readyState === 1) ws.send(JSON.stringify({ realtimeInput: { audioStreamEnd: true } })) } }
}
/** Модель расшифровки из списка ключа (если Google назвал её иначе — например, с -preview) */
export async function sttModel(key, fetcher = fetch) {
  try {
    const r = await fetcher(API + '?pageSize=1000', { headers: { 'x-goog-api-key': key } })
    const list = (JSON.parse(await r.text()).models ?? []).map((m) => String(m.name).replace(/^models\//, '')).filter((n) => /transcribe/i.test(n) && /live/i.test(n))
    return list.sort((a, b) => ver(b) - ver(a))[0] || STT_MODEL
  } catch { return STT_MODEL }
}
export const firstKey = () => ai.keys.find((x) => !(x.until > Date.now()))?.key ?? ai.keys[0]?.key ?? ''
