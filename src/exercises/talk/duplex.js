// Gemini Live Duplex 1 — Live Interactions API по WebRTC (без SDK). Наружу то же, что у startTalk (live.js).
// Модель не принимает текст посреди разговора (noText) и не умеет рацию.
import { WORKLET, micOpts } from './live'

export const DUPLEX = 'gemini-live-duplex-1'
const API = 'https://generativelanguage.googleapis.com/v1beta/interactions'

export function startDuplex({ key, model = DUPLEX, system, voice, opener, lang = 'pl-PL', rec = null, noiseSuppression = false, quiet = false, on = {} }) {
  let done = false, live = false, pc = null, dc = null, mic = null, ctx = null, an = null, buf = null, recNode = null
  const audio = new Audio(); audio.autoplay = true; audio.muted = !!quiet
  const roles = new Map()          // transcript_id → 'me' | 'ai'
  const log = (k, x) => { try { on.log?.(k, x) } catch { /* журнал не должен ломать звук */ } }

  function stop(reason = '') {
    if (done) return; done = true
    try { if (dc?.readyState === 'open') dc.send(JSON.stringify({ event_type: 'interaction.complete' })) } catch { /* */ }
    const p = pc; setTimeout(() => p?.close(), 300)          // чтобы interaction.complete успело уйти
    mic?.getTracks().forEach((t) => t.stop()); recNode?.disconnect(); audio.pause(); audio.srcObject = null
    ctx?.close().catch(() => {})
    on.state?.(reason ? 'error' : 'ended', reason)
  }

  async function post(url, body, auth = true) {
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(auth ? { 'x-goog-api-key': key } : {}) }, body: JSON.stringify(body) })
    const j = await r.json().catch(() => ({}))
    if (!r.ok) throw Object.assign(new Error(j.error?.message || 'HTTP ' + r.status), { status: r.status })
    return j
  }

  function level() {
    if (!an || done) return 0
    an.getFloatTimeDomainData(buf); let s = 0; for (const v of buf) s += v * v
    return Math.min(1, Math.sqrt(s / buf.length) * 5)
  }

  const seen = new Set()          // какие события приходили — по одной строке в журнал на каждый вид
  const note = (x) => { if (!seen.has(x)) { seen.add(x); log('app', 'Duplex прислал: ' + x) } }
  let queue = Promise.resolve()          // сообщения разбираются по порядку, даже если приходят не строкой
  const onMessage = (e) => { queue = queue.then(async () => {
    const d = e.data
    const raw = typeof d === 'string' ? d : d?.text ? await d.text() : new TextDecoder().decode(d)
    onEvent(raw)
  }).catch((err) => note('сообщение не разобралось: ' + (err?.message || err))) }

  function onEvent(raw) {
    if (done) return
    const m = JSON.parse(raw)
    note(m.event_type || 'без event_type: ' + Object.keys(m).join(', '))
    if (m.event_type === 'output.transcript.start') roles.set(m.transcript_id, m.source === 'user' ? 'me' : 'ai')
    else if (m.event_type === 'output.transcript.delta') { if (m.transcription_type !== 'interim' && m.text) on.text?.(roles.get(m.transcript_id) || (m.source === 'user' ? 'me' : 'ai'), m.text) }
    else if (m.event_type === 'output.transcript.stop') { const r = roles.get(m.transcript_id); roles.delete(m.transcript_id); if (r) on.done?.(r) }
    else if (m.event_type === 'error') stop(m.error?.message || 'Ошибка Duplex')
    else if (m.event_type === 'interaction.requires_reconnection') stop('Google закрывает соединение — начните разговор заново')
    else if (m.event_type === 'interaction.completed') stop()
  }

  async function connect() {
    mic = await navigator.mediaDevices.getUserMedia(micOpts(noiseSuppression))
    if (done) return mic.getTracks().forEach((t) => t.stop())

    const instr = opener ? `${system}\n\nStart the conversation yourself as soon as it begins. Open it in response to this first line from the student: «${opener}»` : system
    const body = { model, store: false, system_instruction: instr, generation_config: { thinking_level: 'low', speech_config: [{ voice, language: lang }] } }
    let it
    try { it = await post(API, body) } catch (err) {
      if (err.status !== 400) throw err
      log('app', `Duplex не принял голос или язык (${err.message}) — без них`)
      delete body.generation_config.speech_config
      it = await post(API, body)
    }
    const { auth_token } = await post(`${API}/${it.id}/auth_tokens`, {})
    if (done) return

    ctx = new AudioContext({ sampleRate: 16000 })
    pc = new RTCPeerConnection()
    mic.getTracks().forEach((t) => pc.addTrack(t, mic))
    pc.ontrack = (e) => {
      const stream = e.streams[0] || new MediaStream([e.track])
      audio.srcObject = stream; audio.play().catch(() => {})
      an = ctx.createAnalyser(); an.fftSize = 512; buf = new Float32Array(an.fftSize)
      ctx.createMediaStreamSource(stream).connect(an)
    }
    pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed') stop('Связь с Duplex оборвалась') }
    dc = pc.createDataChannel('events')
    dc.binaryType = 'arraybuffer'
    dc.onmessage = onMessage
    pc.ondatachannel = (e) => { note('свой канал ' + e.channel.label); e.channel.binaryType = 'arraybuffer'; e.channel.onmessage = onMessage }          // если сервер шлёт события по своему каналу
    dc.onopen = () => { if (!done) { live = true; on.state?.('live') } }
    dc.onclose = () => { if (!done) stop(live ? '' : 'Duplex закрыл соединение') }

    // свой голос: полоски громкости и запись для «Оценивать речь»
    await ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([WORKLET], { type: 'text/javascript' })))
    recNode = new AudioWorkletNode(ctx, 'tma-mic'); ctx.createMediaStreamSource(mic).connect(recNode)
    recNode.port.onmessage = (e) => {
      if (done) return
      const on16 = mic.getAudioTracks()[0].enabled, pcm = new Int16Array(e.data.length); let sum = 0
      for (let i = 0; i < pcm.length; i++) { const v = on16 ? Math.max(-1, Math.min(1, e.data[i])) : 0; sum += v * v; pcm[i] = v * 32767 }
      const rms = Math.sqrt(sum / pcm.length)
      on.level?.(Math.min(1, rms * 4))
      if (rec && on16 && level() < 0.05) rec(pcm, rms)
    }

    await pc.setLocalDescription(await pc.createOffer())
    await new Promise((ok) => {          // ждём ICE-кандидатов, не дольше 2 с
      if (pc.iceGatheringState === 'complete') return ok()
      const t = setTimeout(ok, 2000)
      pc.onicegatheringstatechange = () => { if (pc.iceGatheringState === 'complete') { clearTimeout(t); ok() } }
    })
    if (done) return
    const { answer_sdp } = await post(`${API}/${it.id}:webrtc?auth_token=${encodeURIComponent(auth_token)}`, { offer_sdp: pc.localDescription.sdp }, false)
    if (!done) await pc.setRemoteDescription({ type: 'answer', sdp: answer_sdp })
  }

  on.state?.('connecting')
  connect().catch((err) => stop(err?.name === 'NotAllowedError' ? 'Нет доступа к микрофону — разрешите его в браузере'
    : err?.status === 429 ? 'Лимит Duplex исчерпан (бесплатно — 5 разговоров в день)' : 'Duplex не подключился: ' + (err?.message || err)))

  const none = () => {}
  return { noText: true, stop: () => stop(''), outLevel: level, backlog: () => 0,
    mute: (v) => { mic?.getAudioTracks().forEach((t) => { t.enabled = !v }) },
    quiet: (v) => { audio.muted = !!v },
    send: none, sendImage: () => false, holdAudio: none, talkStart: none, talkEnd: none, talkCut: none, gate: none, listen: async () => {} }
}
