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
/** Сессия экрана → { hear(h), stop(), alive, pending }. Transcribe подключён, только пока микрофон включён */
export function openSession({ id, lang = 'pl-PL' }) {
  const n = netOf(id), key = firstKey()
  if (!key) throw new Error('Нужен ключ Gemini в профиле')
  let tr = null, closed = false, talking = false, wait = false, waitTm = 0
  let hearH = null, tailH = null          // кому идёт текст: пока микрофон включён — hearH; после выключения хвост ещё идёт прежнему слушателю (tailH)
  const tails = new Map()          // выключенные соединения, которые досылают хвост: соединение → таймер закрытия
  n.tr = { st: 'off', model: '', text: '', interim: '', err: '' }
  const T = n.tr          // реактивный — его рисует подвал
  const ev = newEval(id, lang, () => (T.text + ' ' + T.interim).trim())
  n.cover = { st: 'off', txt: 'ждёт речь' }
  // связь живёт, только пока включён микрофон: каждое включение — новое соединение, текст и запись звука копятся дальше
  const connect = () => new Promise((ready) => {
    const c = { api: null, draft: '' }
    const current = () => tr === c
    tr = c; T.st = 'busy'; T.err = ''; T.interim = ''; T.model = sttPick.value
    const fail = (info) => {          // связь оборвалась сама
      tr = null; T.st = info ? 'err' : 'off'; T.err = info || ''
      if (c.draft) { T.text = (T.text + ' ' + c.draft).trim(); c.draft = ''; T.interim = '' }
      try { c.api?.stop() } catch { /* */ }
      if (talking) hearH?.drop?.(info || 'Соединение закрылось')          // микрофон включён — выключаем, чтобы время не шло впустую и сохранилось
    }
    c.close = () => {          // закрыть совсем; не пришедший готовым черновик не теряем
      clearTimeout(tails.get(c)); tails.delete(c)
      if (c.draft) { T.text = (T.text + ' ' + c.draft).trim(); if (T.interim === c.draft) T.interim = ''; c.draft = '' }
      try { c.api?.stop() } catch { /* */ }
      ready()
    }
    try {
      c.api = startTranscribe({ key, model: T.model, lang, ownMic: true, rec: ev, on: {
        level: (v) => { if (current()) hearH?.level?.(v) },          // громкость микрофона — для волны в подвале
        state: (st, info) => {
          if (st === 'live' && info) return
          if (current()) { if (st === 'live') T.st = 'on'; else if (st === 'error' || st === 'ended') fail(st === 'error' ? info || 'ошибка' : '') }
          ready()
        },
        interim: (t) => { c.draft = String(t || ''); if (tr && !current()) return; T.interim = c.draft; (hearH || tailH)?.interim?.(T.interim) },          // черновик — в облачко ответа
        final: (t) => { const x = String(t || '').trim(); if (!x) return; T.text = (T.text + ' ' + x).trim(); c.draft = ''; if (!tr || current()) T.interim = ''; (hearH || tailH)?.text?.(x + ' ') },          // готовый кусок — в ответ (p.st.text), иначе «Готово» остаётся неактивной
      } })
      c.api.hold(true)
    } catch (e) { tr = null; T.st = 'err'; T.err = e.message || String(e); ready() }
  })
  /** Отключиться: микрофон отпускаем сразу; tail — сколько ещё ждать хвост расшифровки, мс */
  const disconnect = (tail = 0) => {
    const c = tr; if (!c) return
    tr = null; T.st = 'off'
    if (!tail) return c.close()
    try { c.api?.release(); c.api?.flush() } catch { /* */ }
    tails.set(c, setTimeout(c.close, tail))
  }
  const endWait = () => { clearTimeout(waitTm); wait = false }
  const api = {
    get alive() { return !closed },
    get pending() { return talking || wait },          // микрофон ещё включён или хвост расшифровки не дошёл
    stop() { closed = true; talking = false; hearH = tailH = null; clearTimeout(waitTm); delete sessions[id]; disconnect(); for (const c of [...tails.keys()]) c.close() },
    /** Голос — прямо в Transcribe: h = { text(кусок расшифровки), turn(), level(0..1), interim(черновик), drop(причина) } или null — выключить */
    async hear(h) {
      if (!h) {          // выключили микрофон — конец ответа; хвост расшифровки ещё дойдёт прежнему слушателю (tailH), потом связь закрывается
        if (!talking) { hearH = null; disconnect(); return }          // выключили, пока подключались
        const h0 = hearH
        talking = false; hearH = null; tailH = h0; setTimeout(() => { if (tailH === h0) tailH = null }, 3000)
        disconnect(3000)
        wait = true; n.cover = { st: 'on', txt: 'досчитывает последнюю фразу' }
        ev.end()
        clearTimeout(waitTm); waitTm = setTimeout(endWait, 1500); return
      }
      hearH = h
      await connect()          // ждём, пока связь готова: таймер и «Слушаю» — только после этого
      if (hearH !== h) return          // выключили, пока микрофон включался — ответа не было
      if (!tr || closed) throw new Error(T.err || 'Transcribe не подключился')
      talking = true; tr.api.hold(false); n.cover = { st: 'on', txt: 'слушает' }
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
    drop: (r) => fin(r),
    interim: (t) => { on.interim?.((buf + ' ' + String(t || '')).trim()) },          // черновик расшифровки
    level: (v) => on.level?.(v),
  }).then(() => { if (!done) on.state?.('live') }, (e) => fin('Микрофон: ' + (e?.message || e)))
  return { stop: () => fin('') }
}
