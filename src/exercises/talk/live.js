// Живой разговор с Gemini (Live API, 20.11.2026) — для упражнения «Разговор с Gemini» (exercises/talk). Файл свой, ни с какими другими упражнениями не общий (20.12.2026).
// WebSocket прямо из браузера, ключ — из профиля (utils/gemini.js), как у озвучки; у Live-моделей на бесплатном уровне
// запросы в минуту и в сутки не ограничены (AI Studio → Rate limit), ограничены токены в минуту.
// Микрофон → PCM 16 бит 16 кГц кусками по 100 мс (realtimeInput.audio); ответ — PCM 24 кГц кусками (serverContent.modelTurn),
// играет очередью; перебили (serverContent.interrupted) — очередь глушится. Расшифровка обеих сторон — inputTranscription / outputTranscription.
import { ai } from '../../utils/gemini'
import { overlay } from '../../utils/overlay'
import { DUPLEX, startDuplex } from './duplex'
const API = 'https://generativelanguage.googleapis.com/v1beta/models'
const WS = 'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key='
// 24.11.2026: тела запросов — общими функциями: ими же собирается вкладка «Запрос в API» окна JSON (exercises/requests.ts), показ = отправка
/** Первое сообщение Live-сессии (setup). plain — без настроек языка и пауз (старая модель их не приняла)
 *  @param {{ model: string, system: string, voice?: string, lang?: string, temperature?: number | null, silenceMs?: number, endSens?: string, manual?: boolean, tools?: any[] | null, plain?: boolean, extra?: object | null }} o */
export function liveSetup({ model, system, voice, lang, temperature = null, silenceMs = 1200, endSens = 'low', manual = false, tools = null, plain = false, noInterrupt = false, extra = null }) {          // extra — свои поля из JSON (request.…), поверх
  return { setup: overlay({
    model: 'models/' + model,
    generationConfig: { responseModalities: ['AUDIO'], ...(typeof temperature === 'number' ? { temperature } : {}), speechConfig: { ...(voice ? { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } } : {}), ...(lang && !plain ? { languageCode: lang } : {}) } },
    systemInstruction: { parts: [{ text: system }] },
    inputAudioTranscription: lang && !plain ? { languageCodes: [lang] } : {}, outputAudioTranscription: {},
    // рация (manual): «договорил» решает не модель по паузе, а кнопка — шлём activityStart / activityEnd сами
    // noInterrupt (шар Live, 25.11.2026): новая речь не обрывает ответ модели — оценка по прошлой паузе доходит, пока ученик говорит дальше
    ...(manual ? { realtimeInputConfig: { automaticActivityDetection: { disabled: true }, ...(noInterrupt ? { activityHandling: 'NO_INTERRUPTION' } : {}) } } : plain ? {} : { realtimeInputConfig: { automaticActivityDetection: { endOfSpeechSensitivity: endSens === 'high' ? 'END_SENSITIVITY_HIGH' : 'END_SENSITIVITY_LOW', silenceDurationMs: silenceMs }, ...(noInterrupt ? { activityHandling: 'NO_INTERRUPTION' } : {}) } }),
    ...(tools ? { tools: [{ functionDeclarations: tools }] } : {}),
  }, extra) }
}
/** setup модели расшифровки (…transcribe-live): только текст сказанного */
export const sttSetup = (/** @type {string} */ model, /** @type {string} */ lang, /** @type {object | null} */ extra = null) => ({ setup: overlay({ model: 'models/' + model, generationConfig: { responseModalities: ['TEXT'] }, inputAudioTranscription: { languageCodes: lang ? [lang] : [] } }, extra) })
/** Микрофон браузера (getUserMedia) — не API, но решает, что услышит модель */
export const micOpts = (noiseSuppression = false) => ({ audio: { echoCancellation: true, noiseSuppression: !!noiseSuppression, autoGainControl: true, channelCount: 1 } })
/** Картинка в Live (5.12.2026) — кадром: realtimeInput.video; модель видит её и может отвечать на неё голосом */
export const imageMsg = (data, mimeType = 'image/jpeg') => ({ realtimeInput: { video: { data, mimeType } } })
/** Кусок звука в Live — так идёт речь ученика, по 100 мс */
export const audioMsg = (data) => ({ realtimeInput: { audio: { data, mimeType: 'audio/pcm;rate=16000' } } })
const DEFAULT_LIVE = 'gemini-4-live'          // «авто»: всегда она, пока есть у ключа; новые модели сами её не сменят
const LK = 'tma.live.models'
const rd = (k, d) => { try { return JSON.parse(localStorage.getItem(k) ?? 'null') ?? d } catch { return d } }
const wr = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch { /* приватный режим */ } }
const ver = (n) => parseFloat((n.match(/gemini-(\d+(?:\.\d+)?)/) ?? [])[1] ?? '0')

/** Live-модели ключа (умеют bidiGenerateContent): новее — выше, «думающие» — ниже. Кэш на сутки */
export async function liveModels(key, fetcher = fetch) {
  const c = rd(LK, { at: 0, list: [] })
  if (c.list.length && Date.now() - c.at < 864e5) return c.list
  try {
    const r = await fetcher(API + '?pageSize=1000', { headers: { 'x-goog-api-key': key } })
    if (!r.ok) return c.list
    const list = (JSON.parse(await r.text()).models ?? []).filter((m) => (m.supportedGenerationMethods ?? []).includes('bidiGenerateContent'))
      .map((m) => String(m.name).replace(/^models\//, '')).filter((n) => !/translate|transcribe/i.test(n))
      .sort((a, b) => (b === DEFAULT_LIVE) - (a === DEFAULT_LIVE) || (/think/i.test(a) ? 1 : 0) - (/think/i.test(b) ? 1 : 0) || ver(b) - ver(a) || a.length - b.length)
    if (list.length) wr(LK, { at: Date.now(), list })
    return list.length ? list : c.list
  } catch { return c.list }
}
export const liveName = (m) => String(m).replace(/^gemini-/, 'Gemini ').replace(/-/g, ' ').replace(/\b(flash|live|native|audio|preview|dialog|lite)\b/g, (x) => x[0].toUpperCase() + x.slice(1))

const b64 = (bytes) => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(s) }
const unb64 = (s) => { const t = atob(s), u = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) u[i] = t.charCodeAt(i); return u }
// обработчик микрофона: копит 100 мс и отдаёт в основной поток (AudioWorklet из строки — без отдельного файла); экспорт — и для записи целым аудио
export const WORKLET = `class Mic extends AudioWorkletProcessor { constructor() { super(); this.b = new Float32Array(1600); this.n = 0 }
  process(i) { const c = i[0] && i[0][0]; if (c) for (let k = 0; k < c.length; k++) { this.b[this.n++] = c[k]; if (this.n === 1600) { this.port.postMessage(this.b.slice()); this.n = 0 } } return true } }
registerProcessor('tma-mic', Mic)`

/** Начать разговор. on: { state(s, info), text(role: 'me'|'ai', chunk), turn(), level(0..1) }.
 *  state: connecting → live → ended | error. → { stop(), mute(bool) } */
/** tools — объявления функций (Live вызывает их молча, ответ — on.tool(name, args) → объект); micLater — микрофон не сразу (listen());
 *  quiet — не проигрывать голос (расшифровка всё равно идёт). Возврат: { stop, mute, quiet(v), send(text), listen() } */
/** silenceMs — пауза до «договорил», endSens — 'low' | 'high' (чувствительность конца речи), temperature — null: как у модели,
 *  noiseSuppression — шумодав браузера (по умолчанию выкл.: режет sz, cz, ś, ć). Умолчания — как было до 20.11.2026 (kp, kplive) */
export function startTalk({ key, model, system, voice, opener, lang = 'pl-PL', tools = null, micLater = false, quiet = false, rec = null, silenceMs = 1200, endSens = 'low', temperature = null, noiseSuppression = false, manual = false, gated = false, noInterrupt = false, echoGuard = false, extra = null, tap = null, on = {} }) {          // tap(pcm) — копия каждого куска звука, ушедшего в модель (02.12.2026: им же кормим вторую расшифровку, Transcribe); gated — звук уходит только пока открыт gate(true) (рация-переключатель шара Live); rec(pcm, rms) — свой голос для «Теста речи»: только пока Gemini молчит
  if (model === DUPLEX) return startDuplex(arguments[0])          // другой API и транспорт — duplex.js
  let gateOn = false          // gated: микрофон включён кнопкой
  let talking = false          // manual (рация, 21.11.2026): голос уходит в модель только между talkStart() и talkEnd()
  let ws = null, ready = false, plain = false, hushed = !!quiet, mic = null, ctxIn = null, ctxOut = null, outAn = null, outBuf = null, node = null, src = null, nextAt = 0, done = false, muted = false
  const playing = new Set()
  // holdAudio (19.12.2026): пока фото уходит в Live (кадры + подсказка), речь ученика копится и уходит ПОСЛЕ — иначе голос между кадром и подсказкой
  // становится отдельным ходом, и на подсказку модель отвечала «нового фото не вижу». Не в рации (manual) — там границы реплик задаёт кнопка.
  let holdUntil = 0, holdTimer = null; const heldMsgs = []
  function flushHeld() { clearTimeout(holdTimer); holdTimer = null; while (heldMsgs.length) { const m = heldMsgs.shift(); if (ws?.readyState === 1) ws.send(m) } }
  function sendAudio(m) { if (!manual && Date.now() < holdUntil) { if (heldMsgs.length < 100) heldMsgs.push(m); return } flushHeld(); ws.send(m) }
  function holdAudio(ms) { if (manual || done) return; holdUntil = Date.now() + ms; clearTimeout(holdTimer); holdTimer = setTimeout(() => { holdUntil = 0; flushHeld() }, ms) }
  const say = (s, info) => { if (!done || s === 'ended' || s === 'error') on.state?.(s, info) }
  function stop(reason = '') {
    if (done) return; done = true
    clearTimeout(holdTimer); heldMsgs.length = 0
    try { ws?.close() } catch { /* уже закрыт */ }
    mic?.getTracks().forEach((t) => t.stop()); node?.disconnect(); src?.disconnect()
    playing.forEach((s) => { try { s.stop() } catch { /* */ } }); playing.clear()
    ctxIn?.close().catch(() => {}); ctxOut?.close().catch(() => {})
    on.state?.(reason ? 'error' : 'ended', reason)
  }
  // 20.12.2026: пока рация нажата (talking) звук Gemini не играем — иначе он попадает в открытый микрофон (эхо): Live
  // «слышала» голос Gemini как речь ученика. Выброшенные куски считаем и пишем в журнал одной строкой (flushDropped)
  let dropped = 0, droppedSec = 0, guardMs = 0
  const log = (k, x) => { try { on.log?.(k, x) } catch { /* журнал не должен ломать звук */ } }
  function flushDropped(why) { if (!dropped) return; log('aud', `не играл голос Gemini при нажатой рации: ${dropped} кусков, ${droppedSec.toFixed(1).replace('.', ',')} с звука (${why})`); dropped = 0; droppedSec = 0 }
  /** Сколько секунд голоса Gemini ещё стоит в очереди на воспроизведение (0 — тишина) */
  const backlog = () => (ctxOut && !done ? Math.max(0, nextAt - ctxOut.currentTime) : 0)
  function play(bytes, rate) {
    if (!ctxOut || hushed) return
    if (talking) { dropped++; droppedSec += (bytes.length >> 1) / rate; return }
    if (ctxOut.state === 'suspended') ctxOut.resume().catch(() => {})
    const pcm = new Int16Array(bytes.buffer, bytes.byteOffset, bytes.length >> 1), f = new Float32Array(pcm.length)
    for (let i = 0; i < pcm.length; i++) f[i] = pcm[i] / 32768
    const buf = ctxOut.createBuffer(1, f.length, rate); buf.copyToChannel(f, 0)
    const s = ctxOut.createBufferSource(); s.buffer = buf; s.connect(outAn || ctxOut.destination)
    const at = Math.max(ctxOut.currentTime + 0.03, nextAt); s.start(at); nextAt = at + buf.duration
    playing.add(s); s.onended = () => playing.delete(s)
  }
  function hush() { playing.forEach((s) => { try { s.stop() } catch { /* */ } }); playing.clear(); nextAt = 0 }
  async function startMic() {
    mic = await navigator.mediaDevices.getUserMedia(micOpts(noiseSuppression))          // шумодав браузера режет sz, cz, ś, ć — польскому вредит
    ctxIn = new AudioContext({ sampleRate: 16000 })
    await ctxIn.audioWorklet.addModule(URL.createObjectURL(new Blob([WORKLET], { type: 'text/javascript' })))
    src = ctxIn.createMediaStreamSource(mic); node = new AudioWorkletNode(ctxIn, 'tma-mic'); src.connect(node)
    node.port.onmessage = (e) => {
      if (done || ws?.readyState !== 1) return
      if (manual && !talking) return          // рация: кнопку не нажали — не шлём
      if (gated && !gateOn) return          // микрофон выключен кнопкой — не шлём
      const f = e.data; let sum = 0; const pcm = new Int16Array(f.length)
      for (let i = 0; i < f.length; i++) { const v = Math.max(-1, Math.min(1, f[i])); sum += v * v; pcm[i] = muted ? 0 : v * 32767 }
      on.level?.(muted ? 0 : Math.min(1, Math.sqrt(sum / f.length) * 4))
      if (rec && !muted && !(ctxOut && ctxOut.currentTime < nextAt + 0.2)) rec(pcm, Math.sqrt(sum / f.length))          // пока звучит Gemini (и 0,2 с после) — не пишем
      try { tap?.(pcm) } catch { /* чужой хук не должен ломать звук */ }
      // echoGuard (20.12.2026): пока звучит Gemini (и 0,4 с после) микрофон в модель не шлём — иначе динамик попадает в микрофон, и Live «слышит» собственный голос
      // как речь ученика (расшифровка ученика = слова Gemini, она отвечает сама себе). Цена: голосом перебить Gemini нельзя — ждать, пока договорит
      if (echoGuard && !manual && ctxOut && ctxOut.currentTime < nextAt + 0.4) { guardMs += 100; return }
      if (guardMs) { log('aud', `микрофон был закрыт, пока говорила Gemini: ${(guardMs / 1000).toFixed(1).replace('.', ',')} с звука не отправлено (защита от эха)`); guardMs = 0 }
      sendAudio(JSON.stringify({ realtimeInput: { audio: { data: b64(new Uint8Array(pcm.buffer)), mimeType: 'audio/pcm;rate=16000' } } }))
    }
  }
  say('connecting')
  ctxOut = new AudioContext({ sampleRate: 24000 })
  // громкость голоса Gemini — для персонажа (рот по голосу, 20.11.2026): звук идёт через анализатор в динамик, как раньше
  try { outAn = ctxOut.createAnalyser(); outAn.fftSize = 512; outAn.connect(ctxOut.destination); outBuf = new Float32Array(outAn.fftSize) } catch { outAn = null }
  // язык закреплён (20.11.2026: польский слышала плохо — модель сама угадывала язык и с акцентом «слышала» русский):
  // язык расшифровки и голоса — lang; пауза до «договорил» — silenceMs, по умолчанию 1,2 с (на собеседовании думают посреди фразы).
  // Не приняла настройку (старая модель) — переподключаемся без неё (plain)
  const setup = () => liveSetup({ model, system, voice, lang, temperature, silenceMs, endSens, manual, tools, plain, noInterrupt, extra })
  function connect() {
    ws = new WebSocket(WS + encodeURIComponent(key))
    ws.onopen = () => ws.send(JSON.stringify(setup()))
    ws.onmessage = onMsg
    ws.onerror = () => {}
    ws.onclose = onClose
  }
  async function onMsg(e) {
    let m; try { m = JSON.parse(typeof e.data === 'string' ? e.data : await e.data.text()) } catch { return }
    if (m.setupComplete) {
      ready = true
      if (!micLater) try { await startMic() } catch (err) { return stop(err?.name === 'NotAllowedError' ? 'Нет доступа к микрофону — разрешите его в браузере' : 'Микрофон не запустился: ' + (err?.message || err)) }
      say('live')
      if (opener) ws.send(JSON.stringify({ realtimeInput: { text: opener } }))
      on.ready?.()
      return
    }
    if (m.toolCall) {          // функция (оценка и т.п.) — молча: ответ в приложение, модели — «принято»
      // $silent (25.11.2026, шар Live · текст): ответ функции — с scheduling SILENT: модель только принимает его к сведению и не начинает
      // новый ход (иначе она снова вызывает функцию — и так по кругу, каждые полсекунды)
      const res = (m.toolCall.functionCalls ?? []).map((fc) => { const r = on.tool?.(fc.name, fc.args ?? {}) ?? { ok: true }, { $silent, ...result } = r
        return { id: fc.id, name: fc.name, response: $silent ? { result, scheduling: 'SILENT' } : { result } } })
      if (res.length && ws?.readyState === 1) ws.send(JSON.stringify({ toolResponse: { functionResponses: res } }))
    }
    const sc = m.serverContent
    if (sc) {
      if (sc.interrupted) { hush(); log('aud', 'сервер: interrupted — очередь голоса очищена') }
      for (const p of sc.modelTurn?.parts ?? []) if (p.inlineData?.data) play(unb64(p.inlineData.data), +((p.inlineData.mimeType || '').match(/rate=(\d+)/)?.[1] || 24000))
      if (sc.inputTranscription?.text) on.text?.('me', sc.inputTranscription.text)
      if (sc.outputTranscription?.text) on.text?.('ai', sc.outputTranscription.text)
      if (sc.turnComplete) on.turn?.()
    }
    if (m.goAway) on.state?.('live', 'Google скоро закроет разговор (лимит длины сессии)')
  }
  function onClose(e) {
    if (done) return
    const r = e.reason || ''
    if (!ready && !plain && e.code !== 1000 && !/API key|key not valid|quota|exhaust/i.test(r)) { plain = true; on.state?.('live', 'модель не приняла настройку языка — без неё'); return connect() }          // старая модель не знает languageCode и т.п.
    stop(e.code === 1000 ? '' : /API key|key not valid/i.test(r) ? 'Ключ не принят Google' : /quota|exhaust|limit/i.test(r) ? 'Лимит Live-модели исчерпан — попробуйте другую модель или ключ' : /model|not found|not supported/i.test(r) ? `Модель «${model}» недоступна для разговора: ${r}` : `Соединение закрылось (${e.code})${r ? ': ' + r : ''}`)
  }
  connect()
  /** Громкость голоса Gemini сейчас, 0..1 (нет звука или анализатора — 0) */
  function outLevel() { if (!outAn || done) return 0; outAn.getFloatTimeDomainData(outBuf); let sum = 0; for (let i = 0; i < outBuf.length; i++) sum += outBuf[i] * outBuf[i]; return Math.min(1, Math.sqrt(sum / outBuf.length) * 5) }
  /** Рация (manual): начало реплики — Gemini замолкает (звук обрывается сразу), голос идёт в модель; конец — модель отвечает */
  function talkStart() { if (!manual || talking || done || ws?.readyState !== 1) return; const left = backlog(); hush(); talking = true; dropped = 0; droppedSec = 0
    log('aud', left > 0.05 ? `рацию нажали, пока Gemini ещё говорила: в очереди было ${left.toFixed(1).replace('.', ',')} с голоса — оборвал` : 'рацию нажали, Gemini молчала — эхо исключено')
    ws.send(JSON.stringify({ realtimeInput: { activityStart: {} } })) }
  function talkEnd() { if (!manual || !talking) return; talking = false; flushDropped('до отправки реплики'); if (ws?.readyState === 1) ws.send(JSON.stringify({ realtimeInput: { activityEnd: {} } })) }
  /** Рация (manual): «срез» посреди речи — конец реплики и сразу начало новой, микрофон не прерывается: модель отвечает на сказанное, пока говорят дальше (шар Live, 25.11.2026; с noInterrupt ответ не обрывается) */
  function talkCut() { if (!manual || !talking || ws?.readyState !== 1) return; ws.send(JSON.stringify({ realtimeInput: { activityEnd: {} } })); ws.send(JSON.stringify({ realtimeInput: { activityStart: {} } })) }
  /** gated: включить / выключить микрофон; выключили — audioStreamEnd: модель доделывает последнюю фразу сразу, без ожидания паузы */
  function gate(v) { v = !!v; if (!gated || v === gateOn) return; gateOn = v; if (!v && ws?.readyState === 1) ws.send(JSON.stringify({ realtimeInput: { audioStreamEnd: true } })) }
  return { stop: () => stop(''), holdAudio, backlog, mute: (v) => { muted = !!v }, quiet: (v) => { hushed = !!v; if (hushed) hush() }, outLevel, talkStart, talkEnd, talkCut, gate,
    send: (text) => { if (ws?.readyState === 1) ws.send(JSON.stringify({ realtimeInput: { text } })) },
    /** картинка в разговор (5.12.2026): Live принимает её кадром — realtimeInput.video (JPEG / PNG, base64); true — ушла */
    sendImage: (data, mimeType = 'image/jpeg') => { if (ws?.readyState !== 1) return false; ws.send(JSON.stringify(imageMsg(data, mimeType))); return true },
    listen: async () => { if (mic || done) return; try { await startMic() } catch (err) { stop(err?.name === 'NotAllowedError' ? 'Нет доступа к микрофону — разрешите его в браузере' : 'Микрофон не запустился: ' + (err?.message || err)) } } }
}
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
  function stop(reason = '') {
    if (done) return; done = true
    try { if (ws?.readyState === 1) ws.send(JSON.stringify({ realtimeInput: { audioStreamEnd: true } })) } catch { /* */ }
    setTimeout(() => { try { ws?.close() } catch { /* */ } }, 600)          // последние слова успевают прийти
    mic?.getTracks().forEach((t) => t.stop()); node?.disconnect(); src?.disconnect(); ctx?.close().catch(() => {})
    on.state?.(reason ? 'error' : 'ended', reason)
  }
  async function startMic() {
    mic = await navigator.mediaDevices.getUserMedia(micOpts(false))
    if (done) return mic.getTracks().forEach((t) => t.stop())          // остановили, пока браузер включал микрофон
    ctx = new AudioContext({ sampleRate: 16000 })
    await ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([WORKLET], { type: 'text/javascript' })))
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
      if (done) return
      if (ownMic) { try { await startMic() } catch (err) { return stop(err?.name === 'NotAllowedError' ? 'Нет доступа к микрофону — разрешите его в браузере' : 'Микрофон не запустился: ' + (err?.message || err)) } }
      else while (pre.length) sendPcm(pre.shift())
      on.state?.('live'); return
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
  return { stop: () => stop(''), hold: (v) => { held = !!v },
    /** ownMic: false — кусок звука (Int16Array, 16 кГц) от хозяина микрофона */
    push: (pcm) => { if (done || held) return; if (ready && ws?.readyState === 1) sendPcm(pcm); else if (pre.length < 30) pre.push(pcm) },
    /** Звук кончился (рация: нажали «отправить») — распознать хвост сразу, не дожидаясь паузы; потом можно слать снова */
    flush: () => { if (ws?.readyState === 1) ws.send(JSON.stringify({ realtimeInput: { audioStreamEnd: true } })) } }
}
/** Модель расшифровки из списка ключа (если Google назвал её иначе — например, с -preview) */
export async function sttModels(key, fetcher = fetch) {
  try {
    const r = await fetcher(API + '?pageSize=1000', { headers: { 'x-goog-api-key': key } })
    const list = (JSON.parse(await r.text()).models ?? []).map((m) => String(m.name).replace(/^models\//, '')).filter((n) => /transcribe/i.test(n) && /live/i.test(n))
    return list.length ? list.sort((a, b) => ver(b) - ver(a)) : [STT_MODEL]
  } catch { return [STT_MODEL] }
}
export async function sttModel(key, fetcher = fetch) { return (await sttModels(key, fetcher))[0] }
export const firstKey = () => ai.keys.find((x) => !(x.until > Date.now()))?.key ?? ai.keys[0]?.key ?? ''
