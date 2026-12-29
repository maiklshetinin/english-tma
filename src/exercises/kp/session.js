// Сессия «Ответа по смыслу» (бывшее kpblurtext5, «прямое совпадение»). Эталон — текст под размытием; ученик говорит, слова эталона открываются
// по совпадению с расшифровкой его речи. Весь алгоритм — в этом файле, kp/cover.js (поиск слов эталона в расшифровке) и Kp.vue / KpText.vue.
//
// Что происходит:
//  1. Расшифровку делает один Gemini Transcribe Live — со своего микрофона. Её текст копится в kpNet[id].tr (готовые куски — text, черновик — interim).
//  2. Микрофон включается один раз, говорить можно подряд (поток). Выключили — ещё пара секунд принимаем хвост расшифровки.
//  3. Слова эталона в тексте ищет и открывает KpText.vue (directCover). Процент и «не прозвучало» — оттуда же; итог для «Готово» — kpNet[id].res.
//  Статусы — kpNet[id], их рисует подвал (Kp.vue). Никаких промптов и ролей модели у экрана нет: Transcribe только пишет услышанное.
import { reactive, ref, watch } from 'vue'
import { firstKey, startTranscribe } from './live'
import { newEval } from './speechEval'

try { localStorage.removeItem('tma.ball.en') } catch { /* переключатели Live/Transcribe убраны — старая настройка не нужна */ }

/** статусы для подвала: kpNet[id] = { cover: { st, txt }, tr: { st, model, text, interim, err }, res } · st: off | busy | on | err */
export const kpNet = reactive({})
// показан ли размытый текст эталона — кнопка «Эталон» у вопроса (Kp.vue) и карточка (KpText) делят одно значение; помнится
export const txShow = ref((() => { try { return localStorage.getItem('tma.balltext.open') !== '0' } catch { return true } })())
watch(txShow, (v) => { try { localStorage.setItem('tma.balltext.open', v ? '1' : '0') } catch { /* */ } })

// модель расшифровки — выбор в подвале, помнится в браузере; по умолчанию Gemini 3.5 (28.12.2026)
export const STT_CHOICES = [['gemini-3.5-transcribe-live', 'Gemini 3.5 Transcribe'], ['gemini-transcribe-live-1', 'Gemini Transcribe 1']]          // первая — по умолчанию
export const sttPick = ref((() => { try { const v = localStorage.getItem('tma.kp.stt'); return STT_CHOICES.some((c) => c[0] === v) ? v : STT_CHOICES[0][0] } catch { return STT_CHOICES[0][0] } })())
watch(sttPick, (v) => { try { localStorage.setItem('tma.kp.stt', v) } catch { /* */ } })

export const netOf = (id) => (kpNet[id] ??= { cover: { st: 'off', txt: 'ждёт речь' }, tr: { st: 'off', model: '', text: '', interim: '', err: '' } })

/** Всё расслышанное на экране, включая черновик: то же, что видно в облачке и идёт в процент */
export const kpHeard = (id) => { const t = kpNet[id]?.tr; return t ? (t.text + ' ' + t.interim).trim() : '' }

const sessions = {}          // id экрана → api открытой сессии (микрофон диктовки берёт её же)
/** Сессия экрана → { hear(h), stop(), alive, pending }. Transcribe подключается при первом включении микрофона */
export function openSession({ id, lang = 'pl-PL' }) {
  const n = netOf(id), key = firstKey()
  if (!key) throw new Error('Нужен ключ Gemini в профиле')
  let tr = null, trDead = false, trBusy = false, closed = false, talking = false, wait = false, waitTm = 0
  let hearH = null, tailH = null          // кому идёт текст: пока микрофон включён — hearH; после выключения хвост ещё идёт прежнему слушателю (tailH)
  n.tr = { st: 'off', model: '', text: '', interim: '', err: '' }
  const T = n.tr          // реактивный — его рисует подвал
  const ev = newEval(id, lang, () => (T.text + ' ' + T.interim).trim())
  n.cover = { st: 'off', txt: 'ждёт речь' }
  const hold = (v) => { try { tr?.hold(v) } catch { /* */ } }          // звук идёт только пока включён микрофон упражнения
  const open = async () => {
    if (closed || trBusy) return
    trDead = false; T.st = 'busy'; T.err = ''; trBusy = true
    try {
      const m = sttPick.value
      T.model = m
      tr = startTranscribe({ key, model: m, lang, ownMic: true, rec: ev, on: {
        level: (v) => { hearH?.level?.(v) },          // громкость микрофона — для волны в подвале
        state: (st, info) => { if (st === 'live' && !info) T.st = 'on'; else if (st === 'error') { trDead = true; T.st = 'err'; T.err = info || 'ошибка' } else if (st === 'ended') { trDead = true; if (T.st !== 'err') T.st = 'off' } },
        interim: (t) => { T.interim = String(t || ''); (hearH || tailH)?.interim?.(T.interim) },          // черновик — в облачко ответа
        final: (t) => { const x = String(t || '').trim(); if (!x) return; T.text = (T.text + ' ' + x).trim(); T.interim = ''; (hearH || tailH)?.text?.(x + ' ') },          // готовый кусок — в ответ (p.st.text), иначе «Готово» остаётся неактивной
      } })
      tr.hold(!talking)
    } catch (e) { trDead = true; T.st = 'err'; T.err = e.message || String(e) } finally { trBusy = false }
  }
  const endWait = () => { clearTimeout(waitTm); wait = false }
  const api = {
    get alive() { return !closed },
    get pending() { return talking || wait },          // микрофон ещё включён или хвост расшифровки не дошёл
    stop() { closed = true; clearTimeout(waitTm); delete sessions[id]; try { tr?.stop() } catch { /* */ } tr = null },
    /** Голос — прямо в Transcribe: h = { text(кусок расшифровки), turn(), level(0..1), interim(черновик) } или null — выключить */
    async hear(h) {
      if (!h) {          // выключили микрофон — конец ответа; хвост расшифровки ещё дойдёт прежнему слушателю (tailH)
        if (!talking) { hearH = null; return }
        const h0 = hearH
        try { tr?.flush() } catch { /* */ }
        hold(true); talking = false; hearH = null; tailH = h0; setTimeout(() => { if (tailH === h0) tailH = null }, 3000)
        wait = true; n.cover = { st: 'on', txt: 'досчитывает последнюю фразу' }
        ev.end()
        clearTimeout(waitTm); waitTm = setTimeout(endWait, 1500); return
      }
      hearH = h; if (tr && T.model !== sttPick.value) { tr.stop(); tr = null }          // выбрали другую модель — подключаемся заново
      if (!tr || trDead) { tr = null; await open() }          // Transcribe закрылся (лимит 10 минут / ошибка) — открываем заново
      if (hearH !== h) return          // выключили, пока микрофон включался — ответа не было
      if (trDead || closed) throw new Error(T.err || 'Transcribe не подключился')
      talking = true; hold(false); n.cover = { st: 'on', txt: 'слушает' }
    },
  }
  sessions[id] = api
  return api
}

/** Диктовка через сессию экрана: on { state, interim, final, level } → { stop } */
export function startDictate({ id, on = {} }) {
  const lv = sessions[id]
  let buf = '', tm = 0, done = false
  const flush = () => { clearTimeout(tm); const t = buf.trim(); buf = ''; if (t) on.final?.(t); on.interim?.('') }
  const fin = (r = '') => { if (done) return; done = true; flush(); lv?.hear(null); on.state?.(r ? 'error' : 'ended', r) }          // хвост фразы, пришедший после — допишется сам (flush по таймеру)
  on.state?.('connecting')
  if (!lv?.alive) { on.state?.('error', 'Экран ещё не готов — секунду и нажмите снова'); return { stop() {} } }
  lv.hear({
    text: (t) => { buf += t; on.interim?.(buf.trim()); clearTimeout(tm); tm = setTimeout(flush, 1500) },          // кусок расшифровки: ждём ещё 1,5 с, потом в поле
    turn: flush,
    interim: (t) => { on.interim?.((buf + ' ' + String(t || '')).trim()) },          // черновик расшифровки
    level: (v) => on.level?.(v),
  }).then(() => { if (!done) on.state?.('live') }, (e) => fin('Микрофон: ' + (e?.message || e)))
  return { stop: () => fin('') }
}
