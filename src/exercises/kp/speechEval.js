// «Оценивать речь» в КП — как в «Разговоре»: копится запись ответа; каждые 20 с речи — фоновая оценка, метки над строкой ввода.
import { reactive, ref, watch } from 'vue'
import { assessSpeech, wavOf } from '../../utils/speech'

export const STEP = 20
const TAIL = 8, MAX_CHUNKS = 1800          // хвост от 8 с — последней оценкой; в запрос идут последние 3 минуты

export const evalOn = ref((() => { try { return localStorage.getItem('tma.kp.eval') === '1' } catch { return false } })())
watch(evalOn, (v) => { try { localStorage.setItem('tma.kp.eval', v ? '1' : '0') } catch { /* приватный режим */ } })

/** по id экрана: { speech — секунд речи, segs — оценки, rec — запись } */
export const kpEval = reactive({})

/** новая попытка (открыли сессию экрана) → приёмник звука и окончание ответа */
export function newEval(id, lang, transcript) {
  const rec = []
  let sentAt = 0, busy = false, again = false, tm = 0
  kpEval[id] = { speech: 0, segs: [] }
  const S = kpEval[id]
  async function send(final = false) {
    if (!evalOn.value || kpEval[id] !== S || !rec.length) return
    if (busy) { again ||= final; return }
    if (S.speech - sentAt < (final ? TAIL : STEP)) return
    busy = true; sentAt = S.speech
    S.segs.push({ n: S.segs.length + 1, st: 'sent', rep: null, err: '' })
    const g = S.segs[S.segs.length - 1]
    try {
      const { blob, sec } = wavOf(rec.slice(-MAX_CHUNKS))
      g.rep = await assessSpeech({ blob, sec: Math.max(sec, STEP), transcript: transcript(), lang }); g.st = 'done'
    } catch (e) { g.st = 'err'; g.err = e.message }
    finally { busy = false; const f = again; again = false; send(f) }
  }
  return {
    push(pcm) {
      clearTimeout(tm)
      rec.push(pcm)
      let sum = 0; for (let i = 0; i < pcm.length; i++) sum += (pcm[i] / 32768) ** 2
      if (Math.sqrt(sum / pcm.length) > 0.015) S.speech += pcm.length / 16000
      send()
    },
    end() { clearTimeout(tm); tm = setTimeout(() => send(true), 2500) },          // ждём хвост расшифровки
  }
}

const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2']
/** «Среднее» по проверкам: уровни с «+» → числа → ближайшая ступень */
export function avgLevel(reps) {
  const n = reps.map((r) => (r ? LEVELS.indexOf(String(r.level).toUpperCase()) * 2 + (r.plus ? 1 : 0) : -1)).filter((x) => x >= 0)
  if (!n.length) return ''
  const v = Math.round(n.reduce((a, b) => a + b, 0) / n.length)
  return LEVELS[Math.floor(v / 2)] + (v % 2 ? '+' : '')
}
