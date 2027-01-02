<script setup>
// Интерактивный урок глазами ученика (как в Busuu): сверху полоска прогресса, экран за экраном, снизу «Продолжить».
// Сам экран рисует шаблон своего типа (src/exercises/<тип>/<Тип>.vue): плеер даёт ему состояние, действия ученика и проверку (providePlay).
// Тот же плеер с edit — правка экрана на ветке урока (LessonRail): шаблон показывает поля на месте текста, подвал — от ветки.
// Последний экран — всегда итог урока: время, сколько верно, слова урока.
// В конструкторе (single) показывает один экран без перемешивания — чтобы правки было видно на месте.
// На ветке урока в редакторе (embedded) — один живой экран: отвечаешь, «Продолжить» → emit('next', счёт экрана);
// прогресс (pct) и итог (stats) приходят от ветки; на итоге — «Заново» и «Во весь экран».
import { shallowRef, ref, reactive, computed, watch, nextTick, onMounted, onUnmounted, onBeforeUnmount } from 'vue'
import { useTelegram } from '../../../composables/useTelegram'
import { sfxResult, sfxTick } from '../../../composables/useSfx'
import BackButton from '../../../components/BackButton.vue'
import WordPop from './WordPop.vue'
import RepeatHist from '../../../components/RepeatHist.vue'
import GradeHint from '../../../components/GradeHint.vue'
import { useGradeHint } from '../../../composables/useGradeHint'
import { review as rvStore, toggleFav, algo } from '../../review/store'
import { keyOf, previewOf, gradeName } from '../../review/utils'
import { fmtSpan } from '../../../utils/fsrs'
import { exOf } from '../../../exercises'
import { defOf } from '../../../exercises/defs'          // перенесённые упражнения: как открыть, проверить, что ответил (exercises/<тип>/def.ts → play)
import { providePlay, useEdit } from '../../../exercises/ctx'
import { durExact } from '../../../utils/runlog'
import { lg } from '../../../composables/useLessonGraphs'
import { kpResult } from '../../../exercises/kp/check'
import { kpHeard } from '../../../exercises/kp/session'
import { mfFields, mfCheck } from '../../../exercises/murphy/mf/data'
import { orderParts, gapParts, gapOk, gapList, BOOK, twCheck, speechMatch, isAuto } from '../../../utils/lesson'

const props = defineProps({
  steps: { type: Array, required: true },
  resolve: { type: Function, required: true },            // (ссылка, 'image' | 'audio' | 'video') → адрес для <img> / <audio> / <video>
  start: { type: Number, default: 0 },
  single: Boolean,                                        // просмотр одного экрана в конструкторе
  name: { type: String, default: '' },
  closable: Boolean, closeText: { type: String, default: '' },   // closeText — вместо ✕ наша кнопка «назад» (стрелка), подпись — в подсказке
  embedded: Boolean, pct: { type: Number, default: null }, stats: { type: Object, default: null },
  again: Boolean,                                         // на ветке в редакторе: ошибка → экран повторится в конце ветки (emit next с again)
  track: Boolean,                                         // ученик проходит урок — ответы уходят в Review (emit 'answer')
  ckLog: { type: Object, default: null },                 // итог: что уйдёт в чекпоинт Chapter — { title, items: [{ ex, w }] } или { none: true }
  review: { type: Array, default: null },                 // итог: слова, которые урок записал в Review, — { text, tr, kind, audio, before, now, lv } (CourseViewer)
  hist: { type: Object, default: null },                  // история за сегодня (прошлые заходы): { <экран>: { sec, done, n } } — время пройденных кружков, если в этом заходе его нет (зашли «с места»)
  idle: Boolean,                                          // экран на холсте редактора не выбран (23.11.2026): фоновые таймеры и анимации шаблона стоят (ctx idle)
  mini: Boolean,                                          // миниатюра экрана (ExerciseMini): всё по порядку, без случайностей и клавиш — тот же экран, только уменьшенный
  mem: { type: Function, default: null },                 // память экрана в Review: step → { s, d, last, … } | undefined — по ней подписаны 4 кнопки оценки у «Ответа по смыслу»
  itemOf: { type: Function, default: null },              // вся запись Review этого экрана — для «Повторяется N-й раз» в подвале
  canLater: Boolean,                                      // «Повторить сейчас»: кнопка «Позже» — отложить экран без оценки
  edit: Boolean,                                          // правка на ветке (LessonRail): тот же экран, поля правятся на месте; подвал — от ветки (slot foot)
})
const emit = defineEmits(['close', 'done', 'next', 'restart', 'full', 'answer', 'miss', 'step', 'passed', 'word', 'later'])

const i = ref(props.start), t0 = Date.now(), endT = ref(0)
const dn = (d) => (d < 10 ? String(Math.round(d * 10) / 10).replace('.', ',') : Math.round(d)) + ' дн'      // память слова (стабильность FSRS) в днях
const score = reactive({ ok: 0, all: 0 })
// Как в Busuu: ошибся в упражнении — оно встаёт в конец урока, пока не ответишь верно (только при прохождении урока, не в редакторе)
const retry = !props.single && !props.embedded
const seq = ref(props.steps.map((_, k) => k))                          // очередь экранов: номера в steps, ошибочные добавляются в конец
// Урок «тот же», пока в нём те же экраны в том же порядке. CourseViewer пересобирает массив и без смены урока (поправили эталон карандашом — список заново фильтруется по stepIssue):
// на новый массив с теми же экранами не реагируем, иначе сбросились бы надиктованное, время и очередь повторов
const list = shallowRef(props.steps)
watch(() => props.steps, (v) => { const o = list.value; if (v.length !== o.length || v.some((s, k) => s !== o[k])) list.value = v })
watch(list, (v) => { seq.value = v.map((_, k) => k) })

const cur = computed(() => (retry ? seq.value[i.value] : i.value))
const step = computed(() => props.steps[cur.value])
watch(step, (v) => emit('step', v ?? null), { immediate: true })          // какой экран сейчас — графики сверху урока переключаются на его слово
const isFinal = computed(() => i.value >= (retry ? seq.value.length : props.steps.length))
const pct = computed(() => props.pct != null ? props.pct : props.single ? (props.steps.length ? Math.round(Math.min(i.value + 1, props.steps.length) / (props.steps.length + 1) * 100) : 0)
  : Math.round(i.value / ((retry ? seq.value.length : props.steps.length) || 1) * 100))
// экран не выбран на холсте (idle, 23.11.2026): у звука и видео нет адреса — браузер ничего не качает; выбрали — адрес появляется
const src = (v, k) => (!v || (props.idle && (k === 'audio' || k === 'video')) ? '' : props.resolve(v, k))

// ---- состояние текущего экрана ----
let au = null
const mine = reactive({ ok: 0, all: 0 })           // счёт этого экрана (для ветки в редакторе)
const { hapticResult, hapticTick } = useTelegram()      // виброотклик на ответы (в Профиле можно выключить)
const st = reactive({ wrong: [], picked: null, done: false, left: null, right: null, matched: [], bad: [], order: [], L: [], R: [], pool: [], built: [], typed: '', tys: [], res: null, showTr: false, hint: false, mode: '', text: '', place: {}, sel: null, tw: [], twr: null, kp: null, grade: null, took: null, spoke: 0, mf: {}, mfr: null })          // grade — оценка 1–4, нажатая учеником (нет — уходит подсвеченная); mf, mfr — «Красный Мерфи»: вписанное по полям и итог проверки (25.11.2026); took — время выполнения, с; spoke — сколько говорил (Kp), 24.11.2026; ai, busy — «Ответ по смыслу» (проверка через мост с чатом)
// Время выполнения упражнения (24.11.2026): от открытия экрана до результата (проверки); пока вкладка скрыта — не считается.
// Его видно в подвале у результата, оно же уходит в журнал заходов (answer → took), урок = сумма этих времён (spent).
// Экраны без оценки (вступление, подсказка, разговор) — до «Продолжить»
let exT0 = 0, exHid = 0, exHidAt = 0
let exOff = 0, exOffAt = 0, exTimed = false          // 16.12.2026: паузы по ходу экрана — у «Разговора» время идёт, только пока открыто соединение с Gemini (exClock)
let exLast = { id: '', ms: 0, pos: 0 }          // 16.12.2026: время ушедшего экрана — «Разговор» докладывает в журнал уже в момент ухода (onBeforeUnmount), когда таймер экрана закрыт
const spent = ref(0)          // мс — сумма времён выполнения упражнений урока
const exVis = () => { if (!exT0) return; if (document.hidden) { if (!exHidAt && !exOffAt) exHidAt = Date.now() } else if (exHidAt) { exHid += Date.now() - exHidAt; exHidAt = 0 } }
const exMs = () => (exT0 ? Math.max(0, Date.now() - exT0 - exHid - (exHidAt ? Date.now() - exHidAt : 0) - exOff - (exOffAt ? Date.now() - exOffAt : 0)) : 0)
// Кружки сверху (08.12.2026): над каждым — время, которое засчиталось в урок. exIdx — место экрана в очереди, tm — секунды по местам.
// У текущего время идёт и останавливается ровно на «Готово» (freeze) — так сверху видно, что засчиталось; у экранов без проверки — на «Продолжить»
let exIdx = -1
const tm = reactive({})
// 09.12.2026: там, где отвечают по кнопке (голос / текст), время идёт не с захода на экран, а с первого нажатия в упражнении
const BY_PRESS = ['answer', 'speak']
const BY_CLOCK = ['talk', 'kp']          // «Разговор» и «Ответ по смыслу»: время включает и выключает сам экран (exClock) — идёт, только пока есть связь / включён микрофон
const armed = ref(false)
function exStart() { if (!armed.value || st.done) return;
   armed.value = false; exT0 = Date.now(); exHid = 0; exHidAt = document.hidden ? Date.now() : 0; exOff = 0; exOffAt = 0 }
// «Разговор» (16.12.2026): время — только пока открыто соединение с Gemini. Включил / выключил сам экран (on = true — связь пошла, false — разговор оборван): секундомер встаёт на паузу
// и не тикает до «Продолжить». from — экран, который просит: при уходе с экрана плеер уже на следующем, чужой секундомер не трогаем
function exClock(on, from) {
  if (!exTimed || (from && from.id !== step.value?.id)) return
  const t = Date.now()
  if (on) { if (!exT0) { armed.value = false; exT0 = t; exHid = 0; exHidAt = document.hidden ? t : 0; exOff = 0; exOffAt = 0 } else if (exOffAt) { exOff += t - exOffAt; exOffAt = 0; if (document.hidden) exHidAt = t } }
  else if (exT0 && !exOffAt) { if (exHidAt) { exHid += t - exHidAt; exHidAt = 0 } exOffAt = t }          // пауза и скрытая вкладка не накладываются — иначе вычитались дважды и время пропадало
}
const onPress = (e) => { if (e.target?.closest?.('button, input, textarea, [role="button"], [contenteditable="true"]') && !e.target.closest('.go[data-next]')) exStart() }
function exClose() { if (!exT0) return; const ms = st.took != null ? st.took * 1000 : exMs(); spent.value += ms; if (exIdx >= 0) tm[exIdx] = Math.round(ms / 1000); exLast = { id: props.steps[retry ? seq.value[exIdx] : exIdx]?.id ?? '', ms, pos: exIdx }; exT0 = 0 }          // exIdx — место ушедшего экрана в очереди (i уже на следующем)
const freeze = () => { if (st.took == null && exT0) st.took = Math.round(exMs() / 1000) }
const nowT = ref(Date.now()); let nowTm = 0
onMounted(() => { document.addEventListener('visibilitychange', exVis); if (!props.single && !props.embedded && !props.mini) nowTm = setInterval(() => { if (!document.hidden) nowT.value = Date.now() }, 1000) })
onUnmounted(() => { document.removeEventListener('visibilitychange', exVis); clearInterval(nowTm) })
const tookT = computed(() => { const s = st.took ?? 0; return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` })
function setup() {
  flushKp()          // ответ «по смыслу», ждавший оценки, уходит до того, как состояние экрана сбросится
  exClose()
  Object.assign(st, { wrong: [], picked: null, done: false, left: null, right: null, matched: [], bad: [], built: [], typed: '', tys: [], res: null, showTr: false, hint: false, mode: '', text: '', place: {}, sel: null, tw: [], twr: null, kp: null, grade: null, took: null, spoke: 0, mf: {}, mfr: null }); Object.assign(mine, { ok: 0, all: 0 })
  armed.value = false; exTimed = false
  if (!props.edit && !props.mini && !props.idle && step.value) {
    exIdx = i.value; exHid = 0; exHidAt = document.hidden ? Date.now() : 0; exOff = 0; exOffAt = 0; exTimed = true
    if (BY_CLOCK.includes(step.value.kind)) { /* ждём exClock(true) — когда Gemini на связи */ }
    else if (BY_PRESS.includes(step.value.kind)) armed.value = true          // ждём нажатия
    else exT0 = Date.now()
  }
  recStop(true); rec.url = ''; rec.err = ''; rec.heard = ''; rec.miss = false
  const s = step.value; if (!s || props.edit) return
  const keep = props.single || props.mini || (props.embedded && s.bk)          // в редакторе книжные — в том же порядке, что в правке (18.11.2026: окно «менялось»)
  const pi = defOf(s.kind)?.play?.init; if (pi) Object.assign(st, pi(s, { keep, single: !!props.single, mini: !!props.mini }))          // начальное состояние перенесённого типа — из его def.ts
  if (isAuto(s)) { st.done = true; if (props.track) emit('answer', { step: s, ok: null }) }
  if (s.kind === 'speak' && props.track) emit('answer', { step: s, ok: null })          // «Повтори» — без оценки, но «Продолжить» — только когда ученик правда что-то сказал (17.11.2026: молчание засчитывалось)          // без оценки — только «встречалось»
  if (!props.single && !props.embedded) autoplay()
}
const full = (s) => (s.pairs ?? []).filter(p => p.a?.trim() && p.b?.trim())

// звук вопроса / нового слова — сразу при показе экрана (если браузер разрешит); «Ответ по смыслу» — только с галочкой «Автозвук» (20.11.2026)
function autoplay() {
  au?.pause(); au = null
  const s = step.value, a = s?.kind === 'choice' ? (s.ask === 'audio' ? qAudio(s) : '') : ['intro', 'order', 'gap', 'speak'].includes(s?.kind) ? s.audio : s?.kind === 'kp' && s.autoplay ? s.audio : ''
  if (!a || s.video) return
  au = new Audio(src(a, 'audio')); au.play().catch(() => {})
}
onUnmounted(() => au?.pause())
const qAudio = (s) => s.audio || s.opts?.[s.ans ?? 0]?.audio || ''

// ---- выбор ----
function pick(k) {
  if (st.done) return
  st.picked = k; verdict(k === (step.value.ans ?? 0))
}
const right = computed(() => step.value?.kind === 'choice' ? st.picked === (step.value.ans ?? 0) : st.res === true)
const graded = (s) => !!defOf(s?.kind)?.play?.graded          // перенесённый тип сам говорит, что у него есть «верно / неверно»
const rated = (s) => !!defOf(s?.kind)?.play?.grades          // оценку 1–4 ставит сам ученик
const scored = (s) => (graded(s) && s?.kind !== 'pairs' && !rated(s)) || s?.kind === 'kp'          // зелёный / красный подвал и «вернёмся в конце» — как раньше: у «Пар» их нет (ответ в Review идёт, см. watch(st.done))
const checks = computed(() => scored(step.value) || (step.value?.kind === 'mf' && step.value.mode !== 'info'))

// ---- пары ----
function tap(side, k) {
  if (st.matched.includes(k) && side) return
  st[side] = st[side] === k ? null : k
  if (st.left == null || st.right == null) return
  const a = st.left, b = st.right; st.left = st.right = null; score.all++; mine.all++
  if (a === b) { st.matched.push(a); score.ok++; mine.ok++; if (st.matched.length === full(step.value).length) { st.done = true; hapticResult(true) } else { hapticTick(); sfxTick() } }      // пара сошлась — лёгкий щелчок, все пары — «верно»
  else { hapticResult(false); sfxResult(false); st.bad = [a, 'r' + b]; if (!st.wrong.includes(a)) st.wrong.push(a); setTimeout(() => { st.bad = [] }, 550) }
}

// ---- проверка ответа (choice / order / gap): верно → зелёный низ, нет → красный и правильный ответ ----
function verdict(ok) { freeze(); hapticResult(ok); st.res = ok; st.done = true; score.all++; mine.all++; if (ok) { score.ok++; mine.ok++ } }

// ---- собери фразу ----
const pw = computed(() => orderParts(step.value))
function put(k) { if (st.done) return; st.pool = st.pool.filter(x => x !== k); st.built.push(k); if (!st.pool.length) verdict(st.built.map(x => pw.value[x]).join(' ') === pw.value.join(' ')) }          // по тексту — одинаковые буквы можно ставить в любом порядке
function back(k) { if (st.done) return; st.built = st.built.filter(x => x !== k); st.pool.push(k) }

// ---- пропуск ----
const gp = computed(() => gapParts(step.value?.phrase))
function fill(k) { if (st.done) return; st.picked = k; st.typed = step.value.opts[k].w; verdict(gapOk(st.typed, gp.value.gap)) }
// «Закончи предложение»: пропусков может быть два, в каждом — несколько верных через «/» (упражнения по учебнику)
const gl = computed(() => gapList(step.value?.phrase))
const gaps = computed(() => gl.value.filter(x => x.g != null))
const typedAll = computed(() => gaps.value.length > 0 && gaps.value.every(x => (st.tys[x.i] ?? '').trim()))
function check() { if (st.done || !typedAll.value) return; st.typed = st.tys.join(' '); verdict(gaps.value.every(x => gapOk(st.tys[x.i], x.g))) }
const gapOkAt = (x) => gapOk(st.tys[x.i], x.g)

// ---- запись голоса («Повтори за диктором», «Ответь на вопрос» устно) ----
const rec = reactive({ on: false, url: '', err: '', heard: '', miss: false }); let mr = null, chunks = []
// Распознавание речи (18.11.2026): пока ученик говорит, слова появляются на экране; «Повтори» — слова фразы зеленеют, «Ответь устно» — сказанное становится ответом.
// Web Speech API (Chrome, Android, Safari); где его нет — как раньше: только запись и проверка, что голос был
const SR = typeof window !== 'undefined' ? window.SpeechRecognition || window.webkitSpeechRecognition : null
let sr = null, srWait = null, srBroken = false
const SPEAK_OK = 0.8          // «Повтори»: засчитываем, когда сказано ≥ 80% слов фразы (у коротких фраз — все)
function srStart() {
  srBroken = !SR; if (!SR) return
  try {
    const r = new SR(); r.lang = 'en-US'; r.interimResults = true; r.continuous = true; r.maxAlternatives = 1
    r.onresult = (e) => {
      let s = ''; for (const x of e.results) s += x[0].transcript + ' '; rec.heard = s.replace(/\s+/g, ' ').trim(); rec.miss = false
      if (step.value?.kind === 'speak' && rec.on && speechMatch(step.value.phrase, rec.heard).score >= SPEAK_OK) recStop()          // сказал фразу — сами останавливаем
    }
    r.onerror = (e) => { if (e?.error !== 'no-speech' && e?.error !== 'aborted') srBroken = true }          // нет сети / доступа / не поддерживается — проверяем только, что голос был
    r.onend = () => { if (sr === r) sr = null; const f = srWait; srWait = null; f?.() }
    r.start(); sr = r
  } catch { sr = null }
}
// Закладка «в избранное» на экране «Новое слово» (как в Busuu): только когда ученик проходит урок (track) — в превью редактора её нет
const favKey = computed(() => (props.track && step.value?.kind === 'intro' && step.value.word?.trim() ? keyOf(step.value.word) : ''))
const favOn = computed(() => !!(favKey.value && rvStore.items[favKey.value]?.fav))
const favToggle = () => { if (favKey.value) toggleFav(favKey.value, { step: step.value }) }
const said = computed(() => (step.value?.kind === 'speak' && rec.heard ? speechMatch(step.value.phrase, rec.heard) : null))
// Слышно ли голос: пока пишем, меряем громкость (Web Audio). Набралось меньше ~0,4 с речи — запись не засчитываем
const VOICE_MS = 400, VOICE_RMS = 0.025
let vad = null
function vadStart(stream) {
  try {
    const AC = window.AudioContext || window.webkitAudioContext, ctx = new AC(), an = ctx.createAnalyser(); an.fftSize = 1024
    ctx.createMediaStreamSource(stream).connect(an)
    const buf = new Float32Array(an.fftSize), v = { ctx, ms: 0, t: performance.now(), timer: 0 }
    v.timer = setInterval(() => {
      an.getFloatTimeDomainData(buf); let sum = 0; for (const x of buf) sum += x * x
      const now = performance.now(); if (Math.sqrt(sum / buf.length) > VOICE_RMS) v.ms += now - v.t; v.t = now
    }, 50)
    vad = v
  } catch { vad = null }          // Web Audio нет — проверить нечем, засчитываем по длине записи
}
function vadStop() { if (!vad) return null; clearInterval(vad.timer); vad.ctx.close?.().catch(() => {}); const ms = vad.ms; vad = null; return ms }
async function recToggle() {
  if (rec.on) return recStop()
  rec.err = ''
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    mr = new MediaRecorder(stream); chunks = []; const t0 = performance.now()
    vadStart(stream)
    mr.ondataavailable = (e) => chunks.push(e.data)
    mr.onstop = () => {
      stream.getTracks().forEach(t => t.stop())
      const voiced = vadStop(), long = performance.now() - t0
      if (!chunks.length) return
      if (rec.url) URL.revokeObjectURL(rec.url); rec.url = URL.createObjectURL(new Blob(chunks, { type: mr?.mimeType || chunks[0]?.type || 'audio/webm' }))
      const decide = () => {          // ждём последние слова от распознавания (оно заканчивает чуть позже записи)
        const k = step.value?.kind
        if (k !== 'speak' && k !== 'answer') return
        const loud = (voiced ?? long) >= VOICE_MS
        if (k === 'speak' && !srBroken) {          // распознавание работает — засчитываем, только когда фраза совпала (18.11.2026)
          const ok = !!rec.heard && speechMatch(step.value.phrase, rec.heard).score >= SPEAK_OK
          if (ok) { freeze(); st.done = true; rec.err = ''; if (props.track) emit('answer', { step: step.value, ok: true, text: rec.heard, took: st.took ?? undefined, pos: i.value }) } /* совпала — верный ответ: память «Речи» и темы (аналитика прогресса) */ else { rec.miss = !!rec.heard; rec.err = rec.heard ? '' : 'Не расслышали — скажите ещё раз' }
          return
        }
        if (rec.heard || loud) { st.done = true; rec.err = ''; if (k === 'answer' && rec.heard) st.text = rec.heard }          // сказанное — это и есть ответ
        else rec.err = 'Не слышно — скажите вслух и запишите ещё раз'
      }
      if (sr) { srWait = decide; setTimeout(() => { if (srWait === decide) { srWait = null; decide() } }, 1500); try { sr.stop() } catch { decide() } } else decide()
    }
    rec.heard = ''; rec.miss = false; mr.start(); rec.on = true; srStart()
  } catch { rec.err = 'Нет доступа к микрофону' }
}
function recStop(drop) { if (drop && sr) { srWait = null; try { sr.abort() } catch {} sr = null } if (!mr) return; if (drop) { chunks = []; vadStop() } if (mr.state !== 'inactive') mr.stop(); mr = null; rec.on = false }
onUnmounted(() => recStop(true))
onBeforeUnmount(flushKp)
const vid = ref(null)
function again() { const v = vid.value; if (v) { v.currentTime = 0; v.play().catch(() => {}) } else if (step.value?.audio) say(step.value.audio) }
function sendText() { if (st.text.trim()) st.done = true }
// «Разговор» (1.12.2026): экран без оценки, но сказанное ученик пишет в журнал заходов (Review → «Журнал») — иначе упражнение там не появлялось.
// 09.12.2026: время — с первого нажатия до последней сказанной реплики (took)
// 16.12.2026: from — экран, который докладывает (Talk присылает свой step): при уходе с экрана плеер уже на следующем, и без этого сказанное и время записывались на следующий экран, а время уходило пустым
function report(text, from) {
  const t = String(text ?? '').trim(), here = !from || from.id === step.value?.id, s = here ? step.value : from
  if (!props.track || !s || !t) return
  const gone = !here && exLast.id === s.id, ms = here ? (exT0 ? exMs() : undefined) : gone ? exLast.ms : undefined
  emit('answer', { step: s, ok: null, text: t, took: ms != null ? Math.round(ms / 1000) : undefined, pos: here ? i.value : gone ? exLast.pos : Math.max(0, i.value - 1) })
}

// ---- дальше ----
const later = computed(() => (retry || props.again) && st.done && (scored(step.value) || (step.value?.kind === 'mf' && step.value.mode !== 'info')) && !right.value)
// «Ответ по смыслу» меньше 60 % возвращается в конце урока только один раз: вторая попытка снова мимо — урок идёт дальше
const kpBack = new Set()
// на ветке в редакторе повтор встаёт в конец сразу, как только ответили неверно (не ждём «Продолжить»)
watch(later, (v) => { if (v && props.embedded) emit('miss') })
function next() {
  if (props.single || !st.done || needGrade.value) return; if (rated(step.value) && st.grade === 1) seq.value.push(cur.value); flushKp();          // «Снова» — как в колодах: карточка вернётся в конце
  if (props.embedded) return emit('next', { ...mine })
  const kp = step.value?.kind === 'kp'
  if (later.value && !(kp && kpBack.has(cur.value))) { seq.value.push(cur.value); if (kp) kpBack.add(cur.value) }
  i.value++
}
function postpone() { emit('later', step.value); i.value++ }
const answer = computed(() => step.value?.opts?.[step.value.ans ?? 0])
watch(isFinal, (f) => { if (f) exClose() })
const time = computed(() => { const s = props.stats ? props.stats.sec : Math.round(spent.value / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` })          // урок — сумма времён выполнения упражнений (24.11.2026)
const acc = computed(() => { const x = props.stats ?? score; return x.all ? Math.round(x.ok / x.all * 100) : 100 })
// слова урока для итога
const words = computed(() => {
  const out = [], seen = new Set()
  const add = (w, t, a) => { w = w?.trim(); if (!w || seen.has(w)) return; seen.add(w); out.push({ w, t: t?.trim() ?? '', a }) }
  for (const s of props.steps) {
    if (s.kind === 'intro' || rated(s)) add(s.word, s.tr, s.audio)
    if (s.kind === 'choice') { const o = s.opts?.[s.ans ?? 0]; add(o?.w, o?.t, o?.audio) }
    if (s.kind === 'pairs') full(s).forEach(p => add(p.a, p.b))
    if (s.kind === 'speak' || s.kind === 'order') add(s.phrase, s.tr, s.audio)
  }
  return out
})
const say = (a) => { au?.pause(); au = new Audio(src(a, 'audio')); au.play().catch(() => {}) }
// что ответил ученик — текстом, для журнала заходов (utils/runlog.js): выбранный вариант, собранная фраза, вписанное, сказанное
function answerText(s) {
  const pa = defOf(s.kind)?.play?.answer; if (pa) return pa(s, st)          // перенесённый тип: выбранный вариант / собранная фраза / вписанное — из def.ts
  if (s.kind === 'kp') return st.text
  if (s.kind === 'mf') return mfFields(s).map(f => st.mf[f.k] ?? '').join(' | ')
  return ''
}
// экран решён (или показан, если без оценки) — ответ в Review: верно / нет, у «Пар» — какие пары перепутали
watch(() => st.done, (d) => {
  const s = step.value
  // «С места» (05.12.2026): экран пройден (появилось «Продолжить») — для любого типа, в том числе без оценки (голосовой «Ответ», «Повтори» без распознавания).
  // Экраны, которые «пройдены» сами при открытии (intro / tip / talk / mf info), не считаем — ученик ещё ничего не сделал
  if (d && s && props.track && !isAuto(s)) emit('passed', s)
  if (d && rated(s)) { if (props.track) kpHold = { step: s, pos: i.value, took: st.took ?? undefined }; return }          // оценку ставит ученик — уходит на «Продолжить»
  if (!d || !s || !graded(s) && s.kind !== 'kp' && s.kind !== 'answer' && !(s.kind === 'mf' && s.mode !== 'info')) return
  if (st.took == null && exT0) st.took = Math.round(exMs() / 1000)          // результат пришёл — время выполнения зафиксировано
  if (!props.track) return
  // «Ответь на вопрос» — без оценки, но ответ пишем в журнал заходов и в «с места» (05.12.2026): раньше возвращались тут же — упражнение в историю не попадало,
  // а после «К курсу» не было «Продолжить со 2-го». ok: null — как у «Разговора» (report), в память слов не идёт как ошибка
  if (s.kind === 'answer') { if (st.text?.trim()) emit('answer', { took: st.took ?? undefined, pos: i.value, step: s, ok: null, text: answerText(s) }); return }
  const a = { took: st.took ?? undefined, pos: i.value, step: s, ok: s.kind === 'pairs' ? !st.wrong.length : s.kind === 'choice' ? st.picked === (s.ans ?? 0) : st.res === true, wrong: [...st.wrong], text: answerText(s), score: st.kp?.score }
  if (s.kind === 'kp') { kpHold = a; return }          // «Ответ по смыслу»: сначала оценка 1–4 (подсвечена по проценту, ученик может нажать другую) — уходит на «Продолжить»
  emit('answer', a)
})
// ---- «Ответ по смыслу»: 4 кнопки оценки FSRS под результатом ----
let kpHold = null
const kpBar = computed(() => ((step.value?.kind === 'kp' && !!st.kp) || rated(step.value)) && st.done && props.track && !props.single && !props.embedded && !props.edit)
const needGrade = computed(() => rated(step.value) && st.grade == null)          // у карточки нет подсказки по проценту — без оценки дальше не идём
const kpCur = computed(() => st.grade ?? st.kp?.grade ?? null)          // что уйдёт: нажатая вручную, иначе подсвеченная по проценту
const kpOpts = computed(() => (kpBar.value ? previewOf(props.mem?.(step.value), Date.now(), { retention: algo.retention, maxDays: algo.maxDays }).map(o => ({ ...o, name: gradeName(o.g), span: fmtSpan(o.minutes, o.days) })) : []))
// подсказка над кнопкой оценки: что будет, если нажать (мышь — навели, клавиатура — фокус, телефон — долгое нажатие)
const hint = useGradeHint(kpBar)
// «Повторяется N-й раз»: у оценки по кнопкам ответ до «Продолжить» ещё не записан (kpHold) — прибавляем его к счётчику
const repItem = computed(() => (st.done && props.track && !props.single && !props.embedded && !props.edit && step.value ? props.itemOf?.(step.value) ?? null : null))
const repHeld = computed(() => kpBar.value)
// у карточки слова, как в колодах, нажатие на оценку сразу открывает следующую; «по смыслу» — оценку можно сменить до «Продолжить»
function grade(g) { st.grade = g; if (rated(step.value)) next() }
function bye() { flushKp(); emit('close') }          // выход из урока: оценка «по смыслу», ждавшая «Продолжить», уходит, пока урок ещё открыт
function flushKp() {
  if (!kpHold) return
  if (rated(kpHold.step)) { if (st.grade == null) { kpHold = null; return } score.all++; if (st.grade > 1) score.ok++ }
  const g = st.grade ?? st.kp?.grade ?? (kpHold.ok ? 3 : 1), a = kpHold; kpHold = null
  emit('answer', { ...a, ok: g > 1, grade: g })          // ok — «зачтено» для навыков, ошибок урока и счётчиков Review; сама оценка — в память экрана (FSRS)
}
// всё объявлено — теперь можно запускать (immediate вызывает setup сразу)
watch([i, () => (props.single || props.embedded ? JSON.stringify(step.value) : list.value)], setup, { immediate: true })     // в конструкторе — заново при каждой правке
watch(() => props.start, (v) => { i.value = v })          // ветка в редакторе: экраны добавили / переставили — этот кадр показывает свой экран
watch(isFinal, (v) => { if (v && !endT.value) { endT.value = Date.now(); emit('done', { ...score, sec: Math.round(spent.value / 1000) }) } }, { immediate: true })          // sec — сумма времён выполнения (24.11.2026)
const onKey = (e) => { if (kpBar.value && /^[1-4]$/.test(e.key) && !/INPUT|TEXTAREA/.test(e.target?.tagName)) { grade(+e.key); return }
  if (!['Tab', 'Shift', 'Control', 'Alt', 'Meta', 'Escape', 'Enter'].includes(e.key)) exStart(); if (e.key === 'Enter' && !props.single && !props.embedded && !/INPUT|TEXTAREA/.test(e.target?.tagName)) isFinal.value ? bye() : next() }
// Тест · упражнения Насти: экран в стиле страницы учебника (кремовая бумага, номер в оранжевом кружке, задание по-английски)
const isBook = computed(() => !isFinal.value && !!step.value?.bk && !!BOOK[step.value.bk])
// «Учебник 1:1» (18.11.2026) — отдельная вкладка: оформление точно как в книге (bs: 'page'); без bs — Настин вид
const isPage = computed(() => isBook.value && step.value?.bs === 'page')
const needCheck = computed(() => !st.done && ((step.value?.kind === 'gap' && !step.value.opts?.length) || !!defOf(step.value?.kind)?.play?.button || step.value?.kind === 'kp' || (step.value?.kind === 'mf' && step.value.mode !== 'info')))
// ---- книжные (экспериментальные): «Найди лишнее» и «Распредели по колонкам» ----
const sortLeft = computed(() => (step.value?.kind !== 'sort' ? 0 : step.value.tw ? st.tw.flat().filter(v => !v.trim()).length : st.order.filter(k => st.place[k] == null).length))
// «Заполни таблицу» (Настя, 18.11.2026): банк слов, образцы зачёркнуты; ученик вписывает форму в колонку — порядок в колонке не важен
const chatKp = computed(() => step.value?.kind === 'kp')          // строка ввода как в чате — в подвале экрана
const canCheck = computed(() => { const k = step.value?.kind, pc = defOf(k)?.play?.canCheck; return k === 'mf' ? mfFields(step.value).length > 0 && mfFields(step.value).every(f => (st.mf[f.k] ?? '').trim()) : k === 'kp' ? true : pc ? pc(step.value, st) : k === 'sort' ? (step.value.tw ? st.tw.flat().length > 0 : (step.value.items?.length ?? 0) > 0) && sortLeft.value === 0 : typedAll.value })
function sortPick(k) { if (!st.done) st.sel = st.sel === k ? null : k }
function sortPut(c) { if (st.done || st.sel == null) return; st.place = { ...st.place, [st.sel]: c }; st.sel = null; hapticTick?.() }
function sortBack(k) { if (st.done) return; const p = { ...st.place }; delete p[k]; st.place = p }
const sortOkAt = (k) => st.place[k] === step.value.items[k].c
function checkAny() {
  const s = step.value; if (st.done || !canCheck.value) return
  freeze()          // «Готово» нажали — время остановилось (проверка ИИ идёт дольше, но в урок это не пишем)
  if (s.kind === 'kp') return kpDone()
  if (rated(s)) { st.done = true; return }          // «Показать перевод»: верно / нет тут не решается
  if (s.kind === 'mf') { st.mfr = mfCheck(s, st.mf); return verdict(st.mfr.all) }
  const pv = defOf(s.kind)?.play?.verdict; if (pv) return verdict(pv(s, st))          // «Найди лишнее»: verdict из def.ts
  if (s.kind === 'sort' && s.tw) { st.twr = twCheck(s, st.tw); return verdict(st.twr.all) }
  if (s.kind === 'sort') return verdict((s.items ?? []).every((_, k) => sortOkAt(k)))
  check()
}
// «Ответ по смыслу» (exercises/kp): итог уже посчитан по ходу речи — «Готово» подводит его сразу (kpResult — exercises/kp/check.js)
function kpDone() { st.text = kpHeard(step.value.id) || st.text; st.kp = kpResult(step.value); verdict(st.kp.ok) }
onMounted(() => { if (!props.mini) addEventListener('keydown', onKey) }); onUnmounted(() => removeEventListener('keydown', onKey))

// ---- Кружки сверху вместо прогрессбара (08.12.2026): как мини-путь урока на карточке Chapter (CourseViewer .lt) ----
// кружок = место в очереди; ошибочный экран встаёт в конец — там кружок с «×2», «×3». Над пройденным — время, над текущим — идёт, пока не «Готово».
// Кружков много — окно вокруг текущего (сколько влезает — по ширине), края гаснут.
const dots = computed(() => !props.single && !props.embedded && !props.mini)
const dotsEl = ref(null), topEl = ref(null), lpEl = ref(null), dotWin = ref(7), backTop = ref(null), backLeft = ref(null); let ro = null
// Общий хедер (08.12.2026): центр первого кружка замеряем — «назад» (внутри .top) и ряд кнопок справа (PresenceBar, fixed) встают ровно на его линию
function measure() {
  const d = dotsEl.value?.querySelector('i'), t = topEl.value; if (!d || !t || !dots.value) return
  const r = d.getBoundingClientRect(), tr = t.getBoundingClientRect(), cy = r.top + r.height / 2
  if (Math.abs((lg.cy ?? -99) - cy) > .4) lg.cy = cy
  backTop.value = cy - tr.top
  // 09.12.2026: «назад» — вровень с левым краем блоков упражнения (содержимое .body), а не уезжает к краю окна или внутрь колонки шапки
  const body = lpEl.value?.querySelector(':scope > .body')
  if (body) { const br = body.getBoundingClientRect(), v = Math.round((br.left + (parseFloat(getComputedStyle(body).paddingLeft) || 0) - tr.left) * 2) / 2; if (backLeft.value !== v) backLeft.value = v }
}
const backSt = computed(() => (dots.value && backTop.value != null ? { top: backTop.value + 'px', marginTop: '0', ...(backLeft.value != null ? { left: backLeft.value + 'px' } : {}) } : null))
onMounted(() => { if (dotsEl.value && typeof ResizeObserver !== 'undefined') { ro = new ResizeObserver(([e]) => { dotWin.value = Math.max(3, Math.min(9, Math.floor(e.contentRect.width / 44))); measure() }); ro.observe(dotsEl.value) }; nextTick(measure); addEventListener('resize', measure) })
onUnmounted(() => { ro?.disconnect(); removeEventListener('resize', measure); lg.cy = null })
watch([i, isFinal], () => nextTick(measure))          // другое упражнение — другая ширина блоков: «назад» встаёт на их край сразу
watch(nowT, measure)          // раз в секунду — на случай, если вёрстка сдвинулась (шрифты, панель графиков)
const cells = computed(() => {
  if (!dots.value) return []
  nowT.value          // тикает раз в секунду — время текущего идёт
  const seen = {}
  return seq.value.map((si, k) => {
    seen[si] = (seen[si] || 0) + 1
    const n = Number(props.steps[si]?.n), s = isFinal.value || k < i.value ? 'd' : k === i.value ? 'c' : ''
    const run = s === 'c' && st.took == null, sec = s === 'd' ? (tm[k] ?? (props.hist?.[props.steps[si]?.id]?.done ? props.hist[props.steps[si].id].sec : undefined)) : s === 'c' ? (st.took ?? (exT0 ? Math.round(exMs() / 1000) : 0)) : null
    return { k, q: Number.isFinite(n) && n > 0 ? n : si + 1, x: seen[si], s, run, t: sec == null ? '' : durExact(sec),
      title: `Упражнение ${Number.isFinite(n) && n > 0 ? n : si + 1}${seen[si] > 1 ? ` · повтор ×${seen[si]}` : ''}${s === 'd' && sec != null ? ` · в урок засчитано ${durExact(sec)}` : s === 'c' ? (run ? ' · время идёт — остановится на «Готово»' : ' · время засчитано') : ''}` }
  })
})
const win = computed(() => {
  const all = cells.value, n = all.length, w = Math.min(dotWin.value, n), c = isFinal.value ? n - 1 : i.value
  const a = Math.max(0, Math.min(c - Math.floor(w / 2), n - w))
  return { list: all.slice(a, a + w), a, l: a > 0, r: a + w < n }
})

// ---- Упражнения-шаблоны (src/exercises): экран рисует шаблон своего типа, плеер даёт ему состояние и действия ----
const edApi = useEdit()
// ответ — зелёный или красный подвал и звук (один раз на ответ)
const fbState = computed(() => (isFinal.value || props.edit ? '' : (checks.value && st.done && right.value) || (step.value?.kind === 'speak' && st.done) ? 'good' : checks.value && st.done && !right.value ? 'bad' : ''))
watch(fbState, (v) => { if (v) sfxResult(v === 'good') })          // в правке на ветке — «изменено» и файлы (от LessonRail)
const ex = computed(() => (isFinal.value ? null : exOf(step.value)))
providePlay(reactive({
  st, src, say, pick, right, later, answer, report, clock: exClock, tap, put, back, rec, said, recToggle, again, setVid: (el) => { vid.value = el },
  fill, check, gapOkAt, sendText, sortPick, sortPut, sortBack, sortOkAt,
  checkAny, canCheck,          // «Ответ по смыслу» (23.11.2026): «Проверить» — в его строке ввода, как «отправить» в чате
  edit: computed(() => props.edit), idle: computed(() => props.idle), mini: computed(() => props.mini),          // mini — миниатюра в меню (шаблон может показать себя «в работе», 24.11.2026)
  single: computed(() => props.single), embedded: computed(() => props.embedded), track: computed(() => props.track),
  favKey, favOn, favToggle,
}))
</script>

<template>
  <div ref="lpEl" class="lp" :class="{ single, embedded, dm: dots, book: isBook, bkpg: isPage, bkqa: isPage && step?.bk === 'bkqa' }">
    <div ref="topEl" class="top">
      <BackButton v-if="closable && closeText" :to="closeText" :style="backSt" @click="bye()" />
      <button v-else-if="closable" class="x" title="Закрыть" :style="backSt" @click="bye()"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18" /></svg></button>
      <div v-if="dots" ref="dotsEl" class="dots" :class="{ ml: win.l, mr: win.r }" :style="{ '--n': win.list.length }" role="img" :aria-label="`Упражнение ${Math.min(i + 1, cells.length)} из ${cells.length}`">
        <div v-for="c in win.list" :key="c.k" class="lc" :class="[c.s, { f: c.k === win.a }]" :title="c.title"><b aria-hidden="true" /><i :class="{ lg: c.t.length > 4 }">{{ c.t }}<em v-if="c.x > 1" class="xn">×{{ c.x }}</em></i></div>
      </div>
      <div v-else class="pb"><i :style="{ width: (isFinal ? 100 : pct) + '%' }" /></div>
    </div>
    <div v-if="isBook && !edit" class="bkh"><b>{{ step.bn || BOOK[step.bk].n }}</b><span>{{ step.head || BOOK[step.bk].en }}</span></div>
    <!-- в правке: номер (свой, по книге) и задание по-английски — на тех же местах -->
    <div v-else-if="isBook" class="bkh"><input v-model.number="step.bn" class="exf bn" type="number" min="1" max="99" :placeholder="String(BOOK[step.bk].n)" title="Номер задания — как в учебнике (Exercise 3 → 3). Нажмите и впишите свой" @input="edApi.changed()" /><textarea v-model="step.head" class="exf bt" rows="1" :placeholder="BOOK[step.bk].en" title="Задание — как в учебнике" @input="edApi.changed()" /></div>

    <!-- Итог урока -->
    <div v-if="isFinal" class="body fin">
      <svg class="thumb" viewBox="0 0 64 64"><circle cx="32" cy="32" r="30" fill="var(--yellow)" /><path d="M20 30h7l6-12c3 0 4.5 2 4 5l-1.5 6H45a3.5 3.5 0 0 1 3.4 4.3l-3 11A4 4 0 0 1 41.5 47H27l-7-2z" fill="#fff" /><rect x="15" y="29" width="7" height="18" rx="2" fill="#fff" /></svg>
      <h2>Отлично{{ name ? ', ' + name : '' }}!</h2>
      <div class="tiles"><div><small>Время</small><b>{{ single || (embedded && !stats) ? '—' : time }}</b></div><div><small>Верно</small><b>{{ single || (embedded && !stats) ? '—' : acc + '%' }}</b></div><div><small>Экранов</small><b>{{ steps.length }}</b></div></div>
      <!-- слова урока так, как они легли в Review: уровень и как изменилась память (FSRS: стабильность в днях) — сверять с разделом Review -->
      <div v-if="review?.length" class="wl rvw">
        <div class="wh">Слова урока → Review<span class="rsum">окрепло {{ review.filter(x => x.before != null && x.now > x.before).length }} · новых {{ review.filter(x => x.before == null).length }} · ослабло {{ review.filter(x => x.before != null && x.now < x.before).length }}</span></div>
        <div v-for="x in review" :key="x.key" class="wr rv">
          <button v-if="x.audio" class="say" title="Послушать" @click="say(x.audio)"><svg viewBox="0 0 24 24"><path d="M5 9.5h3l4-3.5v12l-4-3.5H5z" /><path d="M15.5 9a4 4 0 0 1 0 6" /></svg></button><span v-else class="say no" />
          <span class="rt"><b>{{ x.text }}</b><small>{{ x.kind === 'phrase' ? 'Фраза' : 'Слово' }}{{ x.tr ? ' · ' + x.tr : '' }}{{ x.next ? ` · повтор через ${x.next} дн` : '' }}</small></span>
          <span class="rs" :class="x.lv"><i :class="{ f: x.now != null }" /><i :class="{ f: x.lv !== 'weak' }" /><i :class="{ f: x.lv === 'strong' }" />{{ x.now == null ? 'Новое' : { weak: 'Слабое', medium: 'Среднее', strong: 'Сильное' }[x.lv] }}</span>
          <span class="rd" :class="x.before == null ? 'nw' : x.now > x.before ? 'up' : x.now < x.before ? 'dn' : ''" title="Память (стабильность): за сколько дней вероятность вспомнить упадёт до 90 %">{{ x.now == null ? 'новое' : x.before == null ? `новое · память ${dn(x.now)}` : x.now === x.before ? `память ${dn(x.now)} · без изм.` : `${dn(x.before)} → ${dn(x.now)} ${x.now > x.before ? '↑' : '↓'}` }}</span>
          <!-- журнал: каждый экран урока, где было слово, и какой после него стала память -->
          <span v-if="x.log?.length" class="rlog"><span v-for="(e, n) in x.log" :key="n" :class="e.ok === true ? 'ly' : e.ok === false ? 'lx' : ''">{{ e.ex }}: {{ e.ok === true ? 'верно' : e.ok === false ? 'ошибка' : 'встретилось' }}{{ e.ok !== null && e.now != null ? ` → ${dn(e.now)}` : '' }}</span></span>
        </div>
      </div>
      <!-- что уйдёт в чекпоинт Chapter -->
      <div v-if="ckLog" class="wl ckl">
        <div class="wh">В чекпоинт Chapter<span v-if="!ckLog.none" class="rsum">«{{ ckLog.title }}»</span></div>
        <p v-if="ckLog.none" class="ckn">В этой Chapter нет чекпоинта — ошибки никуда не уходят.</p>
        <p v-else-if="!ckLog.items.length" class="ckn">Ошибок нет — в чекпоинт ничего не добавится (без ошибок он соберётся из заданий уроков Chapter).</p>
        <div v-for="c in ckLog.items" v-else :key="c.id" class="wr ck"><span class="ckx">!</span><b>{{ c.ex }}</b><small>{{ c.w }}</small></div>
      </div>
      <div v-else-if="words.length" class="wl">
        <div class="wh">Слова урока</div>
        <div v-for="x in words" :key="x.w" class="wr"><button v-if="x.a" class="say" title="Послушать" @click="say(x.a)"><svg viewBox="0 0 24 24"><path d="M5 9.5h3l4-3.5v12l-4-3.5H5z" /><path d="M15.5 9a4 4 0 0 1 0 6" /></svg></button><span v-else class="say no" /><b>{{ x.w }}</b><small>{{ x.t }}</small></div>
      </div>
    </div>

    <!-- Экран — шаблон своего типа: разметка в src/exercises/<тип>/ (одна и для ученика, и для правки) -->
    <div v-else-if="ex" class="body" :class="['x-' + step.kind, { tw: step.kind === 'sort' && step.tw }]" @pointerdown.capture="onPress" @click.capture="onPress"><component :is="ex.view" :step="step" /></div>

    <!-- Снизу: результат и «Продолжить»; в правке — подвал ветки (время экрана, кнопки типа, «Сохранить») -->
    <slot v-if="edit" name="foot" />
    <div v-else class="foot" :class="[fbState, { deck: rated(step) }]" @pointerdown.capture="onPress" @click.capture="onPress">
      <!-- как в Busuu: подвал выезжает зелёным или красным, значок ✓ / ✕ «выпрыгивает», звук — useSfx (выключается в Профиле) -->
      <span v-if="fbState" :key="fbState + i" class="mk" aria-hidden="true"><svg v-if="fbState === 'good'" viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg><svg v-else viewBox="0 0 24 24"><path d="M7 7l10 10M17 7L7 17" /></svg></span>
      <span class="fb"><component :is="ex.view" v-if="ex" :step="step" part="fb" /><RepeatHist v-if="repItem || repHeld" :key="step.id" :item="repItem" :held="repHeld" :took="st.took" :cfg="{ retention: algo.retention, maxDays: algo.maxDays }" /><small v-if="st.took != null && st.done && !single && !embedded" class="ftk" title="Время выполнения до результата: в голосовых и текстовых — с первого нажатия, в остальных — с открытия упражнения (скрытая вкладка не считается). Оно и пишется в журнал; урок — сумма таких времён">время выполнения — {{ tookT }}</small></span>
      <button v-if="canLater && (!st.done || needGrade)" type="button" class="lat" title="Повторю позже — без оценки" @click="postpone">Позже</button>
      <span v-if="kpBar" class="grs" role="group" aria-label="Как вспомнилось"><button v-for="o in kpOpts" :key="o.g" type="button" class="gb" :class="['g' + o.g, { on: kpCur === o.g, sug: st.kp?.grade === o.g }]" :aria-describedby="hint.at.value?.g === o.g ? 'grade-hint' : undefined" @pointerenter="hint.enter(o.g, $event)" @pointerleave="hint.leave" @pointerdown="hint.down(o.g, $event)" @pointerup="hint.up" @pointercancel="hint.up" @focus="hint.focus(o.g, $event)" @blur="hint.hide" @contextmenu.prevent @click="hint.click(o.g, $event, rated(step)) && grade(o.g)"><b>{{ o.name }}</b><small>{{ o.span }}</small></button></span>
      <GradeHint v-if="kpBar && hint.at.value" :key="step.id" :g="hint.at.value.g" :anchor="hint.at.value.el" :mem="mem?.(step)" :cfg="{ retention: algo.retention, maxDays: algo.maxDays }" />
      <template v-if="embedded && isFinal"><button class="go ghost" @click="emit('restart')">↺ Заново</button><button class="go" @click="emit('full')">Во весь экран</button></template>
      <template v-else-if="needCheck && !single && chatKp" />          <!-- «Ответ по смыслу»: «Проверить» внутри строки ввода (Kp.vue) -->
      <button v-else-if="needCheck && !single" class="go" :disabled="!canCheck" @click="checkAny">{{ defOf(step.kind)?.play?.checkText ?? 'Проверить' }}</button>
      <button v-else-if="embedded" class="go" :disabled="!st.done" @click="next">Продолжить</button>
      <button v-else-if="isFinal" class="go" @click="bye()">{{ single ? 'Так увидит ученик' : 'Готово' }}</button>
      <button v-else-if="!(kpBar && rated(step))" class="go" data-next :disabled="(!st.done || needGrade) && !single" @click="next">{{ single ? 'Так увидит ученик' : 'Продолжить' }}</button>
    </div>
    <WordPop v-if="track && !edit && !isFinal && lpEl" :key="step?.id" :root="lpEl" @add="emit('word', $event)" />
  </div>
</template>

<style scoped>
.ftk { display: block; margin-top: 2px; font-size: 12px; font-weight: 700; opacity: .75; font-variant-numeric: tabular-nums }
.lp { position: relative; display: flex; flex-direction: column; height: 100%; background: var(--card); color: var(--text); font-family: var(--font); user-select: none }
.top { display: flex; align-items: center; gap: 12px; padding: 18px 22px 6px; max-width: 640px; width: 100%; margin: 0 auto; box-sizing: border-box }
.x { flex: none; width: 32px; height: 32px; border: 0; background: none; border-radius: 8px; cursor: pointer; display: grid; place-items: center } .x:hover { background: var(--surface) }
.x svg { width: 20px; height: 20px; stroke: var(--hint); stroke-width: 2.6; stroke-linecap: round }
/* кружки — стиль мини-пути с карточки Chapter (CourseViewer .lt / .lc): серые — впереди, зелёные с кольцом — пройдены, оранжевый — текущий */
.dots { container-type: inline-size; flex: 1; min-width: 0; box-sizing: border-box; padding: 0 6px 4px; display: grid; grid-template-columns: repeat(var(--n), minmax(0, 1fr)) }
.dots.ml { -webkit-mask-image: linear-gradient(90deg, transparent, #000 16%); mask-image: linear-gradient(90deg, transparent, #000 16%) }
.dots.mr { -webkit-mask-image: linear-gradient(270deg, transparent, #000 16%); mask-image: linear-gradient(270deg, transparent, #000 16%) }
.dots.ml.mr { -webkit-mask-image: linear-gradient(90deg, transparent, #000 16%, #000 84%, transparent); mask-image: linear-gradient(90deg, transparent, #000 16%, #000 84%, transparent) }
.lc { --dot: clamp(24px, calc(100cqw / var(--n) - 14px), 36px); position: relative; min-width: 0; display: grid; justify-items: center; gap: 2px }
.lc b { width: 100%; height: 14px; overflow: hidden; text-align: center; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; font-weight: 800; line-height: 14px; color: var(--text); font-variant-numeric: tabular-nums }
.lc b.run { color: #e08600 } .lc b.stop { color: #0f7f52 }
.lc i { position: relative; z-index: 1; display: grid; place-items: center; width: var(--dot); height: var(--dot); box-sizing: border-box; border: 2.5px solid var(--border); border-radius: 50%; background: var(--surface); color: #b7b7b7; font-size: clamp(10px, calc(var(--dot) * .3), 12px); font-style: normal; font-weight: 800; font-variant-numeric: tabular-nums; white-space: nowrap; transition: background .2s, box-shadow .2s }
.lc i.lg { font-size: 10px; letter-spacing: -.03em }          /* 09.12.2026: время внутри кружка по центру; «10:05» — чуть мельче */
.lc::before { content: ''; position: absolute; top: calc(16px + var(--dot) / 2 - 2px); left: -50%; width: 100%; height: 4px; border-radius: 2px; background: var(--border) } .lc.f::before { display: none }
.lc.d i { border-color: transparent; background: var(--green, #58cc02); color: #fff; box-shadow: 0 0 0 2px var(--card), 0 0 0 4px #1fbe78 } .lc.d::before, .lc.c::before { background: #1fbe78 }
.lc.c i { border-color: transparent; background: #ff9600; color: #fff; box-shadow: 0 0 0 2px var(--card), 0 0 0 4px #ff9600, 0 0 0 5px rgba(255, 150, 0, .2) }
.xn { position: absolute; top: -7px; right: -10px; padding: 0 3px; border-radius: 7px; background: #7b4df0; color: #fff; font-size: 9px; font-style: normal; font-weight: 900; line-height: 12px; box-shadow: 0 0 0 1.5px var(--card) }          /* повтор: ×2 — упражнение проходят во второй раз */
.pb { flex: 1; height: 10px; border-radius: 6px; background: #e8e8e8; overflow: hidden } .pb i { display: block; height: 100%; border-radius: 6px; background: #1fbe78; transition: width .3s }
.body { flex: 1; overflow-y: auto; display: flex; flex-direction: column; align-items: stretch; gap: 14px; width: 100%; max-width: 520px; margin: 0 auto; padding: 14px 22px 24px; box-sizing: border-box }
.aw { align-self: stretch }
.mine { background: #1fbe78 }
.err { margin: 0; text-align: center; color: var(--red-d); font-size: 13px; font-weight: 700 }
.fs { font-weight: 700 } .fb small { color: var(--hint); font-weight: 600; font-size: 12px } .fn { margin-top: 2px } .fb .lt { color: #ff9600; font-weight: 800 }
/* итог */
.fin { align-items: center; text-align: center } .thumb { width: 72px; height: 72px; margin-top: 10px }
.fin h2 { margin: 0; font-size: 22px }
.tiles { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; width: 100%; max-width: 340px }
.tiles div { display: grid; gap: 2px; padding: 10px 6px; border: 1px solid var(--border); border-radius: 12px } .tiles small { font-size: 11px; color: var(--hint); font-weight: 700 } .tiles b { font-size: 17px }
.wl { width: 100%; display: grid; gap: 6px; text-align: left } .wh { font-size: 12px; font-weight: 800; color: var(--hint); text-transform: uppercase; letter-spacing: .3px }
.wr { display: grid; grid-template-columns: 30px auto 1fr; align-items: center; gap: 8px; padding: 8px 10px; border-radius: 10px; background: var(--surface) }
.wr b { font-size: 14px } .wr small { font-size: 12px; color: var(--hint); font-weight: 600 }
.wr.rv .rlog { grid-column: 2 / -1; display: flex; flex-wrap: wrap; gap: 4px } .rlog span { flex: none; white-space: nowrap; font-size: 11px; font-weight: 800; padding: 1px 7px; border-radius: 7px; background: var(--border); color: var(--hint) } .rlog .ly { background: #e3f6d5; color: #3d8c00 } .rlog .lx { background: #ffe1e1; color: #c62828 }          /* не .x — так называется крестик закрытия */
.ckn { margin: 0; font-size: 13px; font-weight: 700; color: var(--hint) } .wr.ck { grid-template-columns: 24px auto 1fr } .ckx { width: 22px; height: 22px; border-radius: 50%; display: grid; place-items: center; background: #9747ff; color: #fff; font-size: 12px; font-weight: 900 }
.wh .rsum { margin-left: 8px; text-transform: none; letter-spacing: 0; font-weight: 700 }
.wr.rv { grid-template-columns: 30px minmax(0, 1fr) auto auto; gap: 10px } .rt { display: grid; min-width: 0 } .rt b { overflow-wrap: anywhere }
.rs { display: flex; align-items: flex-end; gap: 2px; font-size: 12px; font-weight: 800; white-space: nowrap } .rs i { width: 4px; border-radius: 1px; background: #dfe2e6 } .rs i:nth-child(1) { height: 6px } .rs i:nth-child(2) { height: 9px } .rs i:nth-child(3) { height: 12px; margin-right: 5px }
.rs.weak i.f { background: #ff4b4b } .rs.medium i.f { background: #ff9600 } .rs.strong i.f { background: #58cc02 }
.rd { min-width: 82px; text-align: right; font-size: 12px; font-weight: 900; color: var(--hint); white-space: nowrap } .rd.up { color: #3d8c00 } .rd.dn { color: #d32f2f }
@media (max-width: 480px) { .wr.rv { grid-template-columns: 30px minmax(0, 1fr) auto; row-gap: 2px } .wr.rv .rd { grid-column: 2 / -1; text-align: left; min-width: 0 } }
.say { width: 28px; height: 28px; border: 0; border-radius: 50%; background: var(--card); display: grid; place-items: center; cursor: pointer; padding: 0 } .say.no { background: none }
.say svg { width: 16px; height: 16px; fill: none; stroke: var(--blue); stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round }
/* низ */
.foot { position: relative; display: flex; align-items: center; gap: 12px; padding: 14px 22px; border-top: 1px solid var(--border); background: var(--card); transition: background .15s }
.foot.good { background: #e3fbef } .foot.bad { background: var(--red-l) }
/* ответ, как в Busuu: подвал мягко выезжает снизу, значок ✓ / ✕ «выпрыгивает» (✕ — с дрожью) */
.foot.good, .foot.bad { animation: fup .28s cubic-bezier(.2, .9, .3, 1.2) }
@keyframes fup { from { transform: translateY(14px); opacity: .4 } to { transform: none; opacity: 1 } }
.mk { flex: none; display: grid; place-items: center; width: 34px; height: 34px; border-radius: 50%; background: #1fbe78; color: #fff; animation: mkpop .42s cubic-bezier(.2, .9, .3, 1.4) both }
.foot.bad .mk { background: var(--red, #ff4b4b); animation: mkpop .42s cubic-bezier(.2, .9, .3, 1.4) both, mkno .32s .3s }
.mk svg { width: 20px; height: 20px; fill: none; stroke: currentColor; stroke-width: 3; stroke-linecap: round; stroke-linejoin: round }
.foot.good .mk svg path { stroke-dasharray: 22; stroke-dashoffset: 22; animation: mkdraw .3s .12s ease-out forwards }
@keyframes mkpop { 0% { transform: scale(.3); opacity: 0 } 60% { transform: scale(1.15); opacity: 1 } 100% { transform: scale(1) } }
@keyframes mkdraw { to { stroke-dashoffset: 0 } }
@keyframes mkno { 25% { transform: translateX(-3px) } 75% { transform: translateX(3px) } }
.lp:not(.embedded):not(.single) .mk { width: 40px; height: 40px } .lp:not(.embedded):not(.single) .mk svg { width: 24px; height: 24px }
@media (prefers-reduced-motion: reduce) { .foot.good, .foot.bad, .mk, .foot.good .mk svg path, .foot.bad .mk { animation: none; stroke-dashoffset: 0 } }
.fb { flex: 1; display: grid; font-size: 14px } .foot.good .fb b { color: #128a55 } .foot.bad .fb b { color: var(--red-d) }
.foot.good .fb :deep(b:not(.rhp *)) { color: #128a55 } .foot.bad .fb :deep(b:not(.rhp *)) { color: var(--red-d) } .fb :deep(small) { color: var(--hint); font-weight: 600; font-size: 12px } .fb :deep(.lt) { color: #ff9600; font-weight: 800 } .fb :deep(.fs) { font-weight: 700 } .fb :deep(.fn) { margin-top: 2px } .fb :deep(.left) { color: var(--hint) } .lp.book .fb :deep(.fs) { font-family: 'Segoe Print', 'Bradley Hand', 'Comic Sans MS', cursive; color: #185fa5 }          /* строка ответа от шаблона упражнения (src/exercises) */
.go { border: 0; border-radius: 22px; padding: 11px 26px; background: var(--blue); color: #fff; font: inherit; font-size: 15px; font-weight: 800; cursor: pointer }
.go:disabled { background: var(--border); color: var(--hint-2); cursor: not-allowed }
/* «Ответ по смыслу»: 4 кнопки оценки FSRS (как в «Словах») — подсвечена та, что подсказал процент; нажал другую — уйдёт она */
.grs { display: flex; gap: 6px }
.gb { display: grid; gap: 1px; min-width: 78px; padding: 6px 10px; border: 2px solid transparent; border-radius: 14px; background: var(--surface); font: inherit; text-align: center; line-height: 1.2; cursor: pointer; transition: background .12s, border-color .12s }
.lat { flex: none; min-height: 44px; padding: 0 18px; border: 2px solid var(--border); border-radius: 22px; background: transparent; color: var(--hint); font: inherit; font-size: 14px; font-weight: 800; cursor: pointer }
.foot.deck .lat { height: 54px; border-radius: 12px }
.gb { -webkit-user-select: none; user-select: none; -webkit-touch-callout: none }          /* долгое нажатие открывает подсказку, а не выделяет текст */
.gb b { font-size: 13px; font-weight: 800 } .gb small { font-size: 11px; font-weight: 600; color: var(--hint) }
.gb.g1 b { color: var(--red-d, #d33) } .gb.g2 b { color: #c77800 } .gb.g3 b { color: #128a55 } .gb.g4 b { color: var(--blue-d, #1c7ed6) }
.gb.g1.on { border-color: var(--red, #ff4b4b); background: var(--red-l, #ffe5e5) } .gb.g2.on { border-color: #ff9600; background: #fff1dc } .gb.g3.on { border-color: #2dbd7e; background: #e3fbef } .gb.g4.on { border-color: var(--blue, #1cb0f6); background: #e0f4ff }
@media (max-width: 720px) { .foot:has(.grs) { flex-wrap: wrap } .grs { order: 5; flex: 1 1 100% } .gb { flex: 1; min-width: 0 } }
.single .go { background: var(--surface); color: var(--hint); cursor: default; font-size: 13px; padding: 9px 16px }
.single .top { padding-top: 14px }
/* «назад» — такой же круглый 36px, как кнопки справа (PresenceBar .cur): общий хедер — назад · кружки урока · ряд кнопок */
/* «назад» — та же квадратная кнопка в рамке, что везде (BackButton); здесь свой стиль только у крестика */
.lp.dm .top > .x { flex: none; display: grid; place-items: center; width: 36px; height: 36px; padding: 0; border: 0; border-radius: 50%; background: var(--card); color: var(--hint); box-shadow: 0 2px 10px rgba(0, 0, 0, .1), 0 0 0 1px rgba(0, 0, 0, .04); cursor: pointer }
.lp.dm .top > .x:hover { background: var(--card); color: var(--text) }
.lp.dm .top > .x svg { width: 18px; height: 18px }
.lp.dm .top { align-items: flex-end; padding-top: 8px; padding-bottom: 2px } .lp.dm .top > :first-child:not(.dots) { margin-bottom: 4px }
.lp.dm:not(.embedded):not(.single) .top { position: relative; padding-top: 2px; padding-bottom: 0 }          /* высота шапки одна при любой ширине (раньше до 900px было 8px + 2px — шапка выше) */
.lp.dm:not(.embedded):not(.single) .body { padding-top: 12px }
.lp.dm:not(.embedded):not(.single) .top > :first-child:not(.dots) { position: absolute; left: 22px; top: 50%; margin: 0; translate: 0 -50% }          /* «назад» не в потоке шапки: left/top приходят замером (backSt) — край блоков и центр кружков */
@media (max-width: 899.98px) { .lp.dm:not(.embedded):not(.single) .dots { margin: 0 44px } }          /* кнопка вышла из потока — кружкам оставляем место по бокам, чтобы не наезжали на неё */
/* Во весь экран на компьютере — крупно, как в Busuu */
@media (min-width: 900px) {
  /* как в Busuu: полоска прогресса по центру, 500px; «назад» — у края экрана */
  .lp:not(.embedded):not(.single) .top { position: relative; max-width: none; justify-content: center; padding: 28px 24px 6px }
  .lp:not(.embedded):not(.single) .top > :first-child:not(.pb):not(.dots) { position: absolute; left: 24px; top: 50%; margin-top: 11px; translate: 0 -50% }
  .lp:not(.embedded):not(.single) .dots { flex: none; width: 500px; max-width: max(180px, calc(100% - 140px)) }
  .lp.dm:not(.embedded):not(.single) .top { padding-top: 2px; padding-bottom: 0 }
  .lp.dm:not(.embedded):not(.single) .body { padding-top: 12px }          /* хедер прижат кверху — и экран упражнения подтянут ближе */
  .lp.dm:not(.embedded):not(.single) .top > :first-child:not(.dots) { margin-top: 11px }          /* «назад» — на уровне кружков, а не подписей времени */
  .lp:not(.embedded):not(.single) .pb { flex: none; width: 500px; max-width: calc(100% - 140px); height: 12px }
  .lp:not(.embedded):not(.single) .body { max-width: 760px; gap: 18px; padding-top: 22px }
  .lp:not(.embedded):not(.single) :deep(.ap) { height: 40px; border-radius: 20px; padding: 0 10px 0 8px; gap: 12px }
  .lp:not(.embedded):not(.single) :deep(.ap .pp) { width: 30px; height: 30px } .lp:not(.embedded):not(.single) :deep(.ap .pp svg) { width: 20px; height: 20px }
  .lp:not(.embedded):not(.single) :deep(.ap .sp) { font-size: 12px }
  .lp:not(.embedded):not(.single) .foot { padding: 18px max(24px, calc(50% - 560px)) } .lp:not(.embedded):not(.single) .fb { font-size: 16px }
  .lp:not(.embedded):not(.single) .go { min-width: 200px; padding: 15px 34px; font-size: 17px; border-radius: 26px }
}
/* 1024+: «назад», кружки урока и ряд круглых кнопок справа (PresenceBar, класс lpo) — на одной линии: центр = 44px от верха */
@media (min-width: 1024px) { .lp.dm:not(.embedded):not(.single) .dots { max-width: max(180px, calc(100% - 720px)) }          /* справа ряд кнопок (~330px) — кружки не заезжают под него; сколько влезет, столько и показываем */
  .lp.dm:not(.embedded):not(.single) .top > :first-child:not(.dots) { margin-top: 0; left: 14px } }          /* top — замер (backSt) */
.embedded { height: auto; border-radius: inherit; container: lpc / inline-size }          /* экран на ветке — «телефон» 390 px: @container lpc (max-width: 560px) вместо @media (окно браузера) */ .embedded .body { flex: none; overflow: visible; padding: 10px 22px 20px } .embedded .top { padding: 16px 110px 4px } .embedded .foot { padding: 10px 22px }
.embedded .go { padding: 9px 22px; font-size: 14px } .go.ghost { background: var(--surface); color: var(--text); margin-right: auto }
.embedded .pb i { transition: width .5s ease }


/* ---- Тест · упражнения Насти: как страница учебника ---- */
.lp.book { background: #fffdf6; font-family: Arial, Helvetica, sans-serif; color: #2c2c2a }
.lp.book .pb { background: #ece6d6 }
.bkh { display: flex; align-items: flex-start; gap: 9px; width: 100%; max-width: 520px; margin: 8px auto 0; padding: 0 22px; box-sizing: border-box; font-size: 16px; font-weight: 700; line-height: 1.3 }
.bkh b { flex: none; display: grid; place-items: center; width: 26px; height: 26px; margin-top: -2px; border-radius: 50%; background: #f0997b; color: #4a1b0c; font-size: 14px }
.lp.book .foot { background: transparent; border-top-color: #ece6d6 }
.lp.book .fs { font-family: 'Segoe Print', 'Bradley Hand', 'Comic Sans MS', cursive; color: #185fa5 }
.embedded .bkh { padding: 0 22px }          /* шапка учебника — по краю текста, как в правке (LessonRail .card.book .bkh) */
.lp.book .foot { font-family: var(--font) }          /* кнопки — как во всём приложении */
.lp.book .foot, .lp.book .foot button { font-family: var(--font) }

/* ---- Как в учебнике, вид 2 (18.11.2026): белая страница, всё — как в книге; по одному пункту на экран ---- */
.lp.book.bkpg { background: #fff; color: #231f20 }
.lp.book.bkpg .bkh b { border: 1.5px solid #d85a30; background: #f0997b; color: #231f20 }
/* шапка учебника в правке: номер — в том же кружке, задание — на месте текста */
.bkh .bn { flex: none; width: 26px; height: 26px; margin-top: -2px; padding: 0; border-radius: 50%; background: #f0997b; box-shadow: none; color: #4a1b0c; text-align: center; font-size: 14px; font-weight: 700; cursor: text; -moz-appearance: textfield; field-sizing: fixed }
.bkh .bn::-webkit-inner-spin-button, .bkh .bn::-webkit-outer-spin-button { -webkit-appearance: none }
.bkh .bn::placeholder { color: #4a1b0c } .bkh .bn:hover { box-shadow: 0 0 0 3px rgba(13, 153, 255, .35) } .bkh .bn:focus { box-shadow: 0 0 0 3px #0d99ff }
.bkh .bt { flex: 1; text-align: left; font-weight: 700; line-height: 1.3 } .bkh .bt::placeholder { color: #2c2c2a }
.lp.book.bkpg .bkh .bn { border: 1.5px solid #d85a30; color: #231f20 }
/* карточка слова — кнопки как в колодах (StudySession): во всю ширину, серые плитки, цветное только название */
.foot.deck { justify-content: center; border-top: 0 }
.foot.deck .fb { display: none }
.foot.deck .go, .foot.deck .grs { flex: 0 1 920px; height: 54px; border-radius: 12px }
.foot.deck .go { padding: 0; background: var(--group); color: var(--text) }
.foot.deck .grs { order: 0; display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px }
.foot.deck .gb { min-width: 0; align-content: center; padding: 0 4px; border: 0; border-radius: 12px; background: var(--group); font-weight: 800 }
.foot.deck .gb b { font-size: 15px } .foot.deck .gb:hover { filter: brightness(.96) }
.foot.deck .gb.g1 b { color: var(--red) } .foot.deck .gb.g2 b { color: var(--orange-d) } .foot.deck .gb.g3 b { color: var(--green-d) } .foot.deck .gb.g4 b { color: var(--blue) }
</style>
