<script setup>
// «Разговор с Gemini» (20.11.2026, эксперимент): живой голосовой диалог на компьютере — Live API, ключи из профиля (talk/live.js).
// По умолчанию — собеседование на Карту поляка: Gemini — консул, спрашивает по-польски, ученик отвечает голосом.
// В правке: что делает ученик (text), роль Gemini (prompt — видит только ИИ), голос и модель. Ход разговора — расшифровка пузырями.
// Без оценки: «Продолжить» доступна сразу (как у «Подсказки»).
// Язык — из JSON экрана (lang: pl-PL, en-US, es-ES; 21.11.2026). Всё, что уходит в Live-модель (роль, замок языка, первая реплика, пауза, чувствительность, температура, шумодав), — в JSON экрана
// (кнопка «{ }»), умолчания — defaults.ts (talkCfg); в экране хранятся только отличия (20.11.2026).
import { ref, computed, onMounted, onBeforeUnmount, nextTick, watch, watchEffect, inject } from 'vue'
import ExHead from '../parts/ExHead.vue'
import { reqOf } from '../../utils/overlay'
import ExText from '../parts/ExText.vue'
import { usePlay, useEdit, inEditor } from '../ctx'
import { startTalk, startTranscribe, sttModels, liveName, firstKey } from './live'
import { DUPLEX } from './duplex'
import { sfxMicOn, sfxMicOff } from '../../composables/useSfx'
import { ai } from '../../utils/gemini'
import { aiIcon } from '../../utils/ai'
import { loadVoices, voiceGroups, fitVoice, sexOf } from './voices'
import { liveImage } from '../../utils/shrink'
import { pdfText } from './pdfText'
import { isJsonFile, isPdfFile, jsonDoc, pdfDoc, docMsg, MAX_JSON, MAX_PDF, MAX_CHARS } from './docfile'
import TalkAvatar from './TalkAvatar.vue'
import { assessSpeech, wavOf, getSpeechPick, checkName } from '../../utils/speech'
import J from './talk.json'
import { gradeFromReply } from './grade'
import { diffWords } from './diff'
import SpeechVerdict from '../parts/SpeechVerdict.vue'
import { newCheck, runCheck, MIN_SPEECH, MAX_CHUNKS } from '../parts/speechCheck'
import { LANGS, talkCfg, gradeOn, notesItems, notesAdd, notesRemove, notesHas, noteClean, talkSystem } from './defaults'
import { showToast } from '../../composables/useToast'
import { apiRequest } from '../../firebase'
import { tp, setPick, setVoice as setVPick, setEval, setGrade, loadModels } from './prefs'
const props = defineProps({ step: { type: Object, required: true }, part: { type: String, default: 'body' } })
const p = usePlay(), ed = useEdit()
const icon = aiIcon('Gemini')

// модели и голос — в правке; модели — из ключа
const cfg = computed(() => talkCfg(props.step))          // действующие настройки: свои поля экрана поверх умолчаний
const TALK_MODELS = ['gemini-4-live', 'gemini-live-1', DUPLEX]          // в разговоре — только эти три
const models = computed(() => (tp.models.length ? TALK_MODELS.filter((m) => !(props.step.ptt && m === DUPLEX)) : [])), voice = computed(() => cfg.value.voice)
const lessonModel = computed(() => (TALK_MODELS.includes(cfg.value.model) ? cfg.value.model : ''))          // 'auto' или другая модель в уроке — первая из списка
onMounted(() => { if (!p?.idle) loadModels(); if (p?.mini && props.part === 'body') demo() })
// Миниатюра в меню «Exercise» (24.11.2026): экран «в работе» — разговор идёт, в чате видно, чем вариант отличается:
// рация — облачко «Transcribe Live пишет…», обычный разговор — текстом. Без сети и микрофона
function demo() {
  const pl = lang.value === 'pl-PL'
  const es = lang.value === 'es-ES'
  const ai1 = pl ? 'Dzień dobry. Proszę powiedzieć, czym jest dla Pana Adwent?' : es ? '¡Hola! Cuéntame, ¿qué sueles hacer los fines de semana?' : 'Hello! Tell me, what do you usually do at the weekend?'
  const me1 = pl ? 'Adwent to czas oczekiwania na Boże Narodzenie.' : es ? 'Normalmente quedo con mis amigos y vamos de excursión.' : 'I usually meet my friends and go hiking.'
  mkCtl(); const c = C.value
  st.value = 'live'; t0.value = Date.now() - 21000; now.value = Date.now(); used.value = 'gemini-3.8-flash-live'
  lines.value = [{ role: 'ai', t: ai1, closed: true }]
  if (ptt.value) { lines.value.push({ role: 'me', t: me1, closed: false, draft: true }); c.pt = 'talk'; c.lv = .5; c.stt = 'Transcribe Live'; c.trs = 'open' }
  else lines.value.push({ role: 'me', t: me1, closed: true })
}          // экран не выбран на холсте (idle, 23.11.2026) — Google не спрашиваем
watch(() => p?.idle, (v) => { if (!v) loadModels() })
// модель и голос перед разговором (20.11.2026): свой выбор ученика (запоминается в браузере), по умолчанию — из правки или самая свежая.
// 21.11.2026: выбираются в подвале (part="fb"), «Оценивать речь» — вверху экрана; состояние общее — prefs.js
// голос и модель — из JSON экрана; в редакторе пилюля меняет сам экран, у ученика — только это открытие (prefs.js)
const editor = inEditor()
const pick = computed(() => (!editor && TALK_MODELS.includes(tp.pick) ? tp.pick : '')), vpick = computed(() => (editor ? '' : tp.voice))
const curModel = computed(() => pick.value || lessonModel.value || models.value[0] || '')
const vSel = computed(() => fitVoice(curModel.value, vpick.value || voice.value))          // старая модель новый голос не умеет — Kore
// в редакторе: совпало с умолчанием (код ← настройки курса) — поле экрана убрать, иначе записать
const base = () => talkCfg({ ptt: props.step.ptt, lang: props.step.lang })
function onVoice(v) { if (editor) setF('voice', v === base().voice ? '' : v); else setVPick(v === voice.value ? '' : v) }
function onModel(v) { if (editor) setF('model', (v || 'auto') === base().model ? '' : v || 'auto'); else setPick(v === lessonModel.value ? '' : v) }
// надписи на «таблетках» подвала — коротко (список под ними — полный)
const pickName = computed(() => liveName(pick.value || lessonModel.value || models.value[0] || ''))
const vShort = computed(() => { const n = vSel.value, x = sexOf(n); return x ? `${n} ${x === 'женский' ? '♀' : '♂'}` : n })
const groups = computed(() => voiceGroups(curModel.value, lang.value))
const known = computed(() => groups.value.some((g) => g.items.some((v) => v[0] === voice.value)))
const vName = (v) => `${v[0]}${v[1] ? (v[1] === 'женский' ? ' · ♀' : ' · ♂') : ''} ${v[2]}`
const think = (m) => /think/i.test(m)
// язык разговора — польский: расшифровка и голос закреплены, перед ролью — «замок» (lock): иначе Live-модель сама угадывает язык
// и с акцентом «слышит» русский (20.11.2026)
// 21.11.2026: язык — из JSON экрана (lang: "pl-PL" | "en-US" | "es-ES"), по нему же умолчания роли, замок PL / EN и подсказки
const lang = computed(() => cfg.value.lang)          // в модель — явно (startTalk → languageCode)
// список голосов — из Google; миниатюра на холсте (idle) не спрашивает
watch(() => p?.idle, (v) => { const key = firstKey(); if (!v && key) { loadVoices(key); pickStt(key) } }, { immediate: true })
const L = computed(() => LANGS[lang.value])
const defPrompt = computed(() => talkCfg({ lang: lang.value }).prompt)
function setF(k, v) { if (v) props.step[k] = v; else delete props.step[k]; ed.changed() }

// разговор
const used = ref(''), usedV = ref(''), st = ref('idle'), err = ref(''), note = ref(''), lines = ref([]), level = ref(0), muted = ref(false), t0 = ref(0), now = ref(0)
let sess = null, clock = 0
let liveAcc = 0, liveAt = 0          // 16.12.2026: сколько всего на связи с Gemini (мс): прошлые разговоры + идущий; время упражнения в журнале — только оно, а не до «Продолжить»
const liveSec = () => Math.round((liveAcc + (liveAt ? Date.now() - liveAt : 0)) / 1000)
function liveClock(on) { const t = Date.now(); if (on) { if (!liveAt) liveAt = t } else if (liveAt) { liveAcc += t - liveAt; liveAt = 0 }; p?.clock?.(on, props.step) }          // секундомер плеера (время упражнения в журнале и над кружком) — на паузу, как только связь закрылась
const busy = computed(() => st.value === 'live' || st.value === 'connecting')
watch(busy, (v) => { if (v) tp.busy[props.step.id] = true; else delete tp.busy[props.step.id] })          // подвал: пока идёт разговор, модель и голос не меняются
const box = ref(null)
const sec = computed(() => { const s = Math.max(0, Math.round((now.value - t0.value) / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` })
// «Проверка реплик» (4.12.2026, тест): вердикт по реплике ученика — из ответа Gemini, которая идёт следом (grade.ts); промпт и функции не нужны
const gradeEnabled = computed(() => gradeOn(props.step))
const grades = computed(() => lines.value.map((l, i) => {
  if (!gradeEnabled.value || !tp.grade || l.role !== 'me' || l.draft || !l.t || l.t.includes('?')) return null          // выключено / не его реплика / вопрос ученика («Jak będzie…?») — не оцениваем
  const n = lines.value[i + 1]
  if (n && n.role === 'ai') return gradeFromReply(n.t) ?? (n.closed ? null : { wait: true })          // ответ ещё идёт — ждём маркер
  return n ? null : { wait: true }          // ответа пока нет
}))
const dif = (t, fix) => diffWords(t, fix)          // слова ученика (зачёркнутые ошибки) и эталона (подсвеченные исправления)
const gSpin = (g, l) => !!g?.wait && st.value === 'live' && now.value - l.gt < 20000          // кружок: проверяется (не дольше 20 с)
function push(role, chunk) {
  const last = sess?.noText ? [...lines.value].reverse().find((x) => x.role === role && !x.closed) : lines.value.at(-1)
  if (last && last.role === role && !last.closed) last.t += chunk; else lines.value.push({ role, t: chunk.replace(/^\s+/, ''), closed: false, ...(role === 'me' ? { gt: Date.now() } : {}) })
  if (atEnd.value) nextTick(() => toEnd(false))          // как в Telegram: внизу — новые реплики прокручивают чат сами; отмотали вверх — не дёргаем, есть «↓»
}
// чат как в Telegram (21.11.2026): тонкая полоска прокрутки — только пока мышь над чатом или его крутят (гаснет через секунду),
// верх растворяется; отмотали вверх — круглая «↓» внизу справа
const atEnd = ref(true), scrolling = ref(false)
let scT = 0
// 24.11.2026: скролл один — крутится вся страница урока (.body), как чат в Claude: новые реплики внизу, страница сама едет к ним.
// В редакторе (там .body не прокручивается) чат остаётся со своей прокруткой — тогда крутим сам .tx.
const sc = () => { const b = box.value; return b && getComputedStyle(b).overflowY === 'visible' ? b.closest('.body') || b : b }
let bound = null
function bind() { const e = sc(); if (e === bound) return; bound?.removeEventListener('scroll', onScroll); bound = e; e?.addEventListener('scroll', onScroll, { passive: true }) }
watch(() => lines.value.length, () => nextTick(bind), { flush: 'post' })
onBeforeUnmount(() => bound?.removeEventListener('scroll', onScroll))
function onScroll() {
  const b = sc(); if (!b) return
  atEnd.value = b.scrollHeight - b.scrollTop - b.clientHeight < 40
  scrolling.value = true; clearTimeout(scT); scT = setTimeout(() => { scrolling.value = false }, 1000)
}
function toEnd(smooth = true) { bind(); const b = sc(); if (b) { b.scrollTo({ top: b.scrollHeight, behavior: smooth ? 'smooth' : 'auto' }); atEnd.value = true } }
async function start() {
  if (st.value === 'connecting' || st.value === 'live') return
  dictDrop()
  err.value = ''; note.value = ''; dropNotes(); lines.value = []; atEnd.value = true; resetEval()
  const key = firstKey()
  if (!key) { err.value = 'Нужен ключ Gemini — добавьте его в профиле, раздел «Ключи Gemini»'; unqueue(); return }
  let m = pick.value || lessonModel.value
  if (ptt.value && m === DUPLEX) m = ''          // рацию Duplex не умеет
  if (!m) m = TALK_MODELS[0]
  used.value = m
  if (!m) { err.value = 'Google не дал этому ключу ни одной Live-модели'; unqueue(); return }
  usedV.value = fitVoice(m, vpick.value || voice.value)
  const c = cfg.value
  mkCtl(); logT0 = Date.now(); lg('app', `подключаюсь · ${liveName(m)} · голос ${usedV.value} · ${lang.value}${ptt.value ? ' · рация' : ''}`)
  sess = startTalk({ key, model: m, voice: usedV.value, lang: lang.value, system: talkSystem(c), opener: queued.value ? '' : c.opener, manual: ptt.value,
    silenceMs: c.silenceMs, endSens: c.endSens, temperature: c.temperature, noiseSuppression: c.noiseSuppression, extra: reqOf(c, 'live'), rec: evalOn.value ? onPcm : null, echoGuard: !ptt.value, on: {
    log: (k, x) => lg(k, x),
    state: (s, info) => {
      lg(s === 'error' ? 'err' : 'app', (s === 'error' ? '' : 'Live: ' + s) + (info ? (s === 'error' ? '' : ' · ') + info : ''))
      if (s === 'live' && info) { note.value = info; return }
      st.value = s === 'error' ? 'ended' : s
      if (s === 'error') err.value = info
      if (s === 'live') { liveClock(true); t0.value = now.value = Date.now(); clearInterval(clock); clock = setInterval(() => { now.value = Date.now() }, 500); queueMicrotask(flushQueued) }
      if (s === 'ended' || s === 'error') { liveClock(false); unqueue(); reportRun(); clearInterval(clock); level.value = 0; sess = null; trDone(trTok); waveRun(false); micOffSnd(); if (evalOn.value) sendEval() }          // разговор окончен — оценка всей записи
    },
    text: (role, t) => { lg(role === 'ai' ? 'said' : 'live', t, true); if (ptt.value && role === 'me') return; push(role, t); if (ptt.value && role === 'ai') aiGuard() },          // рация: свою речь пишет Transcribe
    turn: () => { lg('turn', 'Gemini закончила ход'); const l = lines.value.at(-1); if (l) l.closed = true; if (C.value?.pt === 'wait') C.value.pt = 'idle' },
    done: (role) => { const l = [...lines.value].reverse().find((x) => x.role === role && !x.closed); if (l) l.closed = true },          // Duplex: реплики идут внахлёст
    level: (v) => { level.value = level.value * 0.6 + v * 0.4 },          // рация: громкость — с микрофона самой Live (идёт только пока нажато) — волна в подвале
  } })
  st.value = 'connecting'
}
function stop() { if (C.value?.pt === 'talk') voiceSend(); trDone(trTok); sess?.stop() }
// «Разговор · рация» (21.11.2026, тест; step.ptt): одна нейросеть — Gemini Live слышит твой ГОЛОС сырым звуком (произношение),
// «договорил» решает кнопка (manual: activityStart / activityEnd). 24.11.2026 — строка ввода в подвале, как у «Ответа по смыслу»:
// микрофон → голос идёт в Live, а Gemini Transcribe Live параллельно показывает, что услышано (курсивом, волна); ✓ / ↑ — реплика
// ушла, Gemini отвечает; ✕ — отменить (ответ на отменённое не показываем и не озвучиваем). Можно и написать — тогда уходит текстом.
// Расшифровка — своя сессия на каждое нажатие: одна сессия на весь разговор простаивала между репликами и Google её обрывал
// («Соединение закрылось (1008)») — пузыри оставались «…».
// Язык: реплика с кириллицей — подсказка «по-польски»; Gemini ответила не по-польски — просим по-польски
const ptt = computed(() => !!props.step.ptt)
const urls = []
const pinLine = ref(null), pinBig = ref(false)          // 6.12.2026: прикреплённое фото — «вырвано» из чата и висит над ним (чат идёт сзади); строка остаётся в ленте на своём месте, пока фото приколото — не рисуется; открепили — возвращается пузырём. Новое фото открепляет прежнее
function pinPut(l) { if (pinLine.value) pinLine.value.pin = false; l.pin = true; pinLine.value = l; pinBig.value = false }
function pinOff() { if (pinLine.value) pinLine.value.pin = false; pinLine.value = null; pinBig.value = false }
function dropNotes() { urls.splice(0).forEach((u) => URL.revokeObjectURL(u)); pinLine.value = null; pinBig.value = false }
// Картинка в разговор (5.12.2026): кнопка 🖼 в шапке — выбрали файл, он сжимается до JPEG (до 1024 px), уходит в Live кадром (realtimeInput.video),
// следом — короткая подсказка текстом (image в LANGS), чтобы Gemini отреагировала сразу; в чате — пузырь с картинкой справа. Работает, пока идёт разговор
const fileEl = ref(null), imgBusy = ref(false), MAX_IMG = 15 * 1024 * 1024
function pickImage() { if (!imgBusy.value) fileEl.value?.click() }
function onImage(e) { const f = e.target.files?.[0]; e.target.value = ''; attachFile(f) }          // тот же файл можно выбрать ещё раз
// как у Claude: картинка сначала ложится в поле (превью с крестиком), уходит вместе с сообщением — Enter; до разговора тоже можно прикрепить
// 16.12.2026: так же прикрепляются JSON и PDF — { doc, name } без картинки: текст файла уходит в Live вместе с сообщением (PDF сначала читает Gemini)
const att = ref(null)          // { im, url, name } — картинка; { doc, name } — файл
function attClear() { if (att.value?.url) URL.revokeObjectURL(att.value.url); att.value = null }
async function attachFile(f) {
  if (!f) return
  if (!f.type.startsWith('image/')) { if (isJsonFile(f) || isPdfFile(f)) attachDoc(f); return }
  if (f.size > MAX_IMG) { showToast('Картинка больше 15 МБ — возьмите поменьше', null, 'bad'); return }
  imgBusy.value = true
  try { const im = await liveImage(f); attClear(); att.value = { im, url: URL.createObjectURL(im.blob), name: f.name || '' }; nextTick(() => taEl.value?.focus()) }
  catch (err) { showToast(err?.message || 'Не удалось прикрепить картинку', null, 'bad') }
  finally { imgBusy.value = false }
}
const docState = ref(null)          // { name, busy } — файл читается; { name, err } — не вышло: плашка над полем, пока не убрали (тост легко пропустить)
async function attachDoc(f) {
  const pdf = isPdfFile(f) && !isJsonFile(f), name = f.name || (pdf ? 'file.pdf' : 'file.json')
  const fail = (msg) => { showToast(msg, null, 'bad'); docState.value = { name, err: msg } }
  docState.value = null
  if (f.size > (pdf ? MAX_PDF : MAX_JSON)) { fail(pdf ? 'PDF больше 10 МБ — возьмите поменьше' : 'JSON больше 500 КБ — возьмите поменьше'); return }
  if (pdf && !hasKeys.value) { fail('Чтобы прочитать PDF, нужен ключ Gemini в профиле'); return }
  imgBusy.value = true; docState.value = { name, busy: true }
  try {
    const doc = pdf ? pdfDoc(await pdfText(f)) : jsonDoc(await f.text())
    if (!doc.text) throw new Error(pdf ? 'В PDF не нашлось текста' : 'Файл пустой')
    attClear(); docState.value = null; att.value = { doc, name }; nextTick(() => taEl.value?.focus())
    if (doc.cut) showToast(`Файл длинный — Gemini получит первые ${MAX_CHARS.toLocaleString('ru-RU')} знаков из ${doc.chars.toLocaleString('ru-RU')}`, null, 'bad')
  } catch (err) { console.error('[talk] файл не прикрепился', err); fail(err?.message || 'Не удалось прочитать файл') }
  finally { imgBusy.value = false }
}
onBeforeUnmount(attClear)
// Сообщение в чат (13.12.2026, поле ввода как у Claude): можно писать, а не только говорить. Enter — отправить, Shift+Enter — новая строка
// (на телефоне Enter — новая строка). Идёт разговор — текст (и картинка) уходят в Live как реплика ученика; разговора ещё нет — он начинается,
// а написанное уходит первой репликой (queued). Картинку можно вставить из буфера (Ctrl+V) или перетащить на поле
const dict = ref('')          // диктовка: '' | 'connecting' | 'on' | 'send'
const dictWave = ref(Array(200).fill(0))
// модель транскрипции: список — из ключа, выбор запоминается в браузере (общий для диктовки и рации)
const STT_KEY = 'tma.talk.stt'
const sttList = ref([])
const sttPick = ref((() => { try { return localStorage.getItem(STT_KEY) || '' } catch { return '' } })())
const sttCur = computed(() => (sttList.value.includes(sttPick.value) ? sttPick.value : sttList.value[0] || ''))
const sttName = (m) => liveName(m).replace(/^Gemini /, '').replace('transcribe', 'Transcribe')
function setStt(m) { sttPick.value = m; try { localStorage.setItem(STT_KEY, m) } catch { /* приватный режим */ } }
async function pickStt(key) { sttList.value = await sttModels(key); return sttCur.value }
const draft = ref(''), taEl = ref(null), queued = ref(null)          // queued: { t, a } — ждёт соединения
const hasText = computed(() => !!draft.value.trim())
const canSend = computed(() => hasText.value || !!att.value)
const taPh = computed(() => dict.value ? (dict.value === 'on' ? 'Говорите…' : 'Включаю микрофон…') : st.value === 'connecting' ? 'Подключаюсь к Gemini…' : 'Напишите сообщение…')
const tall = ref(false)          // «большое» поле: текст не в одну строку или есть картинка — текст сверху на всю ширину, кнопки рядом снизу (как у Claude). Раз стало большим — таким и остаётся, пока поле не опустеет (иначе от смены ширины прыгало бы туда-сюда)
function grow() {
  const e = taEl.value; if (!e) return
  e.style.height = 'auto'; e.style.height = Math.min(e.scrollHeight, 260) + 'px'
  if (!draft.value) tall.value = false; else if (e.scrollHeight > 48 || draft.value.includes('\n')) tall.value = true
}
watch(tall, () => nextTick(grow))
const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
function onTaKey(e) {
  e.stopPropagation()          // плеер урока слушает клавиши (Enter, пробел, цифры) — в поле они его не трогают
  if (e.key !== 'Enter' || e.shiftKey || e.isComposing || coarse) return
  e.preventDefault(); sendText()
}
const attachable = (x) => x.type.startsWith('image/') || isJsonFile(x) || isPdfFile(x)
function onPaste(e) { const f = [...(e.clipboardData?.files || [])].find(attachable); if (f) { e.preventDefault(); attachFile(f) } }
function onDrop(e) { const f = [...(e.dataTransfer?.files || [])].find(attachable); if (f) attachFile(f) }
// 19.12.2026: Live принимает картинку потоком (кадр видео) и разбирает её с задержкой — текст, отправленный сразу следом, модель успевала
// прочитать раньше кадра и отвечала «ничего не вижу», со второго раза (кадр уже в памяти) — видела. Поэтому текст-подсказка идёт после паузы.
// Один кадр модель могла пропустить (видео для неё — поток, ~1 кадр/с) — шлём тот же кадр три раза с паузой, как поток, и только потом подсказку.
const IMG_REPEAT = [700, 1400], IMG_LAG = 2200
function deliver(t, a) {
  if (!sess) return false
  if (sess.noText) { draft.value = t; showToast('Duplex 1 понимает только голос — для текста и файлов выберите другую модель', null, 'bad'); return false }
  const s = sess, later = (f) => (a?.im ? setTimeout(() => { if (sess === s) f() }, IMG_LAG) : f())          // сессия закрылась за это время — не шлём
  if (a?.im && !sess.sendImage(a.im.data, a.im.mime)) { showToast('Соединение с Gemini закрыто — картинка не ушла', null, 'bad'); return false }
  if (a?.im) {
    s.holdAudio?.(IMG_LAG + 300)          // речь ученика — после подсказки, не между кадром и ней
    IMG_REPEAT.forEach((ms, i) => setTimeout(() => { if (sess === s) { s.sendImage(a.im.data, a.im.mime); lg('send', `кадр ${i + 2} из ${IMG_REPEAT.length + 1}`) } }, ms))          // повторы кадра — как видеопоток
  }
  for (const l of lines.value) if (!l.closed) l.closed = true          // недосказанные реплики (голос, ответ Gemini) не сливаются с написанным
  if (a?.im) {
    const url = URL.createObjectURL(a.im.blob); urls.push(url)
    lines.value.push({ role: 'me', t: '', img: url, closed: true })
    // 19.12.2026: фото само не закрепляется — просто пузырь в чате; закрепить над чатом можно кнопкой на фото (pinPut)
    lg('send', `картинка ушла в Live · ${a.name || 'без имени'} · ${Math.round(a.im.blob.size / 1024)} КБ`)
  }
  if (a?.doc) {          // файл: пузырь-«скрепка», потом подпись ученика; в Live — одним текстом (файл + подпись, без подписи — подсказка по языку)
    lines.value.push({ role: 'me', t: '', file: { name: a.name, kind: a.doc.kind }, closed: true })
    if (t) lines.value.push({ role: 'me', t, closed: true, gt: Date.now() })
    const m = docMsg(a.doc, a.name, t || L.value.file); sess.send(m)
    lg('send', `файл ушёл в Live · ${a.name} · ${m.length.toLocaleString('ru-RU')} знаков${a.doc.cut ? ' (обрезан)' : ''}`)
  } else if (t) { lines.value.push({ role: 'me', t, closed: true, gt: Date.now() }); later(() => { s.send(t); lg('send', t) }) }
  else if (a) { const hint = L.value.image; later(() => { s.send(hint); lg('send', hint) }) }          // одна картинка — подсказка: Gemini смотрит и отвечает голосом
  atEnd.value = true; nextTick(() => toEnd(false))
  return true
}
// Диктовка (микрофон, пока разговора нет): голос → текст в поле ввода; отправляет человек сам
let dictS = null, dictTok = 0, dictTm = 0
function dictStop() { clearInterval(dictTm); dictS?.stop(); dictS = null; dict.value = '' }          // последние слова ещё допишутся
function dictDrop() { dictTok++; dictStop() }          // сообщение ушло — опоздавшие слова в поле не возвращать
async function dictStart() {
  const key = firstKey()
  if (!key) { err.value = 'Нужен ключ Gemini — добавьте его в профиле, раздел «Ключи Gemini»'; return }
  const tok = ++dictTok
  err.value = ''; dict.value = 'connecting'
  const model = await pickStt(key)
  if (tok !== dictTok || !dict.value) return
  dictWave.value = Array(200).fill(0)
  let lvl = 0          // полоски бегут по своему таймеру (каждые 50 мс), а не по кускам звука (раз в 100 мс)
  clearInterval(dictTm)
  dictTm = setInterval(() => { if (!dict.value || tok !== dictTok) return clearInterval(dictTm); dictWave.value = [...dictWave.value.slice(1), lvl] }, 50)
  let said = draft.value.trim(), part = ''
  const put = () => { draft.value = [said, part.trim()].filter(Boolean).join(' '); nextTick(() => { grow(); if (taEl.value) taEl.value.scrollTop = taEl.value.scrollHeight }) }
  dictS = startTranscribe({ key, model, lang: lang.value, extra: reqOf(cfg.value, 'transcribe'), on: {          // язык зашит в тип упражнения (pl / en / es)
    state: (s, info) => {
      if (tok !== dictTok) return
      if (s === 'live' && !info) dict.value = 'on'
      if (s === 'error') { err.value = 'Диктовка: ' + info; dictS = null; dict.value = '' }
      if (s === 'ended' && dict.value !== 'send') { dictS = null; dict.value = '' }
    },
    level: (v) => { if (tok === dictTok) lvl = v },
    interim: (t) => { if (tok !== dictTok) return; part = t; put() },
    final: (t) => { if (tok !== dictTok) return; said = [said, t.trim()].filter(Boolean).join(' '); part = ''; put() },
  } })
}
onBeforeUnmount(dictDrop)
// «отправить» во время записи: дать дописаться последним словам и отправить
function dictSend() {
  const tok = dictTok
  dict.value = 'send'; dictS?.stop(); dictS = null
  setTimeout(() => { if (tok !== dictTok) return; dict.value = ''; sendText() }, 800)
}
function sendText() {
  const t = draft.value.trim(), a = att.value; if ((!t && !a) || !hasKeys.value) return
  dictDrop()
  draft.value = ''; docState.value = null; nextTick(grow)
  if (a) { if (a.url) URL.revokeObjectURL(a.url); att.value = null }
  const pack = a ? (a.doc ? { doc: a.doc, name: a.name } : { im: a.im, name: a.name }) : null
  if (st.value === 'live' && sess) { deliver(t, pack); return }
  const q = queued.value; queued.value = { t: [q?.t, t].filter(Boolean).join('\n'), a: pack || q?.a || null }          // подключаемся / разговора нет — уйдёт, как только соединение откроется
  if (st.value !== 'connecting') start()
}
function flushQueued() { const q = queued.value; if (q && st.value === 'live' && sess) { queued.value = null; deliver(q.t, q.a) } }
function unqueue() {          // не соединились — написанное и картинка возвращаются в поле
  const q = queued.value; if (!q) return
  queued.value = null; draft.value = [q.t, draft.value].filter(Boolean).join('\n'); nextTick(grow)
  if (q.a && !att.value) att.value = q.a.im ? { ...q.a, url: URL.createObjectURL(q.a.im.blob) } : { ...q.a }
}
/** звук с микрофона Live (только пока нажато): в голосовое и в «Оценивать речь» */
function onPcm(pcm, rms) {
  if (evalOn.value) onRec(pcm, rms)
}
const fmtS = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
const CYR = /[Ѐ-ӿ]/
const C = computed(() => tp.ctl[props.step.id] || null)          // общее с подвалом (prefs.js)
// Журнал Live (1.12.2026, отладка): что ушло в модель и что пришло — как у «Ответа по смыслу»; копится в ctl.log, рисует подвал (кнопка «Журнал»)
let logT0 = 0, micT0 = 0
function lg(k, x, same = false) {
  const c = C.value; if (!c?.log) return
  const t = +((Date.now() - logT0) / 1000).toFixed(1), last = c.log.at(-1)
  if (same && last?.k === k) { last.x += x; return }
  c.log.push({ t, k, x: String(x) })
}
const WAVE_N = 24, WAVE_STEP = 7
let aiWarned = null, tr = null, trTok = 0, trFinT = 0, vLine = null, waveTm = 0, waveRaf = 0, waveAt = 0, micOn = false
function mkCtl() {
  tp.ctl[props.step.id] = { pt: 'idle', conn: false, text: '', said: '', draft: '', err: '', stt: '', wave: Array(WAVE_N).fill(0), off: 0,
    mic: micToggle, lv: 0, dur: '0:00', trs: 'off', net: [], log: [] }
}
// бегущие полоски, как в Claude и «Ответе по смыслу»: раз в 70 мс громкость — новой полоской справа
function waveRun(on) {
  clearInterval(waveTm); cancelAnimationFrame(waveRaf); waveTm = waveRaf = 0
  const c = C.value; if (!c) return
  c.off = 0
  if (!on) { c.wave = Array(WAVE_N).fill(0); c.lv = 0; return }
  waveAt = performance.now()
  waveTm = setInterval(() => { c.lv = level.value; c.wave = [...c.wave.slice(1), level.value]; waveAt = performance.now() }, 70)
  const f = (t) => { c.off = Math.min(1, Math.max(0, (t - waveAt) / 70)) * WAVE_STEP; waveRaf = requestAnimationFrame(f) }
  waveRaf = requestAnimationFrame(f)
}
const micOffSnd = () => { if (micOn) { micOn = false; sfxMicOff() } }
const heard = (c) => ((c.said || '') + ' ' + (c.draft || '')).trim()
function micToggle() { const c = C.value; if (!c) return; if (c.pt === 'talk') voiceSend(); else micStart() }
async function micStart() {
  const c = C.value; if (!c || !sess || st.value !== 'live' || c.pt === 'talk') return
  if (vLine) trDone(trTok)          // хвост прошлой реплики ещё дописывался — закрыть
  const key = firstKey(); if (!key) { c.err = 'Нужен ключ Gemini в профиле'; return }
  const tok = ++trTok
  micT0 = Date.now(); lg('mic', `микрофон включён — голос идёт в Live (в очереди голоса Gemini было ${(sess.backlog?.() ?? 0).toFixed(1).replace('.', ',')} с)`)
  sess.talkStart()          // Gemini замолкает сразу (перебить), голос пошёл в Live
  c.err = ''; c.said = ''; c.draft = ''; c.pt = 'talk'; c.conn = true
  sfxMicOn(); micOn = true
  lines.value.push({ role: 'me', t: '', closed: false, draft: true }); vLine = lines.value.at(-1); atEnd.value = true; nextTick(() => toEnd(false))          // облачко «Transcribe Live пишет…» — сразу в чате
  waveRun(true); c.trs = 'connecting'
  const model = await pickStt(key)
  if (tok !== trTok) return
  c.stt = liveName(model)
  tr = startTranscribe({ key, model, lang: lang.value, extra: reqOf(cfg.value, 'transcribe'), on: {
    state: (s, info) => {
      if (tok !== trTok) return
      if (s === 'live' && !info) { c.conn = false; c.trs = 'open'; lg('app', 'Transcribe Live: открыта') }
      if (s === 'error') { lg('err', 'Transcribe Live: ' + info); c.trs = 'error'; c.err = 'Показ расшифровки: ' + info + ' — Gemini вас всё равно слышит'; c.conn = false; if (c.pt !== 'talk') trDone(tok) }
      if (s === 'ended' && c.pt !== 'talk') trDone(tok)
    },
    interim: (t) => { if (tok !== trTok) return; c.draft = t; if (vLine) vLine.t = heard(c) || '…' },
    final: (t) => { if (tok !== trTok) return; lg('heard', t); c.said = (c.said + ' ' + t).trim(); c.draft = ''; if (vLine) { vLine.t = heard(c); clearTimeout(trFinT); trFinT = setTimeout(() => trDone(tok), 350) } },
  } })
}
/** Микрофон ещё раз — договорил: activityEnd → Gemini отвечает на голос; хвост расшифровки дописывается в облачко до 1,5 с */
function voiceSend() {
  const c = C.value; if (!c || c.pt !== 'talk') return
  sess?.talkEnd(); sess?.quiet(false); lg('send', `реплика ушла · говорил ${((Date.now() - micT0) / 1000).toFixed(1).replace('.', ',')} с`)
  c.pt = 'wait'; waveRun(false); level.value = 0; micOffSnd()
  const tok = trTok
  if (tr) { tr.hold(true); tr.flush(); c.trs = 'closing' }
  clearTimeout(trFinT); trFinT = setTimeout(() => trDone(tok), 1500)
}
/** В журнал заходов (Review → «Журнал»): что ученик сказал в разговоре — упражнение без оценки считается пройденным, когда он что-то сказал */
function reportRun() {
  if (props.part !== 'body') return
  const me = lines.value.filter((l) => l.role === 'me').map((l) => l.t).filter((t) => t && t !== '…').join(' · ')
  const sc = liveSec() ? Math.max(1, liveSec()) : 0          // главное в журнале — время на связи (не «до сих пор»): разговор без реплик тоже записываем
  const t = me || (sc ? `разговор с Gemini · ${fmtS(sc)}` : ''); if (t) p?.report?.(t, props.step)          // свой step — чтобы при уходе с экрана журнал записал разговор на него, а не на следующий
}
function trDone(tok) {
  if (tok !== trTok) return
  trTok++; clearTimeout(trFinT)
  const c = C.value, t = tr; tr = null; t?.stop()
  if (c && vLine) { vLine.t = heard(c) || vLine.t || '…'; vLine.draft = false; vLine.closed = true; if (CYR.test(vLine.t)) vLine.warn = 'похоже, по-русски — говорите ' + L.value.how }
  vLine = null; reportRun()
  if (c) { c.said = ''; c.draft = ''; c.conn = false; if (c.trs !== 'error' && c.trs !== 'off') c.trs = 'closed' }
}
/** Gemini ответила не по-польски — один раз за реплику просим по-польски и помечаем пузырь */
function aiGuard() {
  const l = lines.value.at(-1); if (!l || l.role !== 'ai' || aiWarned === l) return
  if (CYR.test(l.t) || (l.t.match(L.value.alien) || []).length >= 2) { aiWarned = l; lg('app', `Gemini ответила не ${L.value.how}` + (cfg.value.guard ? ' — отправили просьбу' : '')); l.warn = `Gemini ответила не ${L.value.how}` + (cfg.value.guard ? ` — попросили ${L.value.how}` : ''); if (cfg.value.guard) sess?.send(cfg.value.guard) }          // просьба вернуться к языку — из JSON экрана (guard)
}
const outLevel = () => sess?.outLevel?.() ?? 0          // громкость голоса Gemini — для персонажа (рация)

// «Оценивать речь»: копится только свой голос (пока Gemini молчит); разговор завершён — вся запись (до последних 7 минут) уходит
// на оценку один раз (Flash Lite) — один вердикт: уровень, ошибки, отчёт
const evalOn = computed(() => tp.eval)
const recA = [], speechSec = ref(0), check = ref(newCheck(true))
function onRec(pcm, rms) {
  recA.push(pcm); if (recA.length > MAX_CHUNKS) recA.shift()
  if (rms > 0.015) speechSec.value += pcm.length / 16000
}
let sentAt = 0
function sendEval() {
  if (!recA.length || (sentAt && speechSec.value === sentAt)) return          // «ошибка», следом «конец» — второй раз не шлём
  if (speechSec.value < MIN_SPEECH) { check.value.st = 'short'; return }
  sentAt = speechSec.value
  const me = lines.value.filter((l) => l.role === 'me').map((l) => l.t).join(' '), them = lines.value.filter((l) => l.role === 'ai').map((l) => l.t).join('\n')
  runCheck(check.value, recA, { transcript: me, context: them, lang: lang.value, prompt: cfg.value.evalPrompt, ask: cfg.value.evalAsk, extra: reqOf(cfg.value, 'eval') })          // промпт и сообщение оценки — из JSON экрана (evalPrompt, evalAsk)
}
function resetEval() { recA.length = 0; speechSec.value = 0; sentAt = 0; check.value = newCheck(true) }
function mute() { muted.value = !muted.value; sess?.mute(muted.value) }
onBeforeUnmount(() => { if (props.part !== 'body') return; reportRun(); trDone(trTok); waveRun(false); sess?.stop(); dropNotes(); clearInterval(clock); clearTimeout(scT); delete tp.busy[props.step.id]; delete tp.ctl[props.step.id] })
const hasKeys = computed(() => ai.keys.length > 0)
const qText = computed(() => (props.step.n ? props.step.n + '. ' : '') + (props.step.text || 'Собеседование на Карту поляка: консул задаёт вопросы — отвечайте по-польски'))
const logOpen = ref(false), logEl = ref(null), jf = ref('all'), jCopied = ref(false)
const LOGK = { app: '= приложение', mic: '🎙 микрофон', send: '→ ушло в Live', heard: 'Transcribe слышит', live: 'Live слышит (её расшифровка)', aud: '🔊 звук/эхо', said: '← Gemini сказала', turn: '← ход окончен', err: '⚠ ошибка' }
const JF = [{ k: 'all', t: 'Всё' }, { k: 'out', t: '→ ушло' }, { k: 'in', t: '← пришло' }, { k: 'err', t: '⚠ ошибки' }]
const jList = computed(() => (C.value?.log ?? []).filter((x) => jf.value === 'all' || (jf.value === 'out' ? x.k === 'mic' || x.k === 'send' || x.k === 'aud' : jf.value === 'in' ? ['heard', 'live', 'said', 'turn', 'aud'].includes(x.k) : x.k === 'err')))
watch(() => C.value?.log?.length, () => nextTick(() => { const e = logEl.value; if (e) e.scrollTop = e.scrollHeight }))
async function jCopy() { const t = (C.value?.log ?? []).map((x) => `${x.t.toFixed(1)} с\t${LOGK[x.k] || x.k}\t${x.x}`).join('\n'); try { await navigator.clipboard.writeText(t); jCopied.value = true; setTimeout(() => { jCopied.value = false }, 1500) } catch { /* */ } }
// «Задание» (1.12.2026, поле notes): список, по номерам которого Gemini просит перевести (числа по-польски, предложения по-русски) —
// ученик открывает его кнопкой и смотрит, что переводить; второго экрана не надо. Моделе не уходит. Пункт — строка; одна строка — режем по «;» и «,»;
// свой номер в начале («12. …», «12) …») сохраняем, иначе нумеруем по порядку
const notesOpen = ref(false), notesDone = ref(new Set())          // чеклист: нажал на пункт — отмечен (зачёркнут), ещё раз — снять; только на время открытого экрана
function noteToggle(i) { const d = new Set(notesDone.value); d.has(i) ? d.delete(i) : d.add(i); notesDone.value = d }
const noteItems = computed(() => notesItems(cfg.value.notes))
// 2.12.2026: список пополняется из чата — выделили слово или фразу в репликах → «＋ В задание»; крестик у пункта убирает его.
// Пишем в notes экрана (в редакторе курса — ed.changed() сохраняет в JSON; у ученика — на время открытого урока)
// где сохранять (3.12.2026): в редакторе курса — ed.changed() (курс сохранится сам); в уроке у преподавателя («Как видит ученик») — прямо в экран курса
// (CourseViewer даёт exCourse: курс и урок); у ученика и в остальных местах список не меняется — кнопок нет
const cr = inject('exCourse', null)
const canNotes = computed(() => editor || !!cr?.canWrite)
let saveQ = Promise.resolve()
function saveNotes() {
  if (editor || !cr?.canWrite || !cr.id || !cr.item) return
  const url = `/courses/${encodeURIComponent(cr.id)}/items/${encodeURIComponent(cr.item)}/steps/${encodeURIComponent(props.step.id)}/notes`
  saveQ = saveQ.then(async () => {          // по очереди: быстрые правки не обгоняют друг друга
    try { const r = await apiRequest(url, { method: 'POST', body: JSON.stringify({ notes: props.step.notes ?? '' }) }); if (!r.ok) throw new Error(String(r.status)) }
    catch { showToast('Не удалось сохранить notes в курс', null, 'bad') }
  })
}
function notesSet(v) {
  // пусто: поле экрана убираем — но если список лежит в настройках курса («{ }» на плитке), экран снова взял бы его оттуда; тогда пишем явную пустую строку
  if (!v && base().notes) { props.step.notes = ''; ed.changed() } else setF('notes', v)
  if (!v) notesOpen.value = false
  saveNotes()
}
function noteDel(i) {
  notesSet(notesRemove(cfg.value.notes, i))
  const d = new Set(); for (const k of notesDone.value) if (k < i) d.add(k); else if (k > i) d.add(k - 1)          // отметки сдвигаются вслед за пунктами
  notesDone.value = d
}
const sel = ref(null)          // выделение в чате: { text, x, y, has } — плавающая кнопка «＋ В задание»
let selRaf = 0
function readSel() {
  const s = getSelection(), b = box.value
  if (!canNotes.value || !s || s.isCollapsed || !s.rangeCount || !b) { sel.value = null; return }
  const r = s.getRangeAt(0), el = r.commonAncestorContainer.nodeType === 1 ? r.commonAncestorContainer : r.commonAncestorContainer.parentElement
  const bub = el?.closest?.('.b')          // только внутри одной реплики
  if (!bub || !b.contains(bub)) { sel.value = null; return }
  const text = noteClean(s.toString()), rc = r.getBoundingClientRect()
  if (!text || !rc.width) { sel.value = null; return }
  sel.value = { text, x: Math.min(Math.max(rc.left + rc.width / 2, 70), innerWidth - 70), y: rc.bottom + 8, has: notesHas(cfg.value.notes, text) }
}
const onSel = () => { cancelAnimationFrame(selRaf); selRaf = requestAnimationFrame(readSel) }
function noteAdd() {
  const x = sel.value; if (!x || x.has) return
  const r = notesAdd(cfg.value.notes, x.text)
  if (r.added) { notesSet(r.notes); showToast('Добавлено в notes') }
  getSelection()?.removeAllRanges(); sel.value = null
}
onMounted(() => { if (props.part !== 'body') return; document.addEventListener('selectionchange', onSel); document.addEventListener('scroll', onSel, true) })
onBeforeUnmount(() => { document.removeEventListener('selectionchange', onSel); document.removeEventListener('scroll', onSel, true); cancelAnimationFrame(selRaf) })
const anyBusy = computed(() => busy.value || !!tp.busy[props.step.id])          // подвал — свой экземпляр: «идёт разговор» — общий флаг
// ⓘ у «Оценивать речь» (24.11.2026): облачко — сколько нейросетей работает и какие: собеседник, текст речи, экзаменатор
const info = ref(false), infoEl = ref(null)
const evalName = computed(() => { const m = C.value?.evm || check.value.rep?.model || getSpeechPick(); return m ? checkName(m) : 'Flash Lite (авто)' })
function infoAway(e) { if (infoEl.value && !infoEl.value.contains(e.target)) info.value = false }
watch(info, (v) => { if (v) document.addEventListener('pointerdown', infoAway, true); else document.removeEventListener('pointerdown', infoAway, true) })
onBeforeUnmount(() => document.removeEventListener('pointerdown', infoAway, true))
// Нейросети в подвале (24.11.2026): кто сейчас работает — соединение открыто / закрыто, запрос ушёл (точки), ответ пришёл.
// st: on — на связи, busy — работает (точки), off — ждёт / закрыто, err — ошибка
watchEffect(() => {
  if (props.part !== 'body') return          // пишет только сам экран — подвал (part="fb") только рисует
  const c = C.value; if (!c) return
  c.live = st.value === 'live'; c.evm = check.value.rep?.model || ''          // подвал — отдельный экземпляр: «идёт ли разговор» берёт отсюда, не из своего st
  const n = [], s = st.value, liveNm = liveName(used.value || pickName.value || 'Live').replace(/^Gemini /, '')
  n.push({ k: 'live', name: 'Live · ' + liveNm, st: s === 'connecting' ? 'busy' : s === 'live' ? (c.pt === 'wait' ? 'busy' : 'on') : 'off',
    txt: s === 'connecting' ? 'подключаюсь' : s === 'live' ? (c.pt === 'talk' ? 'слышит вас' : c.pt === 'wait' ? 'отвечает' : 'соединение открыто') : s === 'ended' ? 'соединение закрыто' : 'не подключена' })
  if (ptt.value) {
    const t = c.trs
    n.push({ k: 'tr', name: c.stt || 'Transcribe Live', st: t === 'connecting' || t === 'closing' ? 'busy' : t === 'open' ? 'on' : t === 'error' ? 'err' : 'off',
      txt: t === 'connecting' ? 'подключаюсь' : t === 'open' ? 'пишет текст' : t === 'closing' ? 'дописывает' : t === 'closed' ? 'закрыта до микрофона' : t === 'error' ? 'оборвалась' : 'ждёт микрофон' })
  }
  if (evalOn.value) {
    const k = check.value
    n.push({ k: 'ev', name: evalName.value, st: k.st === 'sent' ? 'busy' : k.st === 'err' ? 'err' : k.st === 'done' ? 'on' : 'off',
      txt: k.st === 'sent' ? 'запрос ушёл, оценивает' : k.st === 'err' ? 'ошибка оценки' : k.st === 'done' ? `≈ ${k.rep.level}${k.rep.plus ? '+' : ''}` : k.st === 'short' ? 'мало речи' : 'оценит после разговора' })
  }
  c.net = n
})
// подвал рации: строка ввода — пока идёт разговор; растёт по тексту, Enter — отправить, Shift+Enter — новая строка

// Новый вид разговора (6.12.2026, как голосовой режим Claude) — у вариантов без рации (talk, en_talk, es_talk):
// управление внизу одной панелью, эквалайзер голоса, все настройки — в попапе (шестерёнка). Рация живёт по-старому: шапка и подвал.
const newUi = computed(() => !ptt.value)
const pop = ref(false), dockEl = ref(null), dockAnchor = ref(null), dockHost = ref(null)
// «Продолжить» (прежняя синяя кнопка футера) видна только когда разговор закончен (st === 'ended', ошибка тоже сюда): до начала и пока идёт — скрыта.
// Футер помечается data-talk-hide, остальное — в CSS. Атрибут, а не класс: класс футера Vue перезаписывает при смене результата
const footEl = computed(() => dockHost.value?.closest('.foot') || null)
watch([st, footEl], ([v, f], [, o]) => { if (o && o !== f) delete o.dataset.talkHide; if (!f) return; if (v === 'ended') delete f.dataset.talkHide; else f.dataset.talkHide = '1' }, { flush: 'post' })
onBeforeUnmount(() => { if (props.part === 'body') delete footEl.value?.dataset.talkHide })          // футер живёт дольше экрана — следующему упражнению кнопка нужна
// панель управления — в футере урока (.foot .fb, слева от «Продолжить»); в футере своего плеера (.lp), а не любого на странице — в редакторе их несколько.
// Футера нет (правка, особый показ) — панель остаётся в самом экране, прилипает к низу
onMounted(() => { if (props.part !== 'body') return; nextTick(() => { dockHost.value = dockAnchor.value?.closest('.lp')?.querySelector('.foot .fb') || null }) })
// фото над чатом (6.12.2026): карточка — absolute относительно плеера (.lp), а не sticky внутри прокручиваемого .body — при прокрутке не дёргается; место — под шапкой, по центру колонки
const pinPos = ref({ top: '8px', left: '50%' })
let pinRo = null
function placePin() { const b = dockAnchor.value?.closest('.lp')?.querySelector('.body'); if (b) pinPos.value = { top: b.offsetTop + 8 + 'px', left: b.offsetLeft + b.clientWidth / 2 + 'px' } }
onMounted(() => { if (props.part !== 'body') return; nextTick(() => { placePin(); const b = dockAnchor.value?.closest('.lp')?.querySelector('.body'); if (b && window.ResizeObserver) { pinRo = new ResizeObserver(placePin); pinRo.observe(b) } }) })
onBeforeUnmount(() => pinRo?.disconnect())
watch(pinLine, (v) => { if (v) nextTick(placePin) })
function popAway(e) { if (dockEl.value && !dockEl.value.contains(e.target)) pop.value = false }
function popKey(e) { if (e.key === 'Escape') pop.value = false }
const popOff = () => { document.removeEventListener('pointerdown', popAway, true); document.removeEventListener('keydown', popKey) }
watch(pop, (v) => { if (v) { document.addEventListener('pointerdown', popAway, true); document.addEventListener('keydown', popKey) } else { popOff(); info.value = false } })
onBeforeUnmount(popOff)
// Эквалайзер: полоски двигаем прямо в DOM (без реактивности — 30 кадров в секунду не перерисовывают весь экран).
// Громче говорит ученик — тёмные полоски, громче Gemini — акцентные; пауза — еле заметная «дорожка»; микрофон выключен — ровная серая; подключение — бегущая волна
const EQ_N = 21
const eqEl = ref(null), eqWho = ref('')
const eqV = new Array(EQ_N).fill(0.08)
let eqRaf = 0, eqPh = 0, eqLast = 0, eqAmp = 0
const eqRM = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
function eqPaint() { const k = eqEl.value?.children; if (!k) return; for (let i = 0; i < EQ_N && i < k.length; i++) k[i].style.transform = `scaleY(${eqV[i].toFixed(3)})` }
function eqTick(ts) {
  eqRaf = requestAnimationFrame(eqTick)
  if (ts - eqLast < 32 || !eqEl.value) return
  const dt = Math.min(0.1, (ts - eqLast) / 1000); eqLast = ts
  const live = st.value === 'live', conn = st.value === 'connecting'
  const mine = live && !muted.value ? Math.min(1, level.value * 1.8) : 0, theirs = live ? Math.min(1, outLevel() * 1.3) : 0
  const who = theirs > mine && theirs > 0.05 ? 'ai' : mine > 0.05 ? 'me' : ''
  if (who !== eqWho.value) eqWho.value = who
  eqAmp += (Math.max(mine, theirs) - eqAmp) * 0.4
  eqPh += dt * (conn ? 6 : 7.5)
  for (let i = 0; i < EQ_N; i++) {
    const env = Math.pow(Math.sin(Math.PI * (i + 0.5) / EQ_N), 0.7)          // к краям ниже, в середине выше
    const wob = eqRM ? 0.7 : 0.55 + 0.45 * Math.sin(eqPh + i * 0.8) * Math.cos(eqPh * 0.63 - i * 0.43)
    const rest = conn ? 0.16 + 0.34 * Math.max(0, Math.sin(eqPh * 0.9 - i * 0.42)) : muted.value ? 0.05 : 0.07
    const target = Math.min(1, Math.max(rest, rest + eqAmp * env * (0.5 + wob)))
    eqV[i] += (target - eqV[i]) * 0.45
  }
  eqPaint()
}
onMounted(() => {
  if (props.part !== 'body') return
  if (p?.mini) { for (let i = 0; i < EQ_N; i++) eqV[i] = 0.12 + 0.55 * Math.pow(Math.sin(Math.PI * (i + 0.5) / EQ_N), 0.7) * (0.5 + 0.5 * Math.abs(Math.sin(i * 1.7))); nextTick(eqPaint); return }          // миниатюра в меню: одна «застывшая» волна
  eqRaf = requestAnimationFrame(eqTick)
})
onBeforeUnmount(() => cancelAnimationFrame(eqRaf))
</script>

<template>
  <template v-if="part === 'body'">
    <!-- 24.11.2026: у ученика заголовок «Поговорите с Gemini голосом» и описание не показываем — экран выше, микрофон ближе.
         Во всех вариантах разговора, и у собеседования (вопрос консул задаёт сам, в чате). В правке — остаются (их можно поменять) -->
    <ExHead v-if="p.edit" :step="step" :def="J.head" />
    <ExText v-if="p.edit" v-model="step.text" tag="p" class="tk" ph="Собеседование на Карту поляка: консул задаёт вопросы — отвечайте по-польски" multi>{{ step.text || 'Собеседование на Карту поляка: консул задаёт вопросы — отвечайте по-польски' }}</ExText>
    <!-- 24.11.2026: вверху — одна маленькая строка, всегда одинаковая: текст экрана (вопрос или задание; ★ — обязательный).
         Голос, PL и «Оценивать речь» — в подвале -->
    <p v-if="!p.edit" class="tq" :title="qText">{{ qText }}</p>

    <template v-if="p.edit">
      <label class="tl">Роль Gemini <small>видит только ИИ · пусто — консул на Карту поляка</small></label>
      <textarea class="tp" :value="step.prompt || ''" :placeholder="defPrompt" rows="6" spellcheck="false" @pointerdown.stop @keydown.stop @input="setF('prompt', $event.target.value)" />
      <div class="trow" @pointerdown.stop>
        <label>Голос <select :value="voice" @change="setF('voice', $event.target.value === 'Kore' ? '' : $event.target.value)"><option v-if="!known" :value="voice">{{ voice }}</option><optgroup v-for="g in groups" :key="g.label" :label="g.label"><option v-for="v in g.items" :key="v[0]" :value="v[0]">{{ vName(v) }}</option></optgroup></select></label>
        <label>Модель <select :value="lessonModel" @change="setF('model', $event.target.value)"><option value="">авто{{ models[0] ? ' · ' + liveName(models[0]) : '' }}</option><option v-for="m in models" :key="m" :value="m">{{ liveName(m) }}{{ think(m) ? ' — думает дольше' : '' }}</option></select></label>
      </div>
      <p class="tn">Речь уходит в модель сырым звуком (без распознавания браузером), язык закреплён. Разговор идёт ключами Gemini из профиля того, кто открыл урок (Live API, без лимита запросов). Лучше в наушниках. Все настройки модели (замок языка, первая реплика, пауза, температура, шумодав) — в JSON экрана, кнопка «{ }».</p>
    </template>

    <div v-else class="tv" :class="[st, { nu: newUi, mn: !!p?.mini }]" @pointerdown.stop>
      <div v-if="!newUi" class="thd" :class="{ live: st === 'live' || st === 'connecting' }">          <!-- 1.12.2026: персонаж и микрофон — одна шапка, чат листается под ней -->
        <TalkAvatar :state="st" :out="outLevel" :inp="muted ? 0 : level" :idle="!!p?.mini || (!!p?.idle && st !== 'live' && st !== 'connecting')" />
        <div class="tc">
          <button v-if="st !== 'live' && st !== 'connecting'" type="button" class="go" :disabled="!hasKeys" @click="start"><img v-if="icon" :src="icon" alt="" />{{ st === 'ended' ? 'Поговорить ещё раз' : 'Начать разговор' }}</button>
          <div v-else-if="ptt" class="pt" :class="C?.pt">          <!-- рация: большой микрофон под персонажем (вернули 24.11.2026 — внизу неудобно). Нажал — говоришь, нажал ещё раз — Gemini отвечает -->
            <button type="button" class="pr" @click="stop">Завершить</button>
            <button type="button" class="pb" :style="{ '--l': C?.lv || 0 }" :disabled="st !== 'live'" :aria-label="C?.pt === 'talk' ? 'Отправить реплику' : 'Нажмите и говорите'" @click="micToggle">
              <svg v-if="C?.pt === 'talk'" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5M5.5 11.5L12 5l6.5 6.5" /></svg>
              <svg v-else viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" /></svg>
            </button>
            <span class="pi">{{ st === 'live' ? sec : '' }}</span>
            <p class="pc"><b>{{ st === 'connecting' ? 'Подключаюсь к Gemini…' : C?.pt === 'talk' ? 'Говорите' : C?.pt === 'wait' ? 'Gemini отвечает' : 'Нажмите и говорите' }}</b>
              <small>{{ st === 'connecting' ? '' : C?.pt === 'talk' ? 'нажмите ещё раз — реплика уйдёт в Gemini' : C?.pt === 'wait' ? 'нажмите — перебить и сказать своё' : 'нажмите ещё раз — Gemini ответит' }}<template v-if="note"> · {{ note }}</template></small>
              <small v-if="C?.err" class="fme">{{ C.err }}</small></p>
          </div>
        </div>
      </div>
      <SpeechVerdict v-if="!newUi && evalOn && (st === 'live' || st === 'ended')" :check="check" :waiting="st === 'live' ? 'оценю, когда завершите разговор' : 'мало речи для оценки'" />
      <p v-if="!hasKeys" class="er">Нужен ключ Gemini — добавьте его в профиле, раздел «Ключи Gemini».</p>
      <p v-if="err" class="er">{{ err }}</p>
      <div v-if="newUi && pinLine" class="pin" :style="pinPos" @pointerdown.stop><div class="pinc" :class="{ big: pinBig }"><img :src="pinLine.img" alt="Фото, отправленное Gemini" @click="pinBig = !pinBig" /><button type="button" class="pinx" aria-label="Открепить фото — вернуть в чат" title="Открепить — фото вернётся в чат" @click="pinOff"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 3.5h6M10 3.5v5.2L7 12.5h10l-3-3.8V3.5M12 12.5v8" /></svg></button></div></div>
      <div v-if="lines.length" class="txw">
        <div ref="box" class="tx" :class="{ sc: scrolling }" @scroll.passive="onScroll">
          <template v-for="(l, i) in lines" :key="i"><div v-if="!l.pin" class="b" :data-pick="l.draft ? null : ''" :class="[l.role, { dr: l.draft, pic: l.img, fl: l.file, bigpic: l.img && newUi, ok: grades[i]?.ok === true, bad: grades[i]?.ok === false }]"><img v-if="l.img" class="bimg" :src="l.img" alt="Картинка, отправленная Gemini" /><button v-if="l.img && newUi" type="button" class="rpin" aria-label="Прикрепить фото над чатом" title="Прикрепить над чатом" @click="pinPut(l)"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 3.5h6M10 3.5v5.2L7 12.5h10l-3-3.8V3.5M12 12.5v8" /></svg></button><span v-if="l.file" class="bfile" :title="l.file.name"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3.5h7l4 4V20a.5.5 0 0 1-.5.5h-10a.5.5 0 0 1-.5-.5V4a.5.5 0 0 1 .5-.5z" /><path d="M14 3.5V8h4" /></svg><b>{{ l.file.name }}</b><em>{{ l.file.kind === 'pdf' ? 'PDF' : 'JSON' }}</em></span><small v-if="l.draft" class="bl">{{ C?.stt || 'Transcribe Live' }} пишет…</small><template v-if="grades[i]?.ok === false && grades[i].fix"><template v-for="(w, k) in dif(l.t, grades[i].fix).said" :key="k"><span data-word><template v-for="(q, m) in w" :key="m"><span :class="{ gx: q.d, gm: q.m }">{{ q.t }}</span></template></span>{{ ' ' }}</template></template><template v-else-if="l.t && !l.draft"><span v-for="(w, k) in l.t.split(/(\s+)/)" :key="k" data-word>{{ w }}</span></template><template v-else>{{ l.t || (l.draft ? '…' : '') }}</template><i v-if="grades[i]?.ok === true" class="gok" title="Верно" aria-label="верно">✓</i><i v-if="gSpin(grades[i], l)" class="gsp" title="Gemini проверяет реплику" aria-label="проверяется"></i><small v-if="grades[i]?.ok === false && grades[i].fix" class="gf"><b>✓</b><template v-for="(w, k) in dif(l.t, grades[i].fix).fix" :key="k"><span data-word><template v-for="(q, m) in w" :key="m"><span :class="{ gd: q.d }">{{ q.t }}</span></template></span>{{ ' ' }}</template></small><small v-if="l.warn" class="bw">⚠ {{ l.warn }}</small></div></template>
        </div>
        <button v-if="!atEnd" type="button" class="tdn" aria-label="Вниз, к новым репликам" @click="toEnd()"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg></button>
      </div>
      <Teleport to="body">          <!-- выделили слово в чате — рядом кнопка: добавить в «Задание» (2.12.2026) -->
        <button v-if="sel" type="button" class="nta" :class="{ has: sel.has }" :style="{ left: sel.x + 'px', top: sel.y + 'px' }" :disabled="sel.has" @mousedown.prevent @pointerdown.stop @click="noteAdd">{{ sel.has ? '✓ Уже в notes' : '＋ В notes' }}</button>
      </Teleport>
      <!-- 6.12.2026, редизайн «как голосовой режим Claude» (варианты без рации): всё управление — внизу одной панелью:
           фото · микрофон · эквалайзер голоса · настройки (попап) · завершить. Настройки (модель, голос, проверка, оценка) — в попапе -->
      <span v-if="newUi" ref="dockAnchor" class="dka" aria-hidden="true" />
      <Teleport v-if="newUi" :to="dockHost || 'body'" :disabled="!dockHost">
      <div ref="dockEl" class="dockw" :class="{ inf: !!dockHost }">
        <!-- 13.12.2026: поле ввода — один в один как у Claude: «таблетка» с одной строкой («+» · текст · микрофон · ⌄ · волна), картинка ложится в поле превью;
             под ним мелкая подпись слева и модель справа. Идёт разговор: микрофон — выключить звук, волна — завершить, в поле — эквалайзер и время.
             Разговора нет: микрофон и волна его начинают; написанное (и картинка) тоже начинают его первой репликой -->
        <div class="dkx">
        <div class="dock" :class="[st, { mu: muted, big: tall || !!att || !!docState || !!dict }]" @click.self="taEl?.focus()" @dragover.prevent @drop.prevent="onDrop">
          <div v-if="docState && !att" class="att"><div class="ath doc" :class="{ bad: docState.err }"><span class="adc"><i v-if="docState.busy" class="adsp" /><svg v-else viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3.5h7l4 4V20a.5.5 0 0 1-.5.5h-10a.5.5 0 0 1-.5-.5V4a.5.5 0 0 1 .5-.5z" /><path d="M14 3.5V8h4" /></svg><span><b>{{ docState.name }}</b><small>{{ docState.busy ? 'Читаю файл… PDF может занять до минуты' : docState.err }}</small></span></span><button v-if="!docState.busy" type="button" class="atx" aria-label="Убрать" title="Убрать" @click="docState = null"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 6.5l11 11M17.5 6.5l-11 11" /></svg></button></div></div>
          <div v-if="att" class="att"><div class="ath" :class="{ doc: !att.im }"><img v-if="att.im" :src="att.url" alt="Прикреплённая картинка" /><span v-else class="adc"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3.5h7l4 4V20a.5.5 0 0 1-.5.5h-10a.5.5 0 0 1-.5-.5V4a.5.5 0 0 1 .5-.5z" /><path d="M14 3.5V8h4" /></svg><span><b>{{ att.name }}</b><small>{{ att.doc.kind === 'pdf' ? 'PDF' : 'JSON' }} · {{ att.doc.chars.toLocaleString('ru-RU') }} зн.{{ att.doc.cut ? ' · обрежем' : '' }}</small></span></span><button type="button" class="atx" aria-label="Убрать вложение" title="Убрать вложение" @click="attClear"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 6.5l11 11M17.5 6.5l-11 11" /></svg></button></div></div>
          <!-- 27.12.2026: «Оценивать речь» — в самом поле ввода; после разговора поле раздвигается под отчёт с графиками -->
          <div v-if="evalOn" class="dev"><SpeechVerdict :check="check" :waiting="st === 'ended' ? 'мало речи для оценки' : 'оценю, когда завершите разговор'" /></div>
          <div class="drow" @click.self="taEl?.focus()">
            <button type="button" class="dk pl" :disabled="imgBusy" aria-label="Прикрепить файл" title="Прикрепить картинку, PDF или JSON — Gemini увидит или прочитает и ответит" @click="pickImage"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg></button>
            <input ref="fileEl" type="file" accept="image/*,application/pdf,.pdf,application/json,.json" class="fi" tabindex="-1" aria-hidden="true" @change="onImage" />
            <textarea ref="taEl" v-model="draft" :readonly="!!dict" class="dta" rows="1" :placeholder="taPh" aria-label="Сообщение Gemini" spellcheck="false" enterkeyhint="send" @input="grow" @keydown="onTaKey" @keyup.stop @paste="onPaste" />
            <div v-if="st === 'live' || st === 'connecting'" ref="eqEl" class="eq" :class="[eqWho, { cn: st === 'connecting' }]" role="img" :aria-label="st === 'connecting' ? 'Подключаюсь к Gemini' : muted ? 'Микрофон выключен' : 'Эквалайзер голоса'"><i v-for="k in EQ_N" :key="k" /></div>
            <span v-if="st === 'live'" class="dt">{{ sec }}</span>
            <template v-if="dict">
<div class="dw" role="img" aria-label="Идёт запись"><i v-for="(v, k) in dictWave" :key="k" :style="{ height: 2 + v * 18 + 'px' }" /></div>
<button type="button" class="dk stp" :disabled="dict === 'send'" aria-label="Остановить диктовку" title="Остановить — текст останется в поле" @click="dictStop"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2" /></svg></button>
<button type="button" class="dk snd act" :disabled="dict === 'send'" aria-label="Отправить" title="Отправить сразу" @click="dictSend"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5M5.5 11.5L12 5l6.5 6.5" /></svg></button>
</template>
<template v-else>
<button type="button" class="dk mc" :class="{ on: muted }" :disabled="st === 'connecting' || (st !== 'live' && !hasKeys)" :aria-label="st === 'live' ? (muted ? 'Включить микрофон' : 'Выключить микрофон') : dict ? 'Остановить диктовку' : 'Диктовать'" :title="st === 'live' ? (muted ? 'Включить микрофон' : 'Выключить микрофон') : dict ? 'Остановить диктовку' : 'Диктовать — текст появится в поле'" @click="st === 'live' ? mute() : dict ? dictStop() : dictStart()"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" /><path v-if="st === 'live' && muted" d="M4 4l16 16" /></svg></button>
            <button v-if="canSend" type="button" class="dk snd" :disabled="!hasKeys" aria-label="Отправить" title="Отправить (Enter)" @click="sendText"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 4v7a4 4 0 0 1-4 4H4M9 10l-5 5 5 5" /></svg></button>
            <button type="button" class="dk wv act" :disabled="st === 'idle' || st === 'ended' ? !hasKeys : false" :aria-label="st === 'live' || st === 'connecting' ? 'Завершить разговор' : 'Начать разговор'" :title="st === 'live' || st === 'connecting' ? 'Завершить разговор' : 'Голосовой режим — разговор с Gemini'" @click="st === 'live' || st === 'connecting' ? stop() : start()"><svg viewBox="0 0 24 24" aria-hidden="true"><rect v-if="st === 'live' || st === 'connecting'" x="4" y="4" width="16" height="16" rx="2.5" style="fill: currentColor; stroke: none" /><path v-else d="M4 10v4M8 7v10M12 4v16M16 8v8M20 11v2" /></svg></button>
</template>
          </div>
        </div>
        <div class="dnote">
          <span class="dn1">{{ st === 'ended' ? 'Разговор завершён. ' : '' }}Gemini — это ИИ и может ошибаться. Пожалуйста, перепроверяйте ответы.</span>
          <span class="dn2"><button type="button" class="chev mdl" :class="{ on: pop }" aria-label="Нейросеть и настройки" :aria-expanded="pop" title="Нейросеть, голос, транскрипция, проверка" @click="pop = !pop"><b>{{ pickName || 'Настройки' }}</b> {{ vSel }}</button></span>
        </div>
          <div v-if="pop" class="pop" role="dialog" aria-label="Настройки разговора" @wheel.stop>
            <div v-if="st === 'live'" class="pmic" title="Громкость вашего микрофона"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" /></svg><div class="pbar"><i :style="{ width: (muted ? 0 : Math.min(100, level * 180)) + '%' }" /></div></div>
            <div v-if="st === 'live'" class="phd" style="margin-top:0">Настройки разговора</div>
            <label v-if="models.length" class="po" :class="{ off: tp.busy[step.id] }" :title="editor ? 'Модель разговора — пишется в экран (model в JSON)' : 'Модель разговора — из урока; выбор здесь — только на этот раз'"><span><b>Модель</b></span>
              <select :value="pick || lessonModel" :disabled="tp.busy[step.id]" aria-label="Модель" @change="onModel($event.target.value)"><option value="">авто · {{ liveName(models[0]) }}{{ !editor && !lessonModel ? ' · из урока' : '' }}</option><option v-if="lessonModel && !models.includes(lessonModel)" :value="lessonModel">{{ liveName(lessonModel) }} · из урока</option><option v-for="m in models" :key="m" :value="m">{{ liveName(m) }}{{ !editor && m === lessonModel ? ' · из урока' : '' }}{{ think(m) ? ' — думает дольше, отвечает с паузой' : '' }}</option></select></label>
            <label class="po" :class="{ off: anyBusy }" :title="editor ? 'Голос Gemini — пишется в экран (voice в JSON)' : 'Голос Gemini — из урока; выбор здесь — только на этот раз'"><span><b>Голос</b></span>
              <select :value="vSel" :disabled="anyBusy" aria-label="Голос" @change="onVoice($event.target.value)">
                <option v-if="!known && fitVoice(curModel, voice) === voice" :value="voice">{{ voice }} · из урока</option>
                <optgroup v-for="g in groups" :key="g.label" :label="g.label"><option v-for="v in g.items" :key="v[0]" :value="v[0]">{{ vName(v) }}{{ !editor && v[0] === voice ? ' · из урока' : '' }}</option></optgroup></select></label>
            <label v-if="sttList.length" class="po" :class="{ off: !!dict }" title="Модель транскрипции (диктовка и рация)"><span><b>Транскрипция</b></span>
              <select :value="sttCur" :disabled="!!dict" aria-label="Модель транскрипции" @change="setStt($event.target.value)"><option v-for="m in sttList" :key="m" :value="m">{{ sttName(m) }}</option></select></label>
            <button v-if="noteItems.length" type="button" class="po btn" :aria-expanded="notesOpen" @click="notesOpen = !notesOpen; pop = false"><span><b>Notes</b><small>{{ notesDone.size ? notesDone.size + ' из ' + noteItems.length + ' отмечено' : 'список для перевода' }}</small></span><em class="cnt">{{ noteItems.length }}</em></button>
            <label v-if="gradeEnabled" class="po"><span><b>Подсвечивать ошибки</b><small>реплики краснеют или зеленеют, под красной — верный вариант</small></span><input type="checkbox" class="swt" :checked="tp.grade" @change="setGrade($event.target.checked)" /></label>
            <label class="po" :class="{ off: anyBusy }"><span><b>Оценивать речь</b><small>уровень A1–C2 и разбор ошибок<button type="button" class="evi" :class="{ on: info }" aria-label="Как это работает" title="Как это работает" @click.prevent.stop="info = !info">i</button></small></span><input type="checkbox" class="swt" :checked="evalOn" :disabled="anyBusy" @change="setEval($event.target.checked)" /></label>
            <div v-if="info" class="pinf">
              <b>Здесь работают две нейросети</b>
              <span class="evr"><i>🗣</i><span><b>Собеседник — Gemini Live</b> · {{ pickName }}<br />Слышит ваш голос сырым звуком (с произношением) и отвечает голосом. Текст вашей речи в чате пишет тоже она.</span></span>
              <span class="evr"><i>📊</i><span><b>Экзаменатор — {{ evalName }}</b> · отдельная модель, включается этим переключателем<br />После разговора один раз переслушивает всю запись (до 7 минут) и расшифровку: уровень A1–C2, понятность, словарь, грамматика, связность, беглость, произношение, ошибки. Меньше {{ MIN_SPEECH }} с речи — не оценивает.</span></span>
              <small>Как оценивать — промпт evalPrompt в JSON экрана («{ }»)</small>
            </div>
            <div v-if="C?.net?.length" class="net pnet" aria-live="polite"><span v-for="x in C.net" :key="x.k" class="nt" :class="x.st" :title="x.name + ' — ' + x.txt"><i class="nd" /><b>{{ x.name }}</b> {{ x.txt }}<em v-if="x.st === 'busy'" class="dd"><i>.</i><i>.</i><i>.</i></em></span>
              <button v-if="C?.log?.length" type="button" class="jb" :class="{ on: logOpen }" title="Журнал Live: что ушло в модель и что она ответила" @click="logOpen = !logOpen">Журнал · {{ C.log.length }}</button></div>
          </div>
        </div>
      </div>
      </Teleport>
      <template v-if="newUi">
        <Teleport v-if="noteItems.length" to="body">          <!-- справа поверх страницы, как журнал: экран не двигается (1.12.2026) -->
          <aside v-if="notesOpen" class="ntp" @pointerdown.stop @wheel.stop>
          <div class="nth"><b>Notes</b><small>{{ notesDone.size }} из {{ noteItems.length }}</small><button v-if="notesDone.size" type="button" class="ntr" title="Снять все отметки" @click="notesDone = new Set()">Сбросить</button><button type="button" aria-label="Закрыть" @click="notesOpen = false">✕</button></div>
          <ol class="ntl"><li v-for="(x, i) in noteItems" :key="i" role="checkbox" tabindex="0" :aria-checked="notesDone.has(i)" :class="{ done: notesDone.has(i) }" @click="noteToggle(i)" @keydown.enter.prevent="noteToggle(i)" @keydown.space.prevent="noteToggle(i)"><b>{{ x.n }}</b><span>{{ x.t }}</span><button v-if="canNotes" type="button" class="ntx" :aria-label="'Убрать из notes: ' + x.t" title="Убрать из notes" @click.stop="noteDel(i)" @keydown.stop>✕</button></li></ol>
          </aside>
        </Teleport>
    <Teleport to="body">
      <aside v-if="logOpen && C?.log" class="jl" @pointerdown.stop @wheel.stop>
        <div class="jlh"><b>Журнал Live</b><small>{{ liveName(used || 'Live') }}</small><button type="button" class="jc" @click="jCopy">{{ jCopied ? 'Скопировано' : 'Копировать' }}</button><button type="button" class="jx" aria-label="Закрыть" @click="logOpen = false">✕</button></div>
        <div class="jlf"><button v-for="f in JF" :key="f.k" type="button" :class="{ on: jf === f.k }" @click="jf = f.k">{{ f.t }}</button></div>
        <ol ref="logEl" class="jll"><li v-if="!jList.length" class="j0">пока пусто</li><li v-for="(x, i) in jList" :key="i" :class="'j-' + x.k"><span class="jt">{{ x.t.toFixed(1).replace('.', ',') }} с</span><b>{{ LOGK[x.k] || x.k }}</b><span class="jx2">{{ x.x }}</span></li></ol>
      </aside>
    </Teleport>
      </template>
    </div>
  </template>
  <!-- подвал (21.11.2026): модель — «таблеткой» слева от «Продолжить»; пока идёт разговор — не меняется (голос — вверху) -->
  <!-- подвал (24.11.2026): модель и статусы нейросетей (соединение открыто / закрыто, запрос ушёл) — слева от «Продолжить» -->
  <div v-else-if="part === 'fb' && !p.edit && !newUi" class="tf" @pointerdown.stop>
    <div class="tfl">
      <div class="tpl">          <!-- голос, PL, «Оценивать речь» (были вверху экрана); пока идёт разговор — не меняются -->
        <label v-if="models.length" class="pill" :class="{ off: tp.busy[step.id] }" :title="editor ? 'Модель разговора — пишется в экран (model в JSON)' : 'Модель разговора — из урока; выбор здесь — только на этот раз'">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l2.2 5.8L20 11l-5.8 2.2L12 19l-2.2-5.8L4 11l5.8-2.2z" /></svg><span class="pv">{{ pickName }}</span>
        <select :value="pick || lessonModel" :disabled="tp.busy[step.id]" aria-label="Модель" @change="onModel($event.target.value)"><option value="">авто · {{ liveName(models[0]) }}{{ !editor && !lessonModel ? ' · из урока' : '' }}</option><option v-if="lessonModel && !models.includes(lessonModel)" :value="lessonModel">{{ liveName(lessonModel) }} · из урока</option><option v-for="m in models" :key="m" :value="m">{{ liveName(m) }}{{ !editor && m === lessonModel ? ' · из урока' : '' }}{{ think(m) ? ' — думает дольше, отвечает с паузой' : '' }}</option></select></label>
        <label v-if="gradeEnabled" class="ev" title="Реплики краснеют или зеленеют по ответу Gemini; под красной — правильный вариант"><input type="checkbox" class="sw" :checked="tp.grade" @change="setGrade($event.target.checked)" />✍️ Подсвечивать ошибки</label>
        <span ref="infoEl" class="evw"><label class="ev" :class="{ off: anyBusy }"><input type="checkbox" class="sw" :checked="evalOn" :disabled="anyBusy" @change="setEval($event.target.checked)" />📊 Оценивать речь</label>
          <button type="button" class="evi" :class="{ on: info }" aria-label="Как это работает" title="Как это работает" @click="info = !info">i</button>
          <span v-if="info" class="evp" role="dialog">
            <b>Здесь работают {{ ptt ? 'три' : 'две' }} нейросети</b>
            <span class="evr"><i>🗣</i><span><b>Собеседник — Gemini Live</b> · {{ pickName }}<br />Слышит ваш голос сырым звуком (с произношением) и отвечает голосом.{{ ptt ? '' : ' Текст вашей речи в чате пишет тоже она.' }}</span></span>
            <span v-if="ptt" class="evr"><i>✍️</i><span><b>Текст вашей речи — Gemini Transcribe Live</b><br />Только показывает внизу и в чате, что услышано. Собеседнику не передаётся — он слушает сам звук.</span></span>
            <span class="evr"><i>📊</i><span><b>Экзаменатор — {{ evalName }}</b> · отдельная модель, включается этим переключателем<br />После разговора один раз переслушивает всю запись (до 7 минут) и расшифровку: уровень A1–C2, понятность, словарь, грамматика, связность, беглость, произношение, ошибки. Реплики собеседника — только контекст. Меньше {{ MIN_SPEECH }} с речи — не оценивает; чем короче запись, тем ниже уверенность.</span></span>
            <small>Как оценивать — промпт evalPrompt в JSON экрана («{ }»)</small>
          </span></span>
        <button v-if="noteItems.length" type="button" class="ntb" :class="{ on: notesOpen }" :aria-expanded="notesOpen" @click="notesOpen = !notesOpen">📋 Notes · {{ noteItems.length }}<i aria-hidden="true">{{ notesOpen ? '▴' : '▾' }}</i></button>
        <Teleport v-if="noteItems.length" to="body">          <!-- справа поверх страницы, как журнал: экран не двигается (1.12.2026) -->
          <aside v-if="notesOpen" class="ntp" @pointerdown.stop @wheel.stop>
          <div class="nth"><b>Notes</b><small>{{ notesDone.size }} из {{ noteItems.length }}</small><button v-if="notesDone.size" type="button" class="ntr" title="Снять все отметки" @click="notesDone = new Set()">Сбросить</button><button type="button" aria-label="Закрыть" @click="notesOpen = false">✕</button></div>
          <ol class="ntl"><li v-for="(x, i) in noteItems" :key="i" role="checkbox" tabindex="0" :aria-checked="notesDone.has(i)" :class="{ done: notesDone.has(i) }" @click="noteToggle(i)" @keydown.enter.prevent="noteToggle(i)" @keydown.space.prevent="noteToggle(i)"><b>{{ x.n }}</b><span>{{ x.t }}</span><button v-if="canNotes" type="button" class="ntx" :aria-label="'Убрать из notes: ' + x.t" title="Убрать из notes" @click.stop="noteDel(i)" @keydown.stop>✕</button></li></ol>
          </aside>
        </Teleport>
        <span v-if="ptt" class="lk" :title="`Язык зашит в тип упражнения: ${L.ru} — и распознавание (Transcribe Live), и ответ Gemini. Поменять нельзя`"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>{{ L.code }}</span>
        <label class="pill" :class="{ off: anyBusy }" :title="editor ? 'Голос Gemini — пишется в экран (voice в JSON)' : 'Голос Gemini — из урока; выбор здесь — только на этот раз'">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10v4M8 7v10M12 4v16M16 8v8M20 11v2" /></svg><span class="pv">{{ vShort }}</span>
          <select :value="vSel" :disabled="anyBusy" aria-label="Голос" @change="onVoice($event.target.value)">
            <option v-if="!known && fitVoice(curModel, voice) === voice" :value="voice">{{ voice }} · из урока</option>
            <optgroup v-for="g in groups" :key="g.label" :label="g.label"><option v-for="v in g.items" :key="v[0]" :value="v[0]">{{ vName(v) }}{{ !editor && v[0] === voice ? ' · из урока' : '' }}</option></optgroup></select></label>
      </div>
      <div v-if="C?.net?.length" class="net" aria-live="polite"><span v-for="x in C.net" :key="x.k" class="nt" :class="x.st" :title="x.name + ' — ' + x.txt"><i class="nd" /><b>{{ x.name }}</b> {{ x.txt }}<em v-if="x.st === 'busy'" class="dd"><i>.</i><i>.</i><i>.</i></em></span>
        <button v-if="C?.log?.length" type="button" class="jb" :class="{ on: logOpen }" title="Журнал Live: что ушло в модель и что она ответила" @click="logOpen = !logOpen">Журнал · {{ C.log.length }}</button></div>
    </div>
    <Teleport to="body">
      <aside v-if="logOpen && C?.log" class="jl" @pointerdown.stop @wheel.stop>
        <div class="jlh"><b>Журнал Live</b><small>{{ liveName(used || 'Live') }}</small><button type="button" class="jc" @click="jCopy">{{ jCopied ? 'Скопировано' : 'Копировать' }}</button><button type="button" class="jx" aria-label="Закрыть" @click="logOpen = false">✕</button></div>
        <div class="jlf"><button v-for="f in JF" :key="f.k" type="button" :class="{ on: jf === f.k }" @click="jf = f.k">{{ f.t }}</button></div>
        <ol ref="logEl" class="jll"><li v-if="!jList.length" class="j0">пока пусто</li><li v-for="(x, i) in jList" :key="i" :class="'j-' + x.k"><span class="jt">{{ x.t.toFixed(1).replace('.', ',') }} с</span><b>{{ LOGK[x.k] || x.k }}</b><span class="jx2">{{ x.x }}</span></li></ol>
      </aside>
    </Teleport>
  </div>
</template>

<style scoped>
.tk { margin: 0 0 10px; font-size: 15px; font-weight: 600; line-height: 1.45; color: var(--text) }
.tl { display: block; margin: 4px 0 4px; font-size: 12px; font-weight: 800; color: var(--hint) } .tl small { font-weight: 600; margin-left: 4px }
.tp { width: 100%; box-sizing: border-box; padding: 8px 10px; border: 1px solid var(--border); border-radius: 10px; background: var(--card); color: var(--text); font: 12.5px/1.45 var(--font); resize: vertical }
.trow { display: flex; flex-wrap: wrap; gap: 10px; margin: 8px 0 4px } .trow label { display: flex; align-items: center; gap: 6px; font-size: 12px; font-weight: 700; color: var(--hint) }
.trow select { max-width: 190px; height: 30px; padding: 0 6px; border: 1px solid var(--border); border-radius: 8px; background: var(--card); color: var(--text); font: inherit; font-size: 12px }
.tn { margin: 4px 0 0; font-size: 11.5px; font-weight: 600; color: var(--hint) }
.tv { display: grid; gap: 10px }
.ev { display: flex; align-items: center; gap: 8px; font-size: 12px; font-weight: 700; color: var(--text); cursor: pointer }
.tq { margin: -4px 0 10px; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; text-align: center; font-size: 15px; font-weight: 800; line-height: 1.35; color: var(--text) } .tqs { margin-right: 4px; color: #e5484d }          /* строка вопроса вверху */
.tpl { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 8px }          /* подвал: модель, голос, PL, «Оценивать речь» */
.ev.off { opacity: .5; cursor: default }
.evw { position: relative; display: inline-flex; align-items: center; gap: 6px }
.evi { width: 20px; height: 20px; padding: 0; border: 1.5px solid #b9c6dc; border-radius: 50%; background: var(--card); color: #6b7a99; font: italic 800 12px/1 Georgia, serif; cursor: pointer } .evi:hover, .evi.on { border-color: #2f6fe0; color: #2f6fe0 }
.evp { position: absolute; left: 0; bottom: calc(100% + 8px); z-index: 20; display: grid; gap: 9px; width: min(360px, 86vw); padding: 12px 14px; border: 1px solid var(--border); border-radius: 14px; background: var(--card); box-shadow: 0 8px 28px rgba(0, 0, 0, .16); font-size: 12.5px; font-weight: 600; line-height: 1.45; color: var(--text); text-align: left; animation: evp .15s ease-out }
.evp::before { content: ''; position: absolute; left: 22px; bottom: -6px; width: 10px; height: 10px; background: var(--card); border-right: 1px solid var(--border); border-bottom: 1px solid var(--border); transform: rotate(45deg) }          /* облачко — над подвалом */
.evp > b { font-size: 13.5px } .evr { display: grid; grid-template-columns: 20px 1fr; gap: 6px } .evr i { font-style: normal } .evr b { font-weight: 800 } .evp small { color: var(--hint); font-size: 11.5px }
@keyframes evp { from { opacity: 0; transform: translateY(4px) } } @media (prefers-reduced-motion: reduce) { .evp { animation: none } }
/* «таблетки» (21.11.2026): голос — вверху, модель — в подвале */
.tf { display: flex; align-items: center; gap: 12px; min-width: 0 }
.tfl { display: flex; flex-direction: column; align-items: flex-start; gap: 4px; min-width: 0 }
.tfl .nt { max-width: 100%; overflow: hidden; text-overflow: ellipsis }
.net { display: flex; flex-wrap: wrap; gap: 2px 12px; padding: 0 4px; font-size: 12px; font-weight: 600; line-height: 1.3; color: #8f8f8f }
.nt { display: inline-flex; align-items: center; gap: 5px; white-space: nowrap } .nt b { color: #3a3a3a; font-weight: 700 }
.nd { width: 7px; height: 7px; border-radius: 50%; background: #c4c4c4; flex: none }
.nt.on .nd { background: #2bb34a; box-shadow: 0 0 0 3px rgba(43, 179, 74, .16) } .nt.busy .nd { background: #1a73e8; animation: ndp 1s ease-in-out infinite } .nt.err .nd { background: #d93025 } .nt.err { color: #b3261e }
.dd i { font-style: normal; animation: ddb 1.2s infinite } .dd i:nth-child(2) { animation-delay: .2s } .dd i:nth-child(3) { animation-delay: .4s }
@keyframes ndp { 50% { opacity: .35 } } @keyframes ddb { 0%, 100% { opacity: .2 } 40% { opacity: 1 } }
@media (prefers-reduced-motion: reduce) { .nt.busy .nd, .dd i { animation: none } }          /* в одну строку: таблетка — по ширине своей надписи */
.pill { position: relative; flex: 0 1 auto; display: inline-flex; align-items: center; min-width: 0; height: 30px; padding: 0 22px 0 9px; border: 1px solid #d6e4fb; border-radius: 15px; background: #f3f7ff; color: #2f6fe0; cursor: pointer }
.pill::after { content: ''; position: absolute; right: 10px; top: 11px; width: 5px; height: 5px; border-right: 2px solid currentColor; border-bottom: 2px solid currentColor; transform: rotate(45deg); pointer-events: none }
.pill svg { flex: none; width: 13px; height: 13px; margin-right: 4px; fill: none; stroke: currentColor; stroke-width: 2.4; stroke-linecap: round; stroke-linejoin: round }
.pill .pv { min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; font-size: 12px; font-weight: 800 }
.pill select { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; border: 0; font-size: 16px; cursor: pointer }          /* список — прозрачный поверх таблетки: ширина не зависит от длинных пунктов */
.pill:focus-within { box-shadow: 0 0 0 2px rgba(47, 111, 224, .35) } .pill.off { opacity: .5; cursor: default } .pill.off select { cursor: default }
.tc { display: flex; align-items: center; gap: 10px; min-height: 64px; padding: 10px 12px; border-radius: 16px; background: var(--surface) }
.go { flex: 1; display: flex; align-items: center; justify-content: center; gap: 10px; height: 48px; border: 0; border-radius: 14px; background: linear-gradient(90deg, #4b8df8, #a35cf0); color: #fff; font: inherit; font-size: 16px; font-weight: 800; cursor: pointer }
.go img { width: 22px; height: 22px; background: #fff; border-radius: 6px; padding: 2px } .go:disabled { opacity: .45; cursor: not-allowed }
.orb { --l: 0; flex: none; display: grid; place-items: center; width: 44px; height: 44px; border-radius: 50%; background: #4b8df8; color: #fff; box-shadow: 0 0 0 calc(var(--l) * 14px) rgba(75, 141, 248, .25); transition: box-shadow .08s }
.connecting .orb { background: #9bbcf5; animation: pl 1s ease-in-out infinite } @keyframes pl { 50% { opacity: .5 } }
.orb svg { width: 22px; height: 22px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round }
.ts { flex: 1; min-width: 0; display: flex; flex-direction: column } .ts b { font-size: 14px } .ts small { font-size: 12px; color: var(--hint); font-variant-numeric: tabular-nums }
.sm { flex: none; height: 34px; padding: 0 12px; border: 0; border-radius: 10px; background: var(--card); color: var(--text); font: inherit; font-size: 13px; font-weight: 700; cursor: pointer } .sm.on { background: #fff4d6 } .sm.red { color: var(--red-d) }
.er { margin: 0; font-size: 13px; font-weight: 700; color: var(--red-d) }
.txw { position: relative; display: flex; flex-direction: column }
.thd { position: sticky; top: 0; z-index: 3; display: grid; gap: 10px; background: var(--card); box-shadow: 0 -12px 0 var(--card) }          /* персонаж и микрофон остаются сверху, пока чат листается под ними */
.thd.live :deep(.ava) { width: 104px; height: 104px }          /* в разговоре персонаж меньше — чату больше места */          /* микрофон остаётся сверху, пока чат листается под ним */
/* картинка в разговор (5.12.2026): кнопка в шапке и пузырь с картинкой */
.sm.im { display: grid; place-items: center; width: 34px; padding: 0 } .sm.im:disabled { opacity: .5; cursor: default } .sm.im svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round }
.fi { display: none }
.b.pic { padding: 4px } .bimg { display: block; max-width: min(260px, 100%); max-height: 240px; border-radius: 11px; object-fit: contain }
/* pl-talk / en-talk / es-talk (6.12.2026): картинка крупнее — до 460 px в ширину и 440 px в высоту (сжатая до 1024 px, так что чёткая) */
.b.bigpic { width: min(460px, 82%); max-width: 82% } .b.bigpic .bimg { width: 100%; max-width: 100%; max-height: 440px }
/* рация (21.11.2026) */
/* рация: большой микрофон под персонажем — как было (76 px) */
.tc:has(.pt) { padding: 12px 10px } .pt { flex: 1; display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr); align-items: center; gap: 8px 10px }
.pr { justify-self: start; height: 34px; padding: 0 12px; border: 1px solid #f1c7c7; border-radius: 17px; background: var(--card); color: #c0392b; font: inherit; font-size: 12.5px; font-weight: 800; cursor: pointer }
.pi { justify-self: end; font-size: 12px; font-weight: 700; color: var(--hint); font-variant-numeric: tabular-nums }
.pb { --l: 0; width: 76px; height: 76px; display: grid; place-items: center; border: 0; border-radius: 50%; background: linear-gradient(135deg, #4b8df8, #a35cf0); color: #fff; box-shadow: 0 6px 18px rgba(91, 108, 240, .35); cursor: pointer; transition: background .2s, box-shadow .15s; touch-action: manipulation }
.pb svg { width: 30px; height: 30px; fill: none; stroke: currentColor; stroke-width: 2.3; stroke-linecap: round; stroke-linejoin: round } .pb:disabled { opacity: .5; cursor: default }
.pt.talk .pb { background: #e5484d; box-shadow: 0 0 0 calc(6px + var(--l) * 14px) rgba(229, 72, 77, .18), 0 0 0 calc(14px + var(--l) * 24px) rgba(229, 72, 77, .07) }
.pt.wait .pb { background: #eef1f6; color: #6b7a99; box-shadow: none }
.pc { grid-column: 1 / -1; margin: 0; text-align: center; font-size: 14px } .pc small { display: block; font-size: 12px; font-weight: 700; color: var(--hint) } .pt.talk .pc b { color: #c0392b; font-variant-numeric: tabular-nums }
.pc .fme { color: #b3261e; font-weight: 600 }
.b.dr { background: #f2fbe9; border: 1.5px dashed #9ad07a; color: #4f7a3c } .bl { display: block; font-size: 10.5px; font-weight: 800; letter-spacing: .3px; text-transform: uppercase; color: #5aa33a }
.bw { display: block; margin-top: 3px; font-size: 11.5px; font-weight: 800; color: #c0392b }
.lk { display: inline-flex; align-items: center; gap: 4px; height: 26px; padding: 0 9px; border-radius: 13px; background: #fff1f1; color: #c0392b; font-size: 11.5px; font-weight: 900 } .lk svg { width: 12px; height: 12px; fill: none; stroke: currentColor; stroke-width: 2.6; stroke-linecap: round }
.tx { display: flex; flex-direction: column; gap: 5px; padding: 14px 6px 4px 2px }          /* без своей прокрутки */
:global(.embedded) .tx { max-height: max(340px, 52vh); overflow-y: auto; overscroll-behavior: contain; -webkit-mask-image: linear-gradient(to bottom, transparent 0, #000 18px); mask-image: linear-gradient(to bottom, transparent 0, #000 18px); scrollbar-width: thin }          /* в редакторе страница не прокручивается — чат со своей прокруткой */
.tx:hover, .tx.sc { scrollbar-color: rgba(0, 0, 0, .28) transparent }          /* полоска — только пока мышь над чатом или его крутят */
.tx::-webkit-scrollbar { width: 6px } .tx::-webkit-scrollbar-track { background: transparent } .tx::-webkit-scrollbar-thumb { border-radius: 3px; background: transparent }
.tx:hover::-webkit-scrollbar-thumb, .tx.sc::-webkit-scrollbar-thumb { background: rgba(0, 0, 0, .28) }
.tdn { position: sticky; bottom: 10px; align-self: flex-end; margin: -38px 10px 0 0; z-index: 2; width: 38px; height: 38px; display: grid; place-items: center; border: 0; border-radius: 50%; background: var(--card); color: var(--hint); box-shadow: 0 2px 8px rgba(0, 0, 0, .18); cursor: pointer; animation: tdn .18s ease-out }
.tdn svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 2.4; stroke-linecap: round; stroke-linejoin: round } .tdn:hover { color: var(--text) }
@keyframes tdn { from { opacity: 0; transform: scale(.8) } } @media (prefers-reduced-motion: reduce) { .tdn { animation: none } }
.b { max-width: 82%; padding: 7px 11px; border-radius: 14px; font-size: 14px; line-height: 1.4; white-space: pre-wrap }
.b { user-select: text; -webkit-user-select: text; cursor: text }          /* плеер (.lp) запрещает выделение — в репликах чата оно нужно: слова в «Задание» (3.12.2026) */
.b.ai { align-self: flex-start; background: #f6f7f8; border-bottom-left-radius: 4px }          /* ответ ИИ — еле заметная светло-серая подложка */
.b.me { align-self: flex-end; background: #eef8e6; border-bottom-right-radius: 4px }          /* мягкий зелёный (был насыщенный --green-l) */
/* подсветка (вариант B, 4.12.2026): бабл остаётся обычным; цвет — только на ошибках, эталон — строкой под репликой */
.gx { color: #c0392b; text-decoration: line-through; text-decoration-thickness: 1.5px }
.gm { text-decoration: underline wavy #e08a00; text-decoration-thickness: 1.5px; text-underline-offset: 3px }
.gok { margin-left: 6px; font-style: normal; font-size: 12px; font-weight: 800; color: #3f8a24 }
.gf { display: block; margin-top: 5px; padding-top: 5px; border-top: 1px solid rgba(63, 138, 36, .15); font-size: 12.5px; font-weight: 500; color: #4a5a40 } .gf b { margin-right: 5px; color: #3f8a24 }
.gd { background: rgba(63, 138, 36, .14); color: #2f6d1a; border-radius: 3px; padding: 0 1px; font-weight: 800 }
.gsp { display: inline-block; width: 11px; height: 11px; margin-left: 7px; vertical-align: -1px; border: 2px solid #9ad07a; border-top-color: transparent; border-radius: 50%; animation: gspin .8s linear infinite }
@keyframes gspin { to { transform: rotate(360deg) } }
/* «Задание» (1.12.2026): список по номерам — над разговором */
.ntb { flex: none; display: inline-flex; align-items: center; gap: 6px; height: 30px; padding: 0 12px; border: 1px solid var(--border); border-radius: 15px; background: var(--card); color: var(--text); font: inherit; font-size: 13px; font-weight: 800; cursor: pointer } .ntb i { font-style: normal; font-size: 11px; color: var(--hint) } .ntb:hover, .ntb.on { background: var(--surface) }
.ntp { position: fixed; z-index: 55; top: 72px; right: 12px; bottom: 16px; display: flex; flex-direction: column; width: min(300px, calc(100vw - 24px)); border: 1px solid var(--border); border-radius: 16px; background: var(--card); box-shadow: 0 10px 28px rgba(0, 0, 0, .18); animation: ntp .15s ease-out }
@keyframes ntp { from { opacity: 0; transform: translateX(8px) } } @media (prefers-reduced-motion: reduce) { .ntp { animation: none } }
.nth { display: flex; align-items: baseline; gap: 8px; padding: 12px 14px 6px } .nth b { font-size: 15px } .nth small { flex: 1; font-size: 12px; font-weight: 800; color: var(--hint) }
.nth .ntr { width: auto; padding: 0 9px; font-size: 11.5px; font-weight: 800 } .nth button { align-self: center; width: 26px; height: 26px; padding: 0; border: 0; border-radius: 8px; background: var(--surface); color: var(--hint); font: inherit; cursor: pointer } .nth button:hover { color: var(--text) }
.ntl { flex: 1; min-height: 0; margin: 0; padding: 4px 8px 10px; overflow-y: auto; list-style: none; overscroll-behavior: contain }
.ntl li { display: grid; grid-template-columns: 40px 1fr; align-items: baseline; gap: 8px; padding: 6px 8px; border-radius: 8px; font-size: 17px; line-height: 1.4; color: var(--text) } .ntl li:nth-child(odd) { background: var(--surface) }
.ntl li { cursor: pointer; user-select: none } .ntl li:hover { background: var(--border) } .ntl li.done { opacity: .45 } .ntl li.done span { text-decoration: line-through } .ntl li.done b::after { content: ' ✓'; color: var(--green, #2bb34a) }
.ntl li b { white-space: nowrap; text-align: right; font-size: 14px; font-weight: 900; color: var(--blue, #2f6fe0); font-variant-numeric: tabular-nums } .ntl li span { overflow-wrap: anywhere }
.ntl li { grid-template-columns: 40px 1fr 24px } .ntx { align-self: center; width: 24px; height: 24px; padding: 0; border: 0; border-radius: 6px; background: none; color: var(--hint); font: inherit; font-size: 12px; cursor: pointer; opacity: .55 } .ntl li:hover .ntx, .ntx:focus-visible { opacity: 1 } .ntx:hover { background: var(--card); color: var(--red-d, #c0392b) }
.nta { position: fixed; z-index: 70; transform: translateX(-50%); height: 32px; padding: 0 14px; border: 0; border-radius: 16px; background: #2f6fe0; color: #fff; font: inherit; font-size: 13px; font-weight: 800; white-space: nowrap; box-shadow: 0 4px 14px rgba(0, 0, 0, .25); cursor: pointer; animation: ntp .12s ease-out } .nta.has { background: #6b7a99; cursor: default }
@media (max-width: 760px) { .ntp { top: auto; left: 12px; right: 12px; bottom: 12px; width: auto; max-height: 46vh } }
/* журнал Live (1.12.2026): тёмная колонка справа, как у «Ответа по смыслу» */
.jb { padding: 0 4px; border: 0; background: none; font: inherit; font-weight: 600; color: #8f8f8f; cursor: pointer } .jb:hover, .jb.on { color: #3a3a3a; text-decoration: underline }
.jl { position: fixed; z-index: 60; top: 0; right: 0; bottom: 0; display: flex; flex-direction: column; width: min(380px, 100vw); background: #12151a; color: #d7dce4; box-shadow: -8px 0 28px rgba(0, 0, 0, .28); font: 12px/1.45 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace }
.jlh { display: flex; align-items: center; gap: 8px; padding: 12px 12px 8px } .jlh b { font-size: 14px; color: #fff } .jlh small { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: #ff6b6b; font-weight: 700 }
.jc, .jx { padding: 4px 9px; border: 0; border-radius: 8px; background: #232831; color: #d7dce4; font: inherit; font-weight: 700; cursor: pointer } .jc:hover, .jx:hover { background: #2f3541 }
.jlf { display: flex; gap: 4px; padding: 0 12px 8px } .jlf button { padding: 3px 9px; border: 0; border-radius: 7px; background: none; color: #8d96a6; font: inherit; font-weight: 700; cursor: pointer } .jlf button.on { background: #232831; color: #fff }
.jll { flex: 1; min-height: 0; margin: 0; padding: 0 12px 12px; overflow-y: auto; list-style: none; overscroll-behavior: contain }
.jll li { display: grid; grid-template-columns: 52px 1fr; gap: 2px 10px; padding: 8px 0; border-top: 1px solid #232831 } .jll li b { color: #9fb4d6; font-size: 11px } .jll .jt { grid-row: span 2; color: #6f7888; font-size: 11px }
.jll .jx2 { grid-column: 2; white-space: pre-wrap; overflow-wrap: anywhere; color: #e6eaf0 }
.jll .j-said b { color: #7fd99a } .jll .j-send b, .jll .j-mic b { color: #f0c36a } .jll .j-err b, .jll .j-err .jx2 { color: #ff7b72 } .jll .j-app b { color: #8d96a6 } .jll .j0 { display: block; color: #6f7888; border: 0 }

/* ───────── новый вид разговора (6.12.2026): как голосовой режим Claude — минимализм, всё управление внизу ───────── */
.tv.nu { flex: 1 0 auto; display: flex; flex-direction: column; gap: 10px }
@media (min-width: 700px) { :global(.lp:not(.embedded) .body.x-talk:has(.tv.nu)) { max-width: none; margin: 0; padding-left: max(24px, calc(50% - 384px)); padding-right: max(24px, calc(50% - 384px)) } }          /* компьютер: колонка чата 768 px (48rem) по центру, как у Claude (6.12.2026, уточнено 13.12.2026) */
.tv.nu .txw { flex: 1 }
.tv.nu .tx { gap: 24px; padding: 8px 2px 18px }
.tv.nu .b { max-width: 100%; font-size: 15px; line-height: 1.5 }
.tv.nu .b.ai { padding: 0 2px; border-radius: 0; background: transparent; font-family: ui-serif, 'Iowan Old Style', Georgia, 'Times New Roman', serif; font-size: 17px; line-height: 1.65 }          /* ответ Gemini — просто текст, как у Claude */
.tv.nu .b.me { max-width: 80%; padding: 10px 16px; border-radius: 20px; background: var(--surface); font-size: 15.5px; line-height: 1.55 }
.tv.nu .b.me.pic { padding: 4px } .tv.nu .bimg { border-radius: 14px }
.dockw { position: sticky; bottom: 8px; z-index: 4; margin-top: auto; display: flex; flex-direction: column; align-items: flex-end; gap: 8px; --acc: #7c6cf2; --acc2: #4f8cff }          /* 6.12.2026: акцент — сине-фиолетовый (Gemini), был рыжий */
.dka { display: none }
.dockw.inf { position: static; margin: 0 auto; width: 100%; max-width: 768px }          /* панель в футере урока — по центру страницы */
:global(.foot:has(.dockw)) { flex-wrap: nowrap; justify-content: center }          /* 6.12.2026: «Продолжить» — справа от панели, в одной строке */
:global(.lp .foot:has(.dockw)), :global(.lp:has(.dockw) .foot) { border: 0 !important; box-shadow: none !important; outline: 0 !important }
:global(.lp .foot:has(.dockw))::before, :global(.lp .foot:has(.dockw))::after { border: 0 !important; box-shadow: none !important; background: none !important }
:global(.lp .body.x-talk:has(.tv.nu)) { border: 0 !important; box-shadow: none !important }          /* 13.12.2026: линии над полем ввода нет вообще, как у Claude — любая граница футера и низа страницы */
:global(.foot .fb:has(.dockw)) { flex: 1 1 0; min-width: 0; font-size: 14px; grid-template-columns: minmax(0, 1fr) }
:global(.foot:has(.dockw) .go:not(.ghost)) { flex: 0 0 auto; align-self: flex-end; margin: 0 0 28px }          /* «Продолжить» — по центру самого поля, а не футера: 28 px — подпись под полем (замерено по скриншоту 19.12.2026: при 24 кнопка была на 4 px ниже центра поля; поле 54 px, кнопка 54 px) */          /* «Продолжить» — как была, синяя; справа от панели */
@media (min-width: 1400px) { :global(.lp:not(.embedded) .foot:has(.dockw)) { position: relative } :global(.lp:not(.embedded) .foot:has(.dockw) .go:not(.ghost)) { position: absolute; right: 24px; bottom: 45px; margin: 0 } }          /* широкий экран: панель строго по центру, «Продолжить» — отдельно у правого края и панель не двигает */
:global(.foot[data-talk-hide] .go:not(.ghost)) { display: none }          /* до разговора и пока он идёт — кнопки нет */
.dkx { position: relative; align-self: stretch; min-width: 0 }
.dock { display: flex; flex-direction: column; min-width: 0; padding: 6px 8px 6px 10px; border: 1px solid var(--border); border-radius: 18px; background: var(--card); box-shadow: 0 2px 12px rgba(20, 20, 19, .06); cursor: text; transition: border-color .15s, box-shadow .15s }          /* поле как у Claude: «таблетка» ≈ 54 px в одну строку, при росте текста — скругление держится */
.dock:focus-within { border-color: var(--border); box-shadow: 0 4px 18px rgba(20, 20, 19, .09) }          /* без цветной обводки при фокусе */
.drow { display: flex; align-items: flex-end; gap: 2px; min-width: 0; cursor: text }          /* кнопки прижаты к низу — когда текст растёт, они не уезжают */
.dta { flex: 1; min-width: 0; box-sizing: border-box; height: 40px; min-height: 40px; max-height: 260px; margin: 0; padding: 8px 10px 8px 6px; border: 0; outline: 0; resize: none; background: transparent; color: var(--text); font: 16px/24px var(--font); overflow-y: auto; overscroll-behavior: contain; scrollbar-width: thin }          /* 16 px — iOS не приближает экран при фокусе; растёт до 200 px (grow) */
.dta::placeholder { color: var(--hint) }
.dk { flex: none; display: grid; place-items: center; width: 40px; height: 40px; padding: 0; border: 0; border-radius: 50%; background: transparent; color: var(--text); cursor: pointer; transition: background .15s, color .15s; touch-action: manipulation }
.dk svg { width: 22px; height: 22px; fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round }
.dk:hover:not(:disabled), .dk.on { background: var(--surface) } .dk:disabled { opacity: .4; cursor: default }
.dk.on:not(.act) { color: var(--acc) }
.dk.stp { background: var(--surface) } .dk.stp svg { fill: currentColor }
.dta[readonly] { font-style: italic; color: var(--hint) }
.dw { order: 1; flex: 1; min-width: 0; height: 40px; display: flex; align-items: center; justify-content: flex-end; gap: 3px; overflow: hidden }
/* диктовка как у Claude: серый курсив сверху (3 строки), снизу волна и две квадратные кнопки — стоп и отправить */
.dock .dta[readonly] { font-style: italic; color: var(--hint); max-height: 5.6em; overflow-y: auto }
.dock .drow > .dw ~ .dk { width: 36px; height: 36px; margin: 2px; border-radius: 10px }
.dock .drow > .dw ~ .dk.snd { background: #c6613f; color: #fff }
.dock .drow > .dw ~ .dk.stp { width: 44px; height: 44px; margin: 0 2px; border-radius: 12px } .dock .drow > .dw ~ .dk.stp svg { width: 30px; height: 30px }
.dock .drow > .dk.wv.act, .dock .drow > .dk.wv.act:hover:not(:disabled) { background: transparent; color: var(--text) } .dock .drow > .dk.wv.act:hover:not(:disabled) { background: var(--surface) }
.dock.live .drow > .dk.wv.act, .dock.connecting .drow > .dk.wv.act, .dock.live .drow > .dk.wv.act:hover:not(:disabled), .dock.connecting .drow > .dk.wv.act:hover:not(:disabled) { border-radius: 10px; background: #c6613f; color: #fff }
/* голосовой режим в цветах Claude: терракотовый перелив по эквалайзеру и кнопке */
.dock .eq i { animation: clsh 1.8s ease-in-out infinite }
.dock .eq i:nth-child(7n+1) { animation-delay: -1.56s }
.dock .eq i:nth-child(7n+2) { animation-delay: -1.30s }
.dock .eq i:nth-child(7n+3) { animation-delay: -1.04s }
.dock .eq i:nth-child(7n+4) { animation-delay: -0.78s }
.dock .eq i:nth-child(7n+5) { animation-delay: -0.52s }
.dock .eq i:nth-child(7n+6) { animation-delay: -0.26s }
@keyframes clsh { 0%, 100% { background-color: #c6613f } 50% { background-color: #eeb39a } }
.dock.live .drow > .dk.wv.act, .dock.connecting .drow > .dk.wv.act, .dock.live .drow > .dk.wv.act:hover:not(:disabled), .dock.connecting .drow > .dk.wv.act:hover:not(:disabled) { background: linear-gradient(110deg, #c6613f, #e8977a, #c6613f) 0 0 / 250% 100%; animation: clbg 2.4s linear infinite }
@keyframes clbg { to { background-position: -250% 0 } }
@media (prefers-reduced-motion: reduce) { .dock .eq i, .dock .drow > .dk.wv.act { animation: none !important } .dock .eq i { background-color: #c6613f } }
/* низкое поле в одну строку, пропорции как у Claude: около 46 px */
.dock:not(.big) { padding-top: 4px; padding-bottom: 4px }
.dock:not(.big) .dta { height: 36px; min-height: 36px; padding-top: 6px; padding-bottom: 6px }
.dock:not(.big) .drow > .dk { width: 36px; height: 36px; margin-top: 0; margin-bottom: 0 }
.dock:not(.big) .drow > .eq { height: 36px } .dock:not(.big) .drow > .dt { line-height: 36px }
.mdl { border: 0; border-radius: 8px; background: transparent; padding: 4px 8px; font: inherit; font-size: 14px; font-weight: 400; color: var(--hint); white-space: nowrap; cursor: pointer } .mdl b { font-weight: 600; color: var(--text) } .mdl:hover, .mdl.on { background: var(--surface) }
.dw i { flex: none; width: 2px; border-radius: 2px; background: var(--hint) }
.dk.chev { width: 26px; margin-left: -8px; color: var(--hint) } .dk.chev svg { width: 18px; height: 18px }
.dk.act, .dk.act:hover:not(:disabled) { width: 36px; height: 36px; margin: 2px; background: linear-gradient(135deg, var(--acc2), var(--acc)); color: #fff }          /* отправить и «разговор идёт» — акцентный кружок, как у Claude */
.dk.act svg { width: 20px; height: 20px }
/* порядок кнопок (как у Claude): пусто — «+» · текст · микрофон ⌄ · волна; есть текст — «+» · текст · волна · микрофон ⌄ · ↵ (отправить — просто стрелка, без кружка) */
.drow > .pl { order: 1 } .drow > .dta { order: 2 } .drow > .eq { order: 3 } .drow > .dt { order: 4 } .drow > .wv.lead { order: 5 } .drow > .mc { order: 6 } .drow > .chev { order: 7 } .drow > .snd { order: 8 } .drow > .wv { order: 9 } .drow > .wv.lead { order: 5 }
/* большое поле: сверху текст на всю ширину (до 260 px), под ним ряд кнопок — «+» слева, остальное справа */
.dock.big .drow { flex-wrap: wrap } .dock.big .dta { flex: 0 0 100%; order: 0; padding: 8px 12px 6px } .dock.big .pl { margin-right: auto }
.drow > .stp { order: 7 } .dock.big .drow > .pl:has(~ .dw) { margin-right: 6px }
.att { padding: 8px 6px 4px }
.ath { position: relative; display: inline-block; line-height: 0 } .ath img { display: block; width: 150px; height: 150px; object-fit: contain; background: var(--card); border: 1px solid var(--border); border-radius: 14px }          /* целиком, без обрезки — как у Claude */
.ath.doc { display: flex; align-items: center; max-width: min(300px, 100%); padding: 10px 16px 10px 12px; line-height: 1.25; background: var(--card); border: 1px solid var(--border); border-radius: 14px }
.adc { display: flex; align-items: center; gap: 10px; min-width: 0 } .adc > span { min-width: 0 } .adc svg { flex: none; width: 26px; height: 26px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; opacity: .75 }
.adc b { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 14px; font-weight: 700 } .adc small { display: block; font-size: 12px; opacity: .65 }
.adsp { flex: none; width: 22px; height: 22px; border: 3px solid var(--border); border-top-color: var(--text); border-radius: 50%; animation: gspin .8s linear infinite } .ath.bad { border-color: #e8a0a0 } .ath.bad .adc small { white-space: normal; color: #c0392b; opacity: 1 }
.bfile { display: inline-flex; align-items: center; gap: 8px; max-width: 100%; vertical-align: middle } .bfile svg { flex: none; width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round }
.bfile b { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 700 } .bfile em { flex: none; font-style: normal; font-size: 11px; font-weight: 800; opacity: .7 }
.atx { position: absolute; top: -7px; right: -7px; opacity: 0; transition: opacity .12s; display: grid; place-items: center; width: 22px; height: 22px; padding: 0; border: 0; border-radius: 50%; background: var(--text); color: var(--card); cursor: pointer; box-shadow: 0 1px 4px rgba(0, 0, 0, .3) } .atx svg { width: 12px; height: 12px; fill: none; stroke: currentColor; stroke-width: 2.4; stroke-linecap: round }
.ath:hover .atx, .atx:focus-visible { opacity: 1 } @media (hover: none) { .atx { opacity: 1 } }          /* крестик — при наведении (на телефоне всегда) */
.eq { flex: none; width: 105px; height: 40px; overflow: hidden; display: flex; align-items: center; justify-content: center; gap: 2px; transition: opacity .2s }
.eq i { flex: none; width: 3px; height: 24px; border-radius: 2px; background: var(--hint); transform: scaleY(.08); transform-origin: 50% 50%; will-change: transform; transition: background .25s }
.eq.me i { background: var(--text) } .eq.ai i, .eq.cn i { background: var(--acc) }
.dock.mu .eq { opacity: .45 }
.dt { flex: none; min-width: 34px; margin: 0 2px; line-height: 40px; text-align: center; font-size: 12px; font-weight: 600; color: var(--hint); font-variant-numeric: tabular-nums }
.dnote { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 8px 12px 0; font-size: 12.5px; line-height: 1.3; color: var(--hint) }          /* подпись под полем: слева предупреждение, справа модель и голос */
.dn1 { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap }
.dn2 { flex: none; display: flex; align-items: center; gap: 8px; margin-left: auto }
.dnb { padding: 2px 5px; border: 0; border-radius: 6px; background: none; color: var(--text); font: inherit; cursor: pointer } .dnb:hover { background: var(--surface) } .dnb.dv { color: var(--hint) } .dnb.end { color: #c0392b; font-weight: 600 }
.dsel { position: relative } .dsel select { position: absolute; inset: 0; width: 100%; opacity: 0; font: inherit; cursor: pointer } .dsel:focus-within { background: var(--surface) } .dsel.off { opacity: .5 } .dsel.off select { cursor: default }
@media (max-width: 560px) { .eq, .dn1, .dnb.dv { display: none } }
@container lpc (max-width: 560px) { .eq, .dn1, .dnb.dv { display: none } }
.pop { cursor: default; position: absolute; right: 8px; bottom: 76px; z-index: 6; display: grid; gap: 1px; width: min(400px, calc(100% - 16px)); max-height: min(60vh, 460px); overflow-y: auto; overscroll-behavior: contain; padding: 6px; border: 1px solid var(--border); border-radius: 16px; background: var(--card); box-shadow: 0 8px 30px rgba(20, 20, 19, .16); animation: popin .14s ease-out }          /* меню — над стрелкой «⌄» справа, как у Claude (76 px = ряд кнопок + подпись) */
@keyframes popin { from { opacity: 0; transform: translateY(6px) scale(.98) } } @media (prefers-reduced-motion: reduce) { .pop { animation: none } }
.po { display: flex; align-items: center; justify-content: space-between; gap: 14px; padding: 9px 12px; border-radius: 10px; color: var(--text); cursor: pointer }
.po.btn { width: 100%; border: 0; background: transparent; font: inherit; text-align: left } .cnt { flex: none; min-width: 24px; padding: 2px 8px; border-radius: 12px; background: var(--surface); font-style: normal; font-size: 12.5px; font-weight: 700; text-align: center; font-variant-numeric: tabular-nums; color: var(--hint) }
.po:hover { background: var(--surface) } .po.btn:hover .cnt { background: var(--card) } .po.off { opacity: .5; cursor: default }
.po > span { min-width: 0; display: grid; gap: 1px } .po b { font-size: 14.5px; font-weight: 500 } .po small { display: flex; align-items: center; gap: 6px; font-size: 12px; font-weight: 500; line-height: 1.35; color: var(--hint) }
.po select { flex: none; max-width: 200px; height: 30px; padding: 0 4px; border: 0; border-radius: 8px; background: transparent; color: var(--hint); font: inherit; font-size: 14px; font-weight: 500; text-align: left; cursor: pointer; text-overflow: ellipsis } .po select:hover:not(:disabled) { background: var(--surface) } .po.off select { cursor: default }
.pmic { display: flex; align-items: center; gap: 12px; padding: 8px 12px 10px } .pmic svg { flex: none; width: 18px; height: 18px; fill: none; stroke: var(--hint); stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round }
.pbar { flex: 1; height: 6px; overflow: hidden; border-radius: 3px; background: var(--surface) } .pbar i { display: block; height: 100%; border-radius: 3px; background: #2f6fe0; transition: width .08s }          /* громкость микрофона, пока идёт разговор */
.phd { padding: 10px 12px 4px; border-top: 1px solid var(--border); margin-top: 4px; font-size: 13px; font-weight: 600; color: var(--hint) }
.swt { flex: none; position: relative; appearance: none; -webkit-appearance: none; box-sizing: border-box; width: 40px; height: 24px; min-height: 0; margin: 0; padding: 0; border: 0; border-radius: 12px; background: var(--border); cursor: pointer; transition: background .18s }
.swt::after { content: ''; position: absolute; left: 3px; top: 3px; width: 18px; height: 18px; border-radius: 50%; background: #fff; box-shadow: 0 1px 3px rgba(0, 0, 0, .25); transition: transform .18s }
.swt:checked { background: var(--acc) } .swt:checked::after { transform: translateX(16px) } .swt:disabled { cursor: default } .swt:focus-visible { outline: 2px solid var(--acc); outline-offset: 2px }
.pinf { display: grid; gap: 8px; margin: 0 6px 4px; padding: 10px 12px; border-radius: 14px; background: var(--surface); font-size: 12.5px; line-height: 1.45; color: var(--text) } .pinf > b { font-size: 13px } .pinf small { color: var(--hint) }
.pnet { margin: 4px 6px 4px; padding: 10px 6px 4px; border-top: 1px solid var(--border) }
@media (max-width: 420px) { .dt { display: none } .dk { width: 38px; height: 38px } }
/* прикреплённое фото (6.12.2026): «вырвано» из чата — висит над ним под шапкой, сзади идёт чат. Не sticky, а absolute относительно плеера: при прокрутке стоит на месте, не дёргается.
   Размер — по самой картинке (без белых полос): растёт до предела по ширине и высоте. Скрепка — открепить (вернётся в чат); тап по фото — крупнее / меньше */
.pin { position: absolute; z-index: 5; transform: translateX(-50%) }
.pinc { position: relative; display: block; line-height: 0; border-radius: 16px; box-shadow: 0 10px 30px rgba(20, 20, 19, .28), 0 0 0 1px var(--border) }
.pinc img { display: block; width: auto; height: auto; max-width: 300px; max-height: 230px; border-radius: 16px; cursor: zoom-in } .pinc.big img { max-width: 480px; max-height: 420px; cursor: zoom-out }
.pinx, .rpin { display: grid; place-items: center; padding: 0; border: 0; border-radius: 50%; background: var(--text); color: var(--card); cursor: pointer; box-shadow: 0 2px 8px rgba(0, 0, 0, .3); touch-action: manipulation } .pinx svg, .rpin svg { fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round }
.pinx { position: absolute; top: -9px; right: -9px; width: 32px; height: 32px; transform: rotate(35deg) } .pinx svg { width: 17px; height: 17px }
.b.pic { position: relative } .rpin { position: absolute; top: 10px; right: 10px; width: 30px; height: 30px; opacity: .85; transform: rotate(35deg) } .rpin svg { width: 16px; height: 16px } .rpin:hover { opacity: 1 }
/* мобильная вёрстка нового вида (6.12.2026) */
@media (max-width: 520px) {
  :global(.lp:not(.embedded) .body.x-talk:has(.tv.nu)) { padding: 8px 14px 10px; gap: 8px }
  .tv.nu .tx { gap: 18px; padding: 6px 0 12px }
  .tv.nu .b.ai { font-size: 16.5px; line-height: 1.6 }
  .tv.nu .b.me { max-width: 88%; padding: 9px 14px; font-size: 15px }
  .tq { font-size: 14px }
  :global(.foot:has(.dockw)) { gap: 8px; padding: 10px 12px max(10px, env(safe-area-inset-bottom)) }
  :global(.foot:has(.dockw) .go:not(.ghost)) { min-width: 0; height: 46px; margin-bottom: 32px; padding: 0 16px; font-size: 15px }          /* кнопка ниже поля на 8 px (46 против 54) — центр тот же: 28 + (54 − 46) / 2 */
  .dk { width: 38px; height: 38px }
  .pinc img { max-width: min(250px, calc(100cqw - 80px)); max-height: 200px } .pinc.big img { max-width: calc(100cqw - 48px); max-height: 340px }
}
@container lpc (max-width: 520px) {
  :global(.lp .body.x-talk:has(.tv.nu)) { padding: 8px 14px 10px; gap: 8px }
  .tv.nu .tx { gap: 18px; padding: 6px 0 12px }
  .tv.nu .b.ai { font-size: 16.5px; line-height: 1.6 }
  .tv.nu .b.me { max-width: 88%; padding: 9px 14px; font-size: 15px }
  .tq { font-size: 14px }
  :global(.foot:has(.dockw)) { gap: 8px; padding: 10px 12px max(10px, env(safe-area-inset-bottom)) }
  :global(.foot:has(.dockw) .go:not(.ghost)) { min-width: 0; height: 46px; margin-bottom: 32px; padding: 0 16px; font-size: 15px }          /* кнопка ниже поля на 8 px (46 против 54) — центр тот же: 28 + (54 − 46) / 2 */
  .dk { width: 38px; height: 38px }
  .pinc img { max-width: min(250px, calc(100cqw - 80px)); max-height: 200px } .pinc.big img { max-width: calc(100cqw - 48px); max-height: 340px }
}
@container lpc (max-width: 420px) { .dt { display: none } .dk { width: 38px; height: 38px } }
@container lpc (max-width: 340px) { .dk { width: 36px; height: 36px } :global(.foot:has(.dockw)) { padding-left: 8px; padding-right: 8px } }
@media (max-width: 380px) { .dk { width: 36px; height: 36px } }
/* 27.12.2026: оценка речи внутри поля ввода */
.dev { display: grid; gap: 6px; margin: 2px 0 4px; padding: 6px 8px; border-radius: 12px; background: rgba(75, 141, 248, .07); cursor: default }
</style>
