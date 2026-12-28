// «Оценивать речь» в КП: копится запись ответа; выключили микрофон — вся запись уходит на оценку один раз.
import { reactive, ref, watch } from 'vue'
import { newCheck, runCheck, MIN_SPEECH, MAX_CHUNKS } from '../parts/speechCheck'

export const evalOn = ref((() => { try { return localStorage.getItem('tma.kp.eval') === '1' } catch { return false } })())
watch(evalOn, (v) => { try { localStorage.setItem('tma.kp.eval', v ? '1' : '0') } catch { /* приватный режим */ } })

/** по id экрана: { speech — секунд речи, check — вердикт } */
export const kpEval = reactive({})

/** новая попытка (открыли сессию экрана) → приёмник звука и окончание ответа */
export function newEval(id, lang, transcript) {
  const rec = []
  let sentAt = 0, tm = 0
  kpEval[id] = { speech: 0, check: newCheck() }
  const S = kpEval[id]
  function send() {
    if (!evalOn.value || kpEval[id] !== S || !rec.length || (sentAt && S.speech === sentAt)) return          // ничего нового не сказали — не шлём
    if (S.speech < MIN_SPEECH) { S.check.st = 'short'; return }
    sentAt = S.speech
    runCheck(S.check, rec, { transcript: transcript(), lang })
  }
  return {
    push(pcm) {
      clearTimeout(tm)
      rec.push(pcm); if (rec.length > MAX_CHUNKS) rec.shift()
      let sum = 0; for (let i = 0; i < pcm.length; i++) sum += (pcm[i] / 32768) ** 2
      if (Math.sqrt(sum / pcm.length) > 0.015) S.speech += pcm.length / 16000
    },
    end() { clearTimeout(tm); tm = setTimeout(send, 2500) },          // микрофон выключен; ждём хвост расшифровки
  }
}
