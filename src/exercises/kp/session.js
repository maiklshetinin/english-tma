// Live-сессия «Ответа по смыслу» (бывшее kpblurtext5, «прямое совпадение»). Эталон — текст под размытием; ученик говорит, слова эталона открываются
// по совпадению с двумя расшифровками его речи. Весь алгоритм — в этом файле, kp/cover.js (поиск слов эталона в расшифровках) и Kp.vue / KpText.vue.
//
// Что происходит:
//  1. Live-модель (Gemini Live) — только стенографист. Эталона у неё нет и сверки нет: после каждой паузы она вызывает функцию heard и присылает
//     польскую запись услышанного латиницей (текст копится в kpNet[id].lh.text). Системная инструкция и описание функции — из JSON экрана (ballPrompt, ballTool).
//  2. Рядом — вторая расшифровка: Gemini 3.5 Transcribe Live на ТОМ ЖЕ звуке (tap из startTalk; Live выключен — свой микрофон). Её текст копится в kpNet[id].tr.
//  3. Микрофон включён один раз, говорить можно подряд (поток): Live режет речь по паузам сам. Выключили микрофон — ещё 6 с принимаем ответ на последний отрезок.
//  4. Слова эталона в двух текстах ищет и открывает KpText.vue (directCover). Процент и «не прозвучало» — оттуда же; итог для «Готово» — kpNet[id].res.
//  Статусы запросов — kpNet[id], их рисует подвал (Kp.vue).
import { reactive, ref, watch } from 'vue'
import { firstKey, startTalk, liveModels, liveName, startTranscribe, sttModel } from '../../utils/live'

/** Переключатели нейросетей: live — текст от Live (его запись по-польски), tr — Transcribe Live. Выключенная сеть не даёт текста для поиска слов эталона;
 *  Transcribe выключенный — вообще не подключается. Live остаётся на связи как «ухо» (через него идёт микрофон), но его текст не берётся. Помнится в браузере */
export const kpEn = reactive((() => { try { return { live: true, tr: true, ...JSON.parse(localStorage.getItem('tma.ball.en') || '{}') } } catch { return { live: true, tr: true } } })())
watch(kpEn, (v) => { try { localStorage.setItem('tma.ball.en', JSON.stringify({ live: !!v.live, tr: !!v.tr })) } catch { /* */ } }, { deep: true })

/** статусы для подвала: kpNet[id] = { cover: { st, txt }, model, lv, log, tr, lh, res } · st: off | busy | on | err */
export const kpNet = reactive({})
// показан ли размытый текст эталона — кнопка «Эталон» у вопроса (Kp.vue) и карточка (KpText) делят одно значение; помнится
export const txShow = ref((() => { try { return localStorage.getItem('tma.balltext.open') !== '0' } catch { return true } })())
watch(txShow, (v) => { try { localStorage.setItem('tma.balltext.open', v ? '1' : '0') } catch { /* */ } })
// lv — что сейчас: ph: '' | 'rec' (слушает) | 'think' (микрофон выключили, ждём хвост ответа; at — когда); last — итог прошлого ответа: { n — сколько слов, ms — сколько ждали }
export const netOf = (id) => (kpNet[id] ??= { cover: { st: 'off', txt: 'ждёт речь' }, model: '', lv: { ph: '', at: 0, last: null }, log: [] })
// log — журнал Live-сессии (для отладки): что ушло и что ответила модель — открывается из подвала.
//   { t — с от начала, k — вид (mic | voice | stt | heard | said | turn | err | send | app), x — текст }

/** Функция Live: имя и тип — здесь (их читает приложение), описание — из JSON экрана (ballTool). text — польская запись услышанного */
export const heardTool = (description) => [{ name: 'heard', description, parameters: { type: 'OBJECT', properties: { text: { type: 'STRING' } }, required: ['text'] } }]

const liveSessions = {}          // id экрана → api открытой Live-сессии (микрофон диктовки берёт её же)
/** Live-сессия экрана. system, tool — из JSON экрана (ballPrompt с подставленными метками, ballTool).
 *  → { hear(h), stop(), alive, model, modelId, hearing, pending }. Сообщения до готовности сессии ждут в readyP */
export function openLive({ id, system, tool, extra = null }) {
  const n = netOf(id), key = firstKey()
  if (!key) throw new Error('Нужен ключ Gemini в профиле')
  let sess = null, ready = false, closed = false, modelName = '', modelId = '', t0 = Date.now()
  // Вторая расшифровка — Transcribe Live на том же звуке (tap из startTalk, свой микрофон не открываем).
  // Её текст копится в n.tr.text (готовые куски) и n.tr.interim (черновик). Transcribe не заработал — Live работает как раньше, в подвале — причина
  let tr = null, trDead = false, trI = false, trVia = 'live', trBusy = false          // trVia: 'live' — звук от Live-сессии (tap), 'own' — свой микрофон (Live выключен переключателем)
  const trHold = (v) => { if (trVia === 'own') try { tr?.hold(v) } catch { /* */ } }          // свой микрофон: звук идёт только пока включён микрофон упражнения
  const trOpen = async () => {
    const T = n.tr; if (!T || closed || trBusy) return
    if (!kpEn.tr) { T.st = 'off'; T.err = ''; return }          // выключен переключателем в подвале
    trDead = false; T.st = 'busy'; T.err = ''; trBusy = true
    try {
      const m = await sttModel(key); if (closed) return
      T.model = m
      trVia = kpEn.live && sess && ready ? 'live' : 'own'          // Live на связи — берём его звук; нет — Transcribe слушает сам
      tr = startTranscribe({ key, model: m, lang: 'pl-PL', ownMic: trVia === 'own', on: {
        level: (v) => { hearH?.level?.(v) },          // свой микрофон: громкость для волны в подвале (у Live её даёт Live)
        state: (st, info) => { if (st === 'live' && !info) { T.st = 'on'; lg('app', 'Transcribe Live подключён · ' + m) } else if (st === 'error') { trDead = true; T.st = 'err'; T.err = info || 'ошибка'; lg('err', 'Transcribe Live: ' + T.err) } else if (st === 'ended') { trDead = true; if (T.st !== 'err') T.st = 'off' } },
        interim: (t) => { T.interim = String(t || ''); if (trVia === 'own') (hearH || tailH)?.interim?.(T.interim);          /* Live выключен — черновик Transcribe идёт в облачко ответа */ if (T.interim && !trI) { trI = true; lg('stt', '… черновик пошёл: ' + T.interim.slice(0, 80)) } },
        final: (t) => { const x = String(t || '').trim(); if (!x) return; T.text = (T.text + ' ' + x).trim(); T.interim = ''; if (trVia === 'own') (hearH || tailH)?.text?.(x + ' ');          /* Live выключен — готовый кусок Transcribe попадает в ответ (p.st.text), иначе «Готово» остаётся неактивной */ trI = false; lg('stt', x) },
      } })
      if (trVia === 'own') { tr.hold(!talking); lg('app', 'Transcribe слушает свой микрофон (Live выключен)') }
    } catch (e) { trDead = true; T.st = 'err'; T.err = e.message || String(e); lg('err', 'Transcribe Live: ' + T.err) }
    finally { trBusy = false }
  }
  const stopEn = watch(() => kpEn.tr, (on) => {          // переключатель Transcribe: выключили — закрываем; включили, пока говорят — открываем
    if (closed || !n.tr) return
    if (!on) { try { tr?.stop() } catch { /* */ } tr = null; trDead = false; n.tr.st = 'off'; n.tr.interim = ''; lg('app', 'Transcribe выключен переключателем') }
    else { lg('app', 'Transcribe включён переключателем'); if (talking || ready) { tr = null; trOpen() } }
  })
  // переключатель Live: выключили — связь с Live закрываем совсем (ни звука, ни токенов); Transcribe, если он был на звуке Live, переходит на свой микрофон.
  // Включили — Live подключается заново; если микрофон уже включён, он подключается к звуку сразу
  const stopEnL = watch(() => kpEn.live, (on) => {
    if (closed) return
    if (!on) {
      if (sess) { const old = sess; sess = null; ready = false; micOn = false; try { old.stop() } catch { /* */ } }
      lg('app', 'Live выключен переключателем — связь закрыта')
      if (tr && trVia === 'live') { try { tr.stop() } catch { /* */ } tr = null; if (kpEn.tr && talking) trOpen() }
      n.cover = { st: 'on', txt: 'Live выключен · слушает Transcribe' }
    } else if (!sess) { lg('app', 'Live включён переключателем — подключаюсь'); readyP = new Promise((r) => { readyOk = r }); n.cover = { st: 'busy', txt: 'подключаюсь к Live-модели…' }; connect() }
  })
  const trFlush = () => { try { tr?.flush() } catch { /* */ } }
  const fail = (txt) => { lg('err', txt); closed = true; n.cover = { st: 'err', txt } }
  // Микрофон — один раз на весь ответ (поток): включили — звук идёт в Live (gate), Live сам режет речь по паузам и присылает heard; выключили — звук закрыт,
  // ответ на последний отрезок ещё принимаем 6 с (finalUntil). wait — выключили, ждём хвост
  let hearH = null, tailH = null, hearUntil = 0, micOn = false, wait = false, waitTm = 0
  let talking = false, heardV = false, loops = 0, finalUntil = 0          // loops — лишние вызовы модели без речи (пишем в журнал один раз)
  if (!n.lv) n.lv = { ph: '', at: 0, last: null }
  if (!n.log) n.log = []
  n.log.splice(0); const T0 = Date.now(); n.t0 = T0
  n.tr = { st: 'off', model: '', text: '', interim: '', err: '' }
  n.lh = { text: '', last: '' }          // что слышит Live (его запись за весь ответ, растёт по кускам)
  /** в журнал; same — дописать к прошлой строке того же вида (расшифровка идёт кусками) */
  const lg = (k, x, same = false, full = '') => { const t = +((Date.now() - T0) / 1000).toFixed(1), last = n.log.at(-1); if (same && last?.k === k) { last.x += x; return } n.log.push({ t, k, x: String(x), ...(full ? { full: String(full) } : {}) }); if (n.log.length > 120) n.log.splice(0, n.log.length - 120) }          // full — целиком (журнал колонкой)
  const L = n.lv          // реактивный — его рисует подвал (строка «слушает / ждёт хвост / записано»)
  const think = (at = Date.now()) => { L.ph = 'think'; L.at = t0 = at }
  const endWait = () => { clearTimeout(waitTm); if (wait) { wait = false; hearUntil = Date.now() + 3500; const h0 = hearH; setTimeout(() => { if (!talking && hearH === h0) hearH = null }, 2500) } }          // хвост расшифровки ещё 2,5 с идёт в поле
  const api = {
    get model() { return modelName }, get modelId() { return modelId }, get alive() { return !closed },
    get hearing() { return !!hearH || wait || Date.now() < hearUntil },
    get pending() { return talking || wait },          // «Готово» ждёт: микрофон ещё включён или ответ на последний отрезок не пришёл
    stop() { closed = true; stopEn(); stopEnL(); L.ph = ''; delete liveSessions[id]; try { sess?.stop() } catch { /* */ } try { tr?.stop() } catch { /* */ } },
    /** Голос — прямо в Live: h = { text(кусок расшифровки), turn(), level(0..1), interim(черновик) } или null — выключить */
    async hear(h) {
      if (!h) {          // выключили микрофон — конец ответа; хвост расшифровки и ответ ещё идут прежнему слушателю
        if (!talking) { hearH = null; return }
        if (!sess) {          // Live выключен: слушал только Transcribe — сбросить хвост, звук остановить, ответа модели не ждём (чуть подождать хвост расшифровки)
          const h0 = hearH; trFlush(); trHold(true); talking = false; L.ph = ''; hearH = null; tailH = h0; setTimeout(() => { if (tailH === h0) tailH = null }, 3000); wait = true          // хвост Transcribe ещё дойдёт до ответа (tailH)
          lg('mic', 'микрофон выключен — Live выключен, текст только от Transcribe'); n.cover = { st: 'on', txt: 'Live выключен · слушает Transcribe' }
          clearTimeout(waitTm); waitTm = setTimeout(endWait, 1500); return
        }
        trFlush(); talking = false; sess.gate(false); finalUntil = Date.now() + 6000; wait = true; think(); n.cover = { st: 'busy', txt: 'досверяет последнюю фразу' }
        lg('mic', 'микрофон выключен — Live записывает последний отрезок')
        clearTimeout(waitTm); waitTm = setTimeout(endWait, 8_000); return
      }
      if (!kpEn.live) {          // Live выключен переключателем: звук берёт Transcribe со своего микрофона
        if (!kpEn.tr) throw new Error('Обе нейросети выключены — включите Live или Transcribe')
        hearH = h; if (!tr || trDead) { tr = null; await trOpen() }
        if (hearH !== h) return
        talking = true; L.ph = 'rec'; trHold(false); lg('mic', 'микрофон включён — Live выключен, слушает только Transcribe'); n.cover = { st: 'on', txt: 'слушает · только Transcribe' }; return
      }
      if (!closed && !ready) await Promise.race([readyP, new Promise((r) => setTimeout(r, 6000))])          // связь ещё открывается — подождать
      if (closed || !sess || !ready) throw new Error('Live не подключён')
      hearH = h; if (!micOn) { micOn = true; await sess.listen() }
      if (hearH !== h) return          // выключили, пока микрофон включался — ответа не было
      if (!tr || trDead) { tr = null; trOpen() }          // Transcribe закрылся (лимит 10 минут / ошибка) — открываем заново
      talking = true; L.ph = 'rec'; sess.gate(true); heardV = false; loops = 0; finalUntil = 0
      lg('mic', 'микрофон включён — говорите; после каждой паузы Live записывает сам'); n.cover = { st: 'on', txt: 'слушает · записывает по паузам' }
    },
  }
  liveSessions[id] = api
  n.cover = { st: 'busy', txt: 'подключаюсь к Live-модели…' }
  let readyOk = null, readyP = new Promise((r) => { readyOk = r })
  async function connect() {
    try {
      if (!modelId) { const m = (await liveModels(key))[0]; if (!m) throw new Error('Google не дал ключу Live-модели'); modelId = m; modelName = liveName(m); n.model = modelName + ' · Live' }
      const m = modelId
      if (closed) return
      let me = null
      me = sess = startTalk({ key, model: m, system, lang: 'pl-PL', temperature: 0.2, tools: heardTool(tool), extra, micLater: true, quiet: true, manual: false, gated: true, tap: (pcm) => { if (trVia === 'live') tr?.push(pcm) }, silenceMs: 1300, endSens: 'low', on: {
        state: (st, info) => { if (me && me !== sess) return; if (st === 'live') { if (info) return; n.cover = { st: 'on', txt: 'Live на связи · ждёт речь' } } else if (st === 'error') fail('Live: ' + (info || 'ошибка')); else if (st === 'ended' && !closed) fail('Live: соединение закрыто') },
        ready: () => { ready = true; readyOk?.(); if (!tr) trOpen(); if (talking && sess) { micOn = true; sess.listen().then(() => { if (sess && talking) sess.gate(true) }) }; lg('send', 'соединение готово · ' + modelId + ' · инструкция (ballPrompt): ' + String(system).replace(/\s+/g, ' ').slice(0, 300) + '…', false, system) },
        turn: () => { if (!loops) lg('turn', 'модель закончила ход · ' + ((Date.now() - t0) / 1000).toFixed(1).replace('.', ',') + ' с'); hearH?.turn?.(); if (L.ph === 'think') L.ph = talking ? 'rec' : ''; if (wait) endWait() },
        text: (role, t) => { if (role === 'me') { lg('heard', t, true); hearH?.text?.(t) } else lg('said', t, true) },          // said — модель заговорила вместо функции (не должна)
        level: (v) => { if (talking && v > 0.06 && !heardV) { heardV = true; lg('voice', 'микрофон слышит голос') } hearH?.level?.(v) },          // громкость микрофона (идёт только пока он включён) — по ней видно, что говорят
        tool: (name, args) => {
          const sec = ((Date.now() - t0) / 1000).toFixed(1).replace('.', ',') + ' с'
          // ни фильтров, ни отсечек — модель только пишет услышанное по-польски (heard); принимаем, пока говорят и 6 с после выключения микрофона
          if (name === 'heard' && !kpEn.live) { /* Live выключен переключателем — его текст не берём */ }
          else if (name === 'heard' && (talking || Date.now() < finalUntil)) {
            const x = String(args?.text ?? '').replace(/\s+/g, ' ').trim(), last = n.lh.last || ''
            lg('stt', 'Live (польская запись): ' + (x || '—') + ' · ' + sec)
            if (x && x.toLowerCase() !== last.toLowerCase()) { n.lh.text = (n.lh.text + ' ' + x).trim(); n.lh.last = x }
            if (L.ph === 'think') L.last = { n: x ? x.split(' ').length : 0, ms: Date.now() - L.at }
          } else if (!loops++) lg('app', 'лишний вызов модели (' + name + ') — не используем')
          return { $silent: true, ok: true }
        },
      } })
    } catch (e) { fail('Live: ' + (e.message || e)) }
  }
  if (!kpEn.live) { n.cover = { st: 'on', txt: 'Live выключен · слушает Transcribe' }; lg('app', 'Live выключен переключателем — не подключаюсь') } else connect()
  return api
}

export const liveOf = (id) => liveSessions[id]
/** Запись в журнал Live со стороны приложения (что сделали с ответом модели) */
export function kpLog(id, k, x) { const n = netOf(id); if (!n.log) n.log = []; n.log.push({ t: +((Date.now() - (n.t0 || Date.now())) / 1000).toFixed(1), k, x: String(x) }) }
/** Диктовка через Live-сессию экрана: on { state, interim, final, level } → { stop } */
export function startDictate({ id, on = {} }) {
  const lv = liveSessions[id]
  let buf = '', tm = 0, done = false
  const flush = () => { clearTimeout(tm); const t = buf.trim(); buf = ''; if (t) on.final?.(t); on.interim?.('') }
  const fin = (r = '') => { if (done) return; done = true; flush(); lv?.hear(null); on.state?.(r ? 'error' : 'ended', r) }          // хвост фразы, пришедший после — допишется сам (flush по таймеру)
  on.state?.('connecting')
  if (!lv?.alive) { on.state?.('error', 'Live ещё не подключился — секунду и нажмите снова'); return { stop() {} } }
  lv.hear({
    text: (t) => { buf += t; on.interim?.(buf.trim()); clearTimeout(tm); tm = setTimeout(flush, 1500) },          // кусок расшифровки: ждём ещё 1,5 с, потом в поле
    turn: flush,
    interim: (t) => { on.interim?.((buf + ' ' + String(t || '')).trim()) },          // черновик Transcribe (Live выключен)
    level: (v) => on.level?.(v),
  }).then(() => { if (!done) on.state?.('live') }, (e) => fin('Микрофон: ' + (e?.message || e)))
  return { stop: () => fin('') }
}
