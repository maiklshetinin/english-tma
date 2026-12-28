// Оценка речи (КП и «Разговор»): одна отправка всей записи, когда ученик закончил говорить, — один вердикт.
import { reactive } from 'vue'
import { assessSpeech, wavOf } from '../../utils/speech'

export const MIN_SPEECH = 8          // секунд самой речи: меньше — не отправляем
export const MAX_CHUNKS = 4200       // куски по 0,1 с: в запрос идут последние 7 минут (больше не влезает в один запрос)

/** ui ошибок: closed — закрыл уведомление (в отчёте осталась), removed — «Не ошибка», folded — список свёрнут */
export const newMistakeUi = () => ({ closed: {}, removed: {}, folded: false })
/** st: idle — ещё не отправляли, short — мало речи, sent, done, err; open — раскрыт ли отчёт */
export const newCheck = (open = false) => reactive({ st: 'idle', rep: null, err: '', open, ui: newMistakeUi(), retry: null, job: 0 })

/** отправить запись; повторный вызов заменяет прежний вердикт (опоздавший ответ отбрасывается). check — из newCheck() */
export async function runCheck(check, chunks, params) {
  const { blob, sec } = wavOf(chunks.slice(-MAX_CHUNKS))
  const send = async () => {
    const job = ++check.job
    Object.assign(check, { st: 'sent', rep: null, err: '', ui: newMistakeUi() })
    try {
      const rep = await assessSpeech({ ...params, blob, sec: Math.max(sec, 20) })
      if (job === check.job) Object.assign(check, { st: 'done', rep })
    } catch (e) { if (job === check.job) Object.assign(check, { st: 'err', err: e.message }) }
  }
  check.retry = send
  await send()
}
