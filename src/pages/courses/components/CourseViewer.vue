<script setup>
// «Как видит ученик»: просмотрщик курсов на вкладке «Курсы». Курс — тем же рельсом, что в редакторе (юниты с процентом,
// кружки заданий с теми же значками, «Сейчас»). Нажал урок — он запускается во весь экран, как в Busuu; кружок и фото — тоже во весь экран.
// Ничего не правит: править — «Открыть в редакторе». Курсы — с сервера (без сервера — один курс из этого браузера, как в редакторе).
import { ref, reactive, computed, watch, nextTick, onMounted, onUnmounted, provide } from 'vue'
import { useLater } from '../../../composables/useLater'
import { useCourseScroll } from '../../../composables/useCourseScroll'
import { useRouter, useRoute } from 'vue-router'
import { API, apiRequest, fb, isDemo } from '../../../firebase'
import { theme } from '../../../composables/useTelegram'
import { useCourseMedia } from '../../../composables/useCourseMedia'
import LessonPlayer from './LessonPlayer.vue'
import { makeRunLog, saveLocal, readLocal, isDone, durExact } from '../../../utils/runlog'
import { readLT, addLT, viewLT, dayLT, allLT, repeatSecs, runWord } from '../lessonTime'
import { lg } from '../../../composables/useLessonGraphs'
import { setPresets } from '../../../exercises/presets'
import ReviewChart from '../../review/components/ReviewChart.vue'
import { topicById, detectTopic, wordsOnly, screenKey } from '../../../utils/skills'
import WordNow from './WordNow.vue'
import { recordStep, addWord, answerWord, syncReview, review, algo } from '../../review/store'
import { hitsOf, keyOf, memOf, stateOf, levelOf, exName, replay, gradeName, itemKind } from '../../review/utils'
import { askable } from '../../../utils/practice'
import { useAuthStore } from '../../../stores/auth'
import { ask } from '../../../composables/useDialog'
import { showToast } from '../../../composables/useToast'
import BackButton from '../../../components/BackButton.vue'
import { INTERACTIVE, stepIssue, lessonMin, isGraded } from '../../../utils/lesson'
import { practiceSteps } from '../../../utils/practice'

const router = useRouter(), route = useRoute()
// где ты в курсе — в адресе (#/path?c=курс&l=задание&s=экран): перезагрузил страницу — открыт тот же урок на том же экране.
// В карточке ученика (of) адрес не трогаем.
const urlOn = () => !props.of
const startAt = ref(0), histSnap = ref(null)          // histSnap — время по экранам за сегодня ДО этого захода (для плеера)
let qNow = null                                // последний записанный адрес: router.replace асинхронный, route.query отстаёт
const setQ = (q) => { if (!urlOn()) return; const next = { ...(qNow ?? route.query), ...q }; qNow = next; for (const k in next) if (next[k] == null || next[k] === '') delete next[k]; router.replace({ query: next }).catch(() => {}) }
const online = !isDemo && !!API && !!fb
const LOCAL = 'tma.courseRail.v1'
const props = defineProps({
  id: { type: String, default: null },                // выбранный курс (из списка курсов)
  student: Boolean,                                   // ученик проходит свой назначенный курс: свой прогресс с сервера (server/learn.ts)
  of: { type: Object, default: null },                // карточка ученика у преподавателя: его прохождение { done, lessons } — путь, как его видит ученик
})          // выбранный курс (из списка курсов)
const course = ref(null), err = ref(''), loading = ref(false)
const onEsc = (e) => { if (e.key !== 'Escape') return; if (open.value) open.value = null; else peek.value = null }
// нажали мимо карточки урока — она закрывается
const onDown = (e) => { if (peek.value && !e.target.closest?.('.pv, .vrow.peek, .rpt')) peek.value = null }
const auth = useAuthStore()
onMounted(() => { syncReview(auth.user?.id); addEventListener('keydown', onEsc); addEventListener('pointerdown', onDown) })
onUnmounted(() => { removeEventListener('keydown', onEsc); removeEventListener('pointerdown', onDown); lockPage(false) })

// типы заданий — как в редакторе курса
const T = {
  unit: { t: 'Chapter', c: 'var(--green)' },
  lesson: { t: 'Урок', c: 'var(--green)', d: 'var(--green-d)', ic: '<circle cx="12" cy="12" r="8"/><path d="M9 12.3l2 2 4-4"/>' },
  words: { t: 'Слова', c: 'var(--blue)', d: 'var(--blue-d)', ic: '<rect x="4" y="7" width="12" height="13" rx="2.5"/><path d="M8 4h9.5A2.5 2.5 0 0 1 20 6.5V16"/>' },
  hw: { t: 'Домашка', c: '#2ec4b6', d: '#1f9e93', ic: '<path d="M14.6 6.1l3.3 3.3"/><path d="M4.5 19.5l.8-3.9 10.4-10.4a2 2 0 0 1 2.9 0l.2.2a2 2 0 0 1 0 2.9L8.4 18.7z"/>' },
  test: { t: 'Тест', c: 'var(--orange)', d: 'var(--orange-d)', ic: '<path d="M12 3.8l2.4 4.9 5.4.8-3.9 3.8.9 5.4L12 16.1l-4.8 2.6.9-5.4-3.9-3.8 5.4-.8z"/>' },
  tutor: { t: 'С репетитором', c: 'var(--purple)', d: 'var(--purple-d)', ic: '<rect x="3.5" y="6.5" width="12" height="11" rx="2.5"/><path d="M15.5 10.5l5-3v9l-5-3z"/>' },
  video: { t: 'Кружок', c: '#2aabee', d: '#1a8bc9', ic: '<circle cx="12" cy="12" r="8.5"/><path d="M10.3 9.2v5.6l4.6-2.8z" fill="currentColor"/>' },
  photo: { t: 'Фото', c: '#ff6fb1', d: '#e0478f', ic: '<rect x="3.5" y="5" width="17" height="14" rx="3"/><circle cx="9" cy="10" r="1.8"/><path d="M20.5 16l-5-5-8.5 8"/>' },
  checkpoint: { t: 'Чекпоинт', c: '#ff9f1a', d: '#e07f00', ic: '<path d="M6 21V4"/><path d="M6 4.5h11l-2.2 3.7L17 12H6"/>' },
  reward: { t: 'Награда', c: 'var(--yellow)', d: 'var(--yellow-d)', ic: '<path d="M8 4.5h8v5.5a4 4 0 0 1-8 0z"/><path d="M8 6.5H4.5v.8A3.7 3.7 0 0 0 8 11M16 6.5h3.5v.8A3.7 3.7 0 0 1 16 11"/><path d="M12 14v4M8.5 20h7"/>' },
}
const plural = (n, one, few, many) => (n % 10 === 1 && n % 100 !== 11 ? one : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? few : many)
const screens = (n) => `${n} ${n % 10 === 1 && n % 100 !== 11 ? 'экран' : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? 'экрана' : 'экранов'}`
const state = (x) => (x.n < done.value ? 'done' : x.n === done.value ? 'current' : 'todo')

async function loadCourse(id) {
  scroll.pause(); open.value = null; peek.value = null; course.value = null; if (!id) return
  loading.value = true
  try {
    if (props.student) { const r = await apiRequest(`/my/courses/${id}`); if (!r.ok) throw new Error(`(${r.status})`); const d = await r.json(); course.value = d; run.value = d.run }
    else if (!online) { course.value = JSON.parse(localStorage.getItem(LOCAL)); if (self) run.value = readRun(id) }
    else {
      // курс и своё прохождение просим одновременно (раньше «run» ждал, пока придёт весь курс)
      const [r, q] = await Promise.all([apiRequest(`/courses/${id}`), self ? apiRequest(`/courses/${id}/run`).catch(() => null) : null])
      if (!r.ok) throw new Error(`(${r.status})`); course.value = await r.json()
      if (self) run.value = q?.ok ? await q.json() : { done: 0, lessons: {} }
    }
  } catch (e) { err.value = e.message } finally { loading.value = false }
  nextTick(() => { restore(); resumeScroll(id) })
}

// путь: юниты с заданиями; прогресс курса — сколько заданий уже пройдено (как его видит ученик)
const units = computed(() => {
  const out = []; let cur = null, n = 0
  for (const x of course.value?.items ?? []) {
    if (x.type === 'unit') { cur = { ...x, tasks: [] }; out.push(cur); continue }
    if (!cur) { cur = { id: 'u0', title: '', sub: '', tasks: [] }; out.push(cur) }
    cur.tasks.push({ ...x, n: n++ })
  }
  for (const u of out) u.pct = u.tasks.length ? Math.round(u.tasks.filter(x => x.n < done.value).length / u.tasks.length * 100) : 0
  return out
})
const total = computed(() => (course.value?.items ?? []).filter(x => x.type !== 'unit').length)
// у ученика — свой прогресс (сколько заданий подряд пройдено); в «Как видит ученик» — прогресс из редактора
const run = ref({ done: 0, lessons: {} })
// преподаватель в «Как видит ученик» проходит курс по тем же правилам, что ученик: по порядку, ошибки → чекпоинт, прогресс хранится
// (на сервере — courseProgress/teacher_<uid>; без сервера — в этом браузере) и сбрасывается кнопкой «Сбросить моё прохождение»
const self = !props.student && !props.of
// общие настройки упражнений курса (промпты «Ответа по смыслу» и «Разговора», «{ }» на плитке меню) — экраны курса берут их отсюда
watch(() => course.value?.presets, (p) => setPresets(p ?? {}), { immediate: true })
const RUNK = (id) => 'tma.courseRun.' + id
const readRun = (id) => { try { return JSON.parse(localStorage.getItem(RUNK(id))) ?? { done: 0, lessons: {} } } catch { return { done: 0, lessons: {} } } }
const mine = computed(() => (props.of ? { done: 0, lessons: {}, ...props.of } : run.value))          // чьё прохождение показываем
const done = computed(() => Math.min(mine.value.done, total.value))
// ученик прошёл задание (урок — по «Готово» в итоге; кружок, фото, занятие — кнопкой) → на сервер, «Сейчас» переезжает дальше
let t0 = 0
async function finish(x, sc = {}) {
  if (x && !x.virtual) markRs(x, -1)          // урок дошёл до конца — «остановились» больше не показываем
  if (rlog && open.value === x) rlog.finish()          // журнал: заход закончен («Готово»)
  if (props.of || !x || x.virtual) return          // «Повторение» в прогресс курса не пишется
  const body = { itemId: x.id, ok: sc.ok ?? 0, all: sc.all ?? 0, sec: Number.isFinite(sc.sec) ? Math.min(86400, sc.sec) : t0 ? Math.min(86400, Math.round((Date.now() - t0) / 1000)) : 0,          /* урок — сумма времён выполнения упражнений (плеер), 24.11.2026 */ ...(x.type !== 'checkpoint' && misses.size ? { miss: [...misses] } : {}) }
  if (self && !online) {                       // без сервера — те же правила, что на сервере (server/learn.ts), в этом браузере
    const r = run.value; if (x.n > r.done) return
    const res = { ok: body.ok, all: body.all, sec: body.sec, at: Date.now(), ...(body.miss ? { miss: body.miss } : {}) }
    run.value = { done: Math.max(r.done, x.n + 1), lessons: { ...r.lessons, [x.id]: res } }
    try { localStorage.setItem(RUNK(props.id), JSON.stringify(run.value)) } catch { /* приватный режим */ }
    return
  }
  const url = self ? `/courses/${props.id}/run/done` : `/my/courses/${props.id}/done`
  try { const r = await apiRequest(url, { method: 'POST', body: JSON.stringify(body) }); if (r.ok) run.value = await r.json() } catch { /* без сети — пройдёт ещё раз */ }
}
/** Преподаватель: стереть своё прохождение курса (с подтверждением) */
async function resetMine() {
  if (!(await ask('Сбросить своё прохождение курса?', { text: 'Пройденные задания и ошибки для чекпоинтов в этом курсе начнутся с нуля. Словарь Review не меняется.', ok: 'Сбросить', danger: true }))) return
  if (online) { const r = await apiRequest(`/courses/${props.id}/run/reset`, { method: 'POST', body: '{}' }).catch(() => null); if (!r?.ok) return showToast('Не удалось сбросить — попробуйте ещё раз', null, 'bad') }
  else try { localStorage.removeItem(RUNK(props.id)) } catch { /* приватный режим */ }
  run.value = { done: 0, lessons: {} }; showToast('Прохождение сброшено')
}
const markDone = (x) => { finish(x); peek.value = null; inline.value = null }
const canMark = (x) => !props.of && state(x) === 'current'
const ready = (x) => INTERACTIVE.includes(x.type) && stepsOf(x).length > 0
// 26.11.2026: серой строкой под уроком — номера вопросов из его экранов (поле n), «вопросы 1–5»; в Chapter можно выключить (u.qn === 'off')
function qnOf(x, u) {
  if (u?.qn === 'off' || !ready(x)) return ''
  const ns = stepsOf(x).map((s) => Number(s?.n)).filter((v) => Number.isFinite(v) && v > 0); if (!ns.length) return ''
  const u2 = ns          // в порядке экранов урока, повторы тоже (26.11.2026: 2, 1 и 1, 2, 1 — так и пишем)
  if (u2.length === 1) return `вопрос ${u2[0]}`
  return u2.every((v, k) => !k || v === u2[k - 1] + 1) ? `вопросы ${u2[0]}–${u2.at(-1)}` : `вопросы ${u2.join(', ')}`          // подряд по возрастанию — «1–5», иначе как идут — «2, 1», «2, 5, 9»
}

// ---------- Чекпоинт собирается сам ----------
// Экраны учителя (если положил) + экраны из уроков этой Chapter, где ученик ошибся (прогресс с сервера; в «Как видит ученик» — ошибки
// этого просмотра). Ошибок нет — проверяемые экраны из уроков Chapter, до CK_MAX, равномерно — чекпоинт не бывает пустым.
const CK_MAX = 8
const open = ref(null)                         // открытое во весь экран задание
// 3.12.2026: где открыт урок — экран «Разговора» по этому адресу сохраняет «Задание» (слова из чата) прямо в экран курса; пишет только преподаватель («Как видит ученик»)
provide('exCourse', reactive({ id: computed(() => props.id), item: computed(() => open.value?.id ?? null), canWrite: self }))
// 24.11.2026: урок открыт во весь экран — страница под ним не крутится (иначе справа торчит лишняя полоса прокрутки окна, даже на пустом экране)
// 29.11.2026: пока урок открыт, страница не прокручивается — и пустое место под полосу (html { scrollbar-gutter: stable } в theme.css) не нужно: оно торчало белой полосой справа от урока
const lockPage = (v) => { document.documentElement.style.overflow = v ? 'hidden' : ''; document.body.style.overflow = v ? 'hidden' : ''; document.documentElement.style.scrollbarGutter = v ? 'auto' : '' }
watch(open, (v) => lockPage(!!v), { immediate: true })
const misses = reactive(new Set())             // экраны с ошибкой в открытом сейчас уроке
const okSteps = (x) => (x.steps ?? []).filter(s => !stepIssue(s))
// ошибки урока: с сервера (ученик) / этого просмотра; у открытого сейчас урока — плюс ошибки, сделанные только что (в реальном времени)
// тема грамматики открытого урока: своя (редактор), «без темы» или — по названию урока / его Chapter
const dictWords = computed(() => wordsOnly(review.items))         // графики урока — только слова (навыки и темы — во вкладке Review)
function topicOfOpen(x = open.value) {
  if (!x || x.topic === 'none') return undefined
  const u = units.value.find(v => v.tasks.some(t => t.id === x.id))
  return topicById(x.topic) ?? detectTopic(x.title, u ? `${u.title} ${u.sub ?? ''}` : '')
}
const missOf = (id) => { const base = mine.value.lessons?.[id]?.miss ?? []; return open.value?.id === id && misses.size ? [...new Set([...base, ...misses])] : base }
function ckParts(x) {
  const u = units.value.find(u => u.tasks.some(t => t.id === x.id))
  const before = u ? u.tasks.slice(0, u.tasks.findIndex(t => t.id === x.id)) : []
  const pool = before.filter(t => t.type !== 'checkpoint').flatMap(t => okSteps(t).filter(s => isGraded(s.kind)).map(s => ({ s, from: t.id })))
  const weak = pool.filter(p => missOf(p.from).includes(p.s.id))
  const own = okSteps(x), seen = new Set(own.map(s => s.id))
  let auto = weak.filter(p => !seen.has(p.s.id))
  const fromErrors = auto.length > 0
  if (!fromErrors && pool.length) {            // ошибок нет — по экрану из каждого урока по очереди, до CK_MAX
    const step = Math.max(1, pool.length / CK_MAX)
    auto = Array.from({ length: Math.min(CK_MAX, pool.length) }, (_, k) => pool[Math.floor(k * step)]).filter(p => !seen.has(p.s.id))
  }
  return { own, auto: auto.map(p => p.s), autoFrom: auto, fromErrors }
}
const stepsOf = (x) => { if (x.type === 'repeat') return x.steps; if (x.type !== 'checkpoint') return okSteps(x); const p = ckParts(x); return [...p.own, ...p.auto] }

// открыто в рамке: урок (экраны), кружок, фото или «пусто» — объявлено выше (нужно сборке чекпоинта)
// кружок и фото — открываются прямо тут, под строкой (как в Telegram), остальное — во весь экран
const inline = ref(null)
// урок с экранами — сначала карточка, как в Busuu: тип, примерное время (сумма времён экранов), «Поехали!»
const peek = ref(null)
function tap(x) {
  if (x.type === 'video' || x.type === 'photo') { inline.value = inline.value === x.id ? null : x.id; return }
  peek.value = peek.value === x.id ? null : x.id          // всё остальное — карточкой под заданием, без перехода на отдельную страницу
}
function go(x, at = 0) { histSnap.value = x.virtual || props.of ? null : (ltOf(x)?.steps ?? null); startLog(x); startAt.value = at; peek.value = null; open.value = x; t0 = Date.now(); misses.clear(); for (const k in snap) delete snap[k]; for (const k in rvLog) delete rvLog[k] }
// ── Лента открывается там, где её прокрутили в прошлый раз (composables/useCourseScroll) ──
// Курс тут ещё не прокручивали — встаём на «Сейчас» (если он уже начат). В «пути ученика» из его карточки (of) не трогаем.
const rootEl = ref(null)
const scroll = useCourseScroll(rootEl)
function resumeScroll(id) {
  if (!urlOn() || id !== props.id || !course.value) return          // пока грузили, выбрали другой курс
  const now = done.value > 0 ? units.value.flatMap((u) => u.tasks).find((t) => t.n === done.value) : null
  scroll.resume(id, now?.id)
}
// «Повторить навыки» (как Review skills в Busuu, 18.11.2026) — у пройденного урока: короткая тренировка только по нему, до RV_MAX заданий:
//  1) экраны урока, где ученик ошибался или которым по алгоритму пора (память экрана), — сначала забытые;
//  2) слова и фразы урока — «Как это по-английски?» (utils/practice), сначала слабые.
// Ответы обновляют силу слов и память экранов (как «Повторение»); урок повторно не засчитывается, в прогресс курса не пишется.
// «Пройти заново» — весь урок целиком, по порядку, и засчитывается ещё раз (новая дата).
function skillsReview(x) {
  const now = Date.now(), cfg = { retention: algo.retention, maxDays: algo.maxDays }, miss = new Set(missOf(x.id))
  const scr = okSteps(x).filter(st => isGraded(st.kind)).map((st) => {
    const m = cid.value ? review.items[screenKey(cid.value, x.id, st.id)] : null, s = m ? stateOf(m, now, cfg) : null
    return { st, due: miss.has(st.id) || !!(s && !s.isNew && ((s.failed && !s.learn) || s.due <= now)), r: s && !s.isNew ? (s.failed ? -1 : s.recall) : -1 }
  }).filter(o => o.due).sort((a, b) => a.r - b.r).map(o => o.st)
  const keys = new Set(okSteps(x).flatMap(st => hitsOf(st).map(h => keyOf(h.text))))
  const rOf = (w) => { const s = stateOf(w, now, cfg); return s.isNew ? -1 : s.failed ? -1 : s.recall }
  const ws = [...keys].map(k => review.items[k]).filter(w => w && (w.kind === 'word' || w.kind === 'phrase')).sort((a, b) => rOf(a) - rOf(b))
  const steps = [...scr, ...practiceSteps(ws, Object.values(review.items))].slice(0, RV_MAX)
  if (!steps.length) return showToast('Повторять пока нечего — в уроке нет слов и проверяемых экранов')
  go({ id: 'sk-' + x.id, type: 'repeat', title: 'Повторить навыки · ' + (x.title || 'урок'), virtual: true, steps, home: x })
}
// Review — слова и фразы из пройденных уроков (как в Busuu); ответы в уроках сразу попадают туда
// итог урока: какие слова урок записал в Review и как изменилась их память (FSRS) — чтобы сверять с разделом Review строка в строку
const rvChart = ref((() => { try { return localStorage.getItem('tma.lessonGraphs') === '1' } catch { return false } })())
watch(rvChart, (v) => { try { localStorage.setItem('tma.lessonGraphs', v ? '1' : '0') } catch { /* приватный режим */ } })
// ↑ графики урока (преподаватель): справа от урока, ширина тянется как в DevTools
const curStep = ref(null)                      // экран, открытый в уроке сейчас
const focusKey = computed(() => { const h = curStep.value && hitsOf(curStep.value, { ok: true })[0]; return h ? keyOf(h.text) : '' })
const PW = 'tma.lessonPanelW'
const panelW = ref((() => { try { return +localStorage.getItem(PW) || 560 } catch { return 560 } })())
// Перегородку можно увести от «урок шириной с телефон» (320) до узкой панели графиков (240): урок слева — как экран этой ширины.
// Уже 1024 (с этого разрешения в приложении — вид для телефона) — меню слева прячется, урок во всю ширину, как у ученика на телефоне.
// Пока тянем (и ещё секунду после) — размер урока «ширина × высота», как в DevTools.
const LESSON_MIN = 320, PANEL_MIN = 240, SPL = 10
const winW = ref(window.innerWidth), winH = ref(window.innerHeight)
const onWin = () => { winW.value = window.innerWidth; winH.value = window.innerHeight }
const GRAPHS_MIN_W = 1024          // 29.11.2026: уже окна — «Графики» нет вовсе (кнопки и панели)
const graphsOk = computed(() => winW.value >= GRAPHS_MIN_W)
const isSplit = computed(() => !!(open.value && rvChart.value && steps.value.length && !props.of && auth.role === 'teacher' && graphsOk.value))
const panelNow = computed(() => Math.round(Math.max(PANEL_MIN, Math.min(winW.value - SPL - LESSON_MIN, panelW.value))))      // окно сузили — панель уступает уроку
const lessonW = computed(() => winW.value - SPL - panelNow.value)
const simMobile = computed(() => isSplit.value && lessonW.value < 1024)
const sizeTip = ref(false)
let tipT = 0
onMounted(() => addEventListener('resize', onWin)); onUnmounted(() => { removeEventListener('resize', onWin); clearTimeout(tipT); document.documentElement.classList.remove('sim-mobile') })
function dragSplit(e) {
  e.preventDefault(); document.body.style.cursor = 'col-resize'; document.body.style.userSelect = 'none'
  const x0 = e.clientX, w0 = Math.round(e.currentTarget.nextElementSibling?.getBoundingClientRect().width || panelNow.value)                    // тянем от того места, где схватили, — перегородка идёт ровно за курсором
  clearTimeout(tipT); sizeTip.value = true
  const move = (ev) => { panelW.value = Math.round(Math.min(window.innerWidth - SPL - LESSON_MIN, Math.max(PANEL_MIN, w0 + x0 - ev.clientX))) }
  const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); document.body.style.cursor = ''; document.body.style.userSelect = ''; tipT = setTimeout(() => { sizeTip.value = false }, 1200); try { localStorage.setItem(PW, String(panelW.value)) } catch { /* приватный режим */ } }
  addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up)      // слушаем всё окно — мышь может уйти с перегородки
}
const snap = reactive({})                      // ключ слова → стабильность памяти до урока, дни (null — новое, ещё без ответов)
const rvLog = reactive({})                     // ключ слова → журнал: какой экран, как ответили, какая стала память
const sOf = (k) => { const m = review.items[k] && memOf(review.items[k]); return m ? Math.round(m.s * 10) / 10 : null }
// ── Журнал заходов (21.11.2026, utils/runlog.js → server/learn.ts): каждый заход в урок пишется по ходу — какие экраны, верно / нет,
// сколько секунд, что ответил. Так видно и незаконченный урок (вкладка Review «Журнал»). «Повторение» пишется, карточка ученика (props.of) — нет.
// ── Время по урокам за сегодня (07.12.2026, utils/lessonTime.js): пишется из той же пачки, что уходит в журнал; живёт один день, только в этом браузере.
// На карточке Chapter: у урока «⏱ 14:05 (2 захода: 7:10 + 6:55)» и мини-путь — кружок на вопрос, над пройденным его время; не пройденные серые.
const lt = ref(readLT(props.id))
watch(() => props.id, (id) => { lt.value = readLT(id) })
const ltOf = (x) => (props.of ? null : viewLT(lt.value, x.id))
// 10.12.2026: в «сегодня» главы входит и время повторений — экраны «Повторения» / «Повторить навыки», которые живут в этой главе
function ltDay(u) {
  if (props.of) return 0
  const own = new Set(u.tasks.map((t) => t.id)), rs = repeatSecs(lt.value)
  return dayLT(lt.value, [...own]) + Object.entries(rs).reduce((a, [sid, sec]) => a + (own.has(stepHome.value[sid]?.id) ? sec : 0), 0)
}
const ltTotal = computed(() => (props.of ? 0 : allLT(lt.value)))          // всего за сегодня по курсу: уроки + все повторения (в т.ч. «Повторить сейчас» по всему курсу)
const ltTotalTip = 'Время выполнения упражнений за сегодня по всем главам курса. Считается в этом браузере и обнуляется каждый день'
const ltCols = (n) => Math.max(1, n)          // всегда один ряд; больше 10 — кружки внахлёст (.ov)
// больше 20 кружков — прокрутка: открывается на текущем упражнении, края тают там, где есть ещё
function lscSync(el) {
  if (!el.parentElement?.classList.contains('sc') || !el.clientWidth) return
  const cur = el.querySelector('.lc.rs') ?? el.querySelector('.lc:not(.d)'), key = cur ? [...el.children].indexOf(cur) : -1
  if (cur && el.dataset.cur !== String(key)) { el.dataset.cur = key; el.scrollLeft += cur.getBoundingClientRect().left - el.getBoundingClientRect().left - (el.clientWidth - cur.offsetWidth) / 2 }          // только когда текущий сменился: свою прокрутку не сбиваем
  el.classList.toggle('fl', el.scrollLeft > 1)
  el.classList.toggle('fr', el.scrollLeft + el.clientWidth < el.scrollWidth - 1)
}
function lscWheel(e) {          // мышь: колесо крутит вбок; у края — обычная прокрутка страницы
  const el = e.currentTarget, max = el.scrollWidth - el.clientWidth
  if (!el.parentElement.classList.contains('sc') || Math.abs(e.deltaY) <= Math.abs(e.deltaX) || (e.deltaY < 0 ? el.scrollLeft <= 0 : el.scrollLeft >= max - 1)) return
  e.preventDefault(); el.scrollLeft += e.deltaY
}
const vLsc = {
  mounted(el) { el.addEventListener('scroll', () => lscSync(el), { passive: true }); el.addEventListener('wheel', lscWheel, { passive: false }); if (window.ResizeObserver) { el._ro = new ResizeObserver(() => lscSync(el)); el._ro.observe(el) } lscSync(el) },
  updated: lscSync,
  unmounted(el) { el._ro?.disconnect() },
}
function ltCells(x, u) {
  const v = ltOf(x); if (!v) return []
  const cols = ltCols(stepsOf(x).length), rsAt = resumeOf(x, u)?.at ?? -1
  return stepsOf(x).map((s, k) => { const e = v.steps[s.id], n = Number(s?.n); return { k, f: k % cols === 0, id: s.id, q: u?.qn !== 'off' && Number.isFinite(n) && n > 0 ? n : k + 1, done: !!e?.done && k !== rsAt, rs: k === rsAt, x: e?.n ?? 0, t: e?.done ? durExact(e.sec) : '' } })          // x — сколько раз прошли экран (08.12.2026): «×2» на кружке, как в плеере
}
// Тап по кружку в карточке урока → сразу на этот вопрос (в т.ч. в непройденном уроке). Закрытые «по порядку» уроки и просмотр у преподавателя — не открываем.
const canGo = (x) => !props.of && ready(x) && state(x) !== 'todo'
function goQ(x, k) { if (canGo(x)) go(x, k) }
let rlog = null
// 12.12.2026: карточки слов (kind card и свои слова из «Повторения») в журнал заходов не пишем — только остальные упражнения
const logged = (s) => s?.kind !== 'card' && !s?.key
let tooks = {}          // 09.12.2026: время выполнения по экранам этого захода — то же, что уходит в журнал
function startLog(x) {
  rlog?.close(); rlog = null
  const mineTooks = tooks = {}
  if (props.of || !x || !stepsOf(x).length) return          // 30.11.2026: «Повторение» (rv-…) и «Повторить навыки» (sk-…) тоже пишутся — сервер принимает их id
  const cidNow = props.id, list = stepsOf(x)
  const u = units.value.find(v => v.tasks.some(t => t.id === x.id))
  rlog = makeRunLog({ itemId: x.id, n: list.length, send: (b) => {
    lt.value = addLT(cidNow, x.id, b, mineTooks)          // время по урокам за сегодня — в момент отправки, дошло ли до сервера — не важно
    if (!online) {                             // без сервера — в этом браузере, сразу в виде, как отдаёт GET /progress/log
      const vals = Object.values(b.steps)
      saveLocal({ ...b, course: cidNow, item: x.id, upd: Date.now(), ok: vals.filter(v => v.ok === true).length, all: vals.filter(v => v.ok === true || v.ok === false).length,
        courseTitle: course.value?.title ?? '', title: x.title ?? '', type: x.type, unit: u ? `${u.title ?? ''} ${u.sub ?? ''}`.trim() : '',
        steps: [...list.map(s => s.id), ...Object.keys(b.steps).filter(id => !list.some(s => s.id === id))].map(id => { const s = list.find(v => v.id === id) ?? { id, kind: '' }; return { id, kind: s.kind, w: stepWord(s) || '', ...(b.steps[id] ?? {}) } }) })
      return
    }
    apiRequest(self ? `/courses/${cidNow}/run/log` : `/my/courses/${cidNow}/log`, { method: 'POST', body: JSON.stringify(b), keepalive: true }).catch(() => {})          // без сети — следующая пачка допишет
  } })
}
watch(open, (x) => { if (!x && rlog) { rlog.close(); rlog = null } })
const onHide = (e) => { const h = e.type === 'pagehide' || document.visibilityState === 'hidden'; rlog?.hide(h); if (h) rlog?.save() }          // скрытая вкладка — время не идёт (24.11.2026)
onMounted(() => { document.addEventListener('visibilitychange', onHide); addEventListener('pagehide', onHide) })
onUnmounted(() => { document.removeEventListener('visibilitychange', onHide); removeEventListener('pagehide', onHide); rlog?.close() })
// урок, где экран живёт: у чекпоинта и «Повторения» экраны собраны из других уроков
const homeOf = (step) => (open.value?.type === 'checkpoint' || open.value?.virtual ? stepHome.value[step.id] ?? open.value : open.value)
// память экрана в Review — плеер по ней подписывает 4 кнопки оценки («Снова <1 дн. … Легко 2,2 мес.»); нет записи — экран новый
const screenMem = (step) => { if (step.key) { const x = review.items[step.key]; return x && (x.f ?? replay(x, { ...algo })) }          // своё слово в «Повторении» — память слова
  const h = homeOf(step); return h && cid.value ? review.items[screenKey(cid.value, h.id, step.id)]?.f : undefined }
const screenItem = (step) => { if (step.key) return review.items[step.key]
  const h = homeOf(step); return h && cid.value ? review.items[screenKey(cid.value, h.id, step.id)] : undefined }
const onWord = (w) => addWord(w, { lesson: homeOf(curStep.value)?.title, course: course.value?.title, courseId: cid.value })
const onAnswer = (a) => {
  later.answered(a.step.id, hitsOf(a.step, a).map((h) => keyOf(h.text)))
  if (a.took != null) (tooks[a.step.id] ??= {})[a.pos ?? 0] = a.took
  if (a.step.key) { answerWord(a.step.key, a.grade); return }          // своё слово — оценка в словарь; в журнал не пишем
  if (logged(a.step)) rlog?.answer(a.step.id, { ok: a.ok ?? null, text: a.text, score: a.score, took: a.took })          // took — время выполнения от плеера
  { const x = open.value; if (x && !x.virtual && !props.of && (a.ok != null || a.text || a.score != null)) { const k = steps.value.findIndex((s) => s.id === a.step.id); if (k >= 0) rsMax(x, a.ok === false ? k : k + 1) } }          // ответил, но не нажал «Продолжить» — следующий экран уже «с места»; ошибся — экран вернётся, остаёмся на нём (09.12.2026)
  if (String(a.step.id).startsWith('pr-')) { recordStep(a.step, a, { lesson: open.value?.home?.title, course: course.value?.title, noTags: true }); return }          // «Как это по-английски?» — только слова
  if (a.ok === false) misses.add(a.step.id)
  const hits = hitsOf(a.step, a), was = {}
  for (const h of hits) { const k = keyOf(h.text); was[k] = sOf(k); if (!(k in snap)) snap[k] = was[k] }
  // чекпоинт и «Повторение» собраны из экранов уроков — ответ пишется уроку, где экран живёт (его тема, память экрана)
  const home = homeOf(a.step)
  recordStep(a.step, a, { lesson: home?.title, course: course.value?.title, topic: topicOfOpen(home),
    screen: home && cid.value ? { key: screenKey(cid.value, home.id, a.step.id), text: `${exName(a.step)} · ${stepWord(a.step) || '—'}`, tr: home.title || '', ek: a.step.kind, unit: unitName(unitOfTask(home.id)) } : undefined })
  for (const h of hits) { const k = keyOf(h.text), now = sOf(k); (rvLog[k] ??= []).push({ ex: exName(a.step), ok: h.ok, now }) }
}
// ── «Повторение» после каждой Chapter (как «Повторяй изученный материал» в Busuu) ──
// Собирается само: экраны уроков Chapter, у которых по FSRS подошёл срок (память экрана), и слова, которым пора, — экраном
// урока, где это слово есть. Проходится как урок (до RV_MAX экранов), в прогресс курса не пишется и путь не держит.
const RV_MAX = 10
// 11.12.2026: сессия повторения — только одного kind (слова со словами, kp с kp), kind не смешиваются.
// Список группируется по kind: группы — в порядке первого появления (первой идёт группа самого забытого / выбранного упражнения), внутри группы порядок сохраняется.
// В сессию идут до RV_MAX упражнений первой группы; остальные kind — в следующих сессиях.
const kindOf = (o) => String(o.st?.kind || 'screen')
function packByKind(list) {
  const groups = new Map()
  for (const o of list) { const k = kindOf(o); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(o) }
  return [...groups.values()].flat()
}
const sessionOf = (list) => (list.length ? list.filter(o => kindOf(o) === kindOf(list[0])).slice(0, RV_MAX) : [])
const tick = ref(Date.now()); let tickT = null
onMounted(() => { tickT = setInterval(() => { tick.value = Date.now() }, 60_000) }); onUnmounted(() => clearInterval(tickT))
const cid = computed(() => course.value?.id ?? props.id)
const stepHome = computed(() => { const m = {}; for (const u of units.value) for (const t of u.tasks) if (t.type !== 'checkpoint') for (const st of t.steps ?? []) m[st.id] = t; return m })
// id экрана своего слова: журнал принимает только латиницу и цифры, а ключ слова — польский и с пробелами
const wordStepId = (key) => { let h = 2166136261; for (const ch of key) h = Math.imul(h ^ ch.codePointAt(0), 16777619); return 'wd-' + (h >>> 0).toString(36) }
function repeatOf(u) {
  const now = Math.max(tick.value, Date.now()), cfg = { retention: algo.retention, maxDays: algo.maxDays }
  const pool = u.tasks.filter(t => t.type !== 'checkpoint' && INTERACTIVE.includes(t.type)).flatMap(t => okSteps(t).filter(st => isGraded(st.kind)).map(st => ({ st, t })))
  const mem = (x) => { if (!x) return null; const st = stateOf(x, now, cfg); return st.isNew ? null : st }
  const isDue = (st) => (st.failed && !st.learn) || st.due <= now          // экран на шаге изучения вернётся по шагу (10 мин), а не сразу
  const list = [], used = new Set(), words = new Set(); let next = Infinity, started = false
  for (const p of pool) {                                   // упражнения, которым пора
    const st = mem(review.items[cid.value ? screenKey(cid.value, p.t.id, p.st.id) : '']); if (!st) continue
    started = true
    if (isDue(st)) { list.push({ st: p.st, t: p.t, kind: 'screen', w: stepWord(p.st), pct: st.failed ? null : st.recall }); used.add(p.st.id) } else next = Math.min(next, st.due)
  }
  for (const p of pool) for (const h of hitsOf(p.st, { ok: true })) {          // слова, которым пора, — экраном их урока
    const k = keyOf(h.text); if (words.has(k)) continue
    const st = mem(review.items[k]); if (!st) continue
    started = true
    if (!isDue(st)) { next = Math.min(next, st.due); continue }
    words.add(k)
    if (!used.has(p.st.id)) { list.push({ st: p.st, t: p.t, kind: 'word', w: h.text, pct: st.failed ? null : st.recall }); used.add(p.st.id) }
  }
  const packed = packByKind(list)
  return { id: 'rv-' + u.id, type: 'repeat', title: 'Повторение', virtual: true, list: packed, steps: sessionOf(packed).map(o => o.st), words: words.size, screens: packed.filter(o => o.kind === 'screen').length, next: next === Infinity ? null : next, started }
}
const later = useLater(computed(() => props.id))
const laterKey = (o) => (o.kind === 'word' ? 'w:' + keyOf(o.w) : 's:' + o.st.id)
const repeats = computed(() => Object.fromEntries(units.value.map(u => [u.id, repeatOf(u)])))
// 30.11.2026: «сегодня в 18:30» / «завтра в 09:15» — когда подойдёт следующее повторение (дальше — «через N дн»)
const hhmm = (t) => new Date(t).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })
const relWhen = (t) => { const d = relDay(t); return d === 'сегодня' || d === 'завтра' ? `${d} в ${hhmm(t)}` : d }
const relDay = (t) => { if (!t) return ''; const d = Math.round((new Date(t).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 86_400_000); return d <= 0 ? 'сегодня' : d === 1 ? 'завтра' : `через ${d} дн` }
// «Повторить сейчас» — по всему курсу (18.11.2026, как в песочнице «по всему курсу»): одна карточка наверху пути собирает всё,
// чему пора, со всех глав — вместо блока «Повторяй изученный материал» после каждой главы. Сначала ошибки и самое забытое.
// Свои слова (ученик выделил сам) — самостоятельные карточки: к уроку и Chapter не привязаны, только к курсу (нет курса у записи — тоже берём)
function ownCards(skip) {
  const now = Math.max(tick.value, Date.now()), cfg = { retention: algo.retention, maxDays: algo.maxDays }
  const list = []; let next = Infinity, started = false
  for (const x of props.of ? [] : Object.values(review.items)) {
    if (!askable(x) || itemKind(x) !== 'card' || skip.has(x.key)) continue
    if (x.courseId ? x.courseId !== cid.value : x.course && x.course !== course.value?.title) continue
    const st = stateOf(x, now, cfg); started = true
    if (!st.isNew && !((st.failed && !st.learn) || st.due <= now)) { next = Math.min(next, st.due); continue }
    list.push({ st: { id: wordStepId(x.key), kind: 'card', key: x.key, word: x.text, tr: x.tr }, t: { id: '', title: 'Мои слова' }, kind: 'word', w: x.text, pct: st.isNew || st.failed ? null : st.recall, isNew: st.isNew })
  }
  return { list, words: list.length, next: next === Infinity ? null : next, started }
}
const repeatAll = computed(() => {
  const rs = units.value.map(u => repeats.value[u.id]).filter(Boolean), seen = new Set()
  const onScreens = rs.flatMap(r => r.list), own = ownCards(new Set(onScreens.filter(o => o.kind === 'word').map(o => keyOf(o.w))))
  rs.push(own)          // свои слова — одним набором на курс
  const list = packByKind(rs.flatMap(r => r.list).filter(o => (seen.has(o.st.id) ? false : (seen.add(o.st.id), true)))
    .sort((a, b) => (a.pct ?? -1) - (b.pct ?? -1)))
  const nexts = rs.map(r => r.next).filter(Boolean)
  // отложенные («Повторю позже») — отдельно: не в списке, не в счётчике и не в кнопке «Повторить»
  const parked = (o) => !props.of && later.has(laterKey(o))
  const active = list.filter(o => !parked(o)), aside = list.filter(parked)
  return { id: 'rv-all', type: 'repeat', title: 'Повторение', virtual: true, list: active, later: aside, steps: sessionOf(active).map(o => o.st), started: rs.some(r => r.started),
    words: Math.max(0, rs.reduce((a, r) => a + (r.words || 0), 0) - aside.filter(o => o.kind === 'word').length), screens: active.filter(o => o.kind === 'screen').length, next: nexts.length ? Math.min(...nexts) : null }
})
const laterOpen = ref(true)
function goLater(k = 0) {
  const all = repeatAll.value.later; if (props.of || !all[k]) return
  const order = [...all.slice(k), ...all.slice(0, k)]
  go({ ...repeatAll.value, list: all, steps: sessionOf(order).map((o) => o.st) })
}
// «Позже» прямо в упражнении: в кармашек, без оценки
function onLater(step) { const o = open.value?.list?.find((x) => x.st.id === step.id); if (o) later.park(laterKey(o), step.id) }
// Фильтр «Повторить сейчас» по виду упражнения (card, kp, …): список, время и кнопка «Повторить» — только по выбранному
const rvKind = ref(null)
const rvKinds = computed(() => { const n = {}; for (const o of repeatAll.value.list) n[o.st.kind] = (n[o.st.kind] ?? 0) + 1; return Object.entries(n).map(([k, c]) => ({ k, n: c })) })
const rvShown = computed(() => {
  const rv = repeatAll.value
  if (!rvKinds.value.some(x => x.k === rvKind.value)) return rv          // «Все», или выбранного вида уже не осталось
  const list = rv.list.filter(o => o.st.kind === rvKind.value)
  return { ...rv, list, steps: sessionOf(list).map(o => o.st) }
})
// Фильтр не меняет размер окна: перед уходом со «Все» запоминаем высоту списка и держим её
const rvH = ref(0)
function pickKind(k, e) {
  if (rvShown.value === repeatAll.value) rvH.value = e.currentTarget.closest('.pv')?.querySelector('.rpl')?.offsetHeight ?? 0
  rvKind.value = k
}
const unitOfTask = (id) => units.value.find(u => u.tasks.some(t => t.id === id))
const unitName = (u) => (u ? `${u.title ?? ''} ${u.sub ?? ''}`.trim() : '')          // название Chapter — как в журнале
function goRepeat(rv) { if (rv.steps.length) go({ ...rv, steps: rv.steps.slice() }) }
// 10.12.2026: любую фиолетовую строку «Повторения» можно нажать — сессия начнётся с неё, дальше — следующие по списку, после конца — с начала (до RV_MAX); выйти и взять другую можно в любой момент
function goRepeatAt(rv, k) {
  if (props.of || !rv.list[k]) return
  const order = [...rv.list.slice(k), ...rv.list.slice(0, k)]
  go({ ...rv, steps: sessionOf(order).map((o) => o.st) })          // выбранное — первым, дальше по порядку только того же kind
}

// вкладка «Путь → чекпоинты» панели «Графики»: тот же путь курса, справа от узлов — что куда попадает (в реальном времени)
const titleOf = (id) => course.value?.items?.find(t => t.id === id)?.title || ''
const ckMap = computed(() => units.value.filter(u => u.tasks.some(t => t.type === 'checkpoint') || u.title).map(u => ({
  id: u.id, title: u.title ? u.title + (u.sub ? ': ' + u.sub : '') : '',
  lessons: u.tasks.filter(t => t.type !== 'checkpoint' && INTERACTIVE.includes(t.type)).map(t => ({ id: t.id, title: t.title || (T[t.type] ?? T.lesson).t, state: state(t), miss: missOf(t.id).length, live: open.value?.id === t.id })),
  cks: u.tasks.filter(t => t.type === 'checkpoint').map(c => { const p = ckParts(c); return { id: c.id, title: c.title || 'Чекпоинт', state: state(c), fromErrors: p.fromErrors, own: p.own.length,
    items: p.autoFrom.map(a => ({ id: a.s.id, ex: exName(a.s), w: stepWord(a.s), from: titleOf(a.from) })) } }),
  rv: (() => { const r = repeats.value[u.id]; return r?.started ? { n: r.steps.length, words: r.words, screens: r.screens, next: r.next ? relWhen(r.next) : '', items: r.list.map(o => ({ isNew: o.isNew, id: o.st.id, kind: o.kind, ex: exName(o.st), w: o.w, from: o.t.title, pct: o.pct })) } : null })(),
})))
// вкладка панели запоминается на устройстве: после обновления страницы открыта та же, а не первая
const DOCK_TABS = ['curve', 'words', 'ck']
const dockTab = ref((() => { try { const t = localStorage.getItem('tma.lessonGraphs.tab'); return DOCK_TABS.includes(t) ? t : 'curve' } catch { return 'curve' } })())
watch(dockTab, (t) => { try { localStorage.setItem('tma.lessonGraphs.tab', t) } catch { /* приватный режим */ } })
// тема панели «Графики» — своя, как в DevTools: выключатель «Тёмная» (как в iPhone) в полосе вкладок; не трогали — как у приложения
const gStored = ref((() => { try { const v = localStorage.getItem('tma.graphsTheme'); return v === 'dark' || v === 'light' ? v : null } catch { return null } })())
const gDark = computed({
  get: () => (gStored.value ?? theme.value) === 'dark',
  set: (v) => { gStored.value = v ? 'dark' : 'light'; try { localStorage.setItem('tma.graphsTheme', gStored.value) } catch { /* приватный режим */ } },
})
// «Где сейчас слова»: список слов под графиком (как в Review); нажал — его кривая в «Слово сейчас»
const pickedKey = ref(null)
watch(focusKey, () => { pickedKey.value = null })
const pickWord = (k) => { pickedKey.value = k; dockTab.value = 'curve' }
const LV_ORD = { weak: 0, medium: 1, strong: 2, new: 3 }
const wordRows = computed(() => Object.values(dictWords.value).map(x => { const st = stateOf(x, Date.now(), { retention: algo.retention, maxDays: algo.maxDays }); return { x, st, lv: st.isNew ? 'new' : st.failed ? 'weak' : st.level } })
  .sort((a, b) => LV_ORD[a.lv] - LV_ORD[b.lv] || (a.st.recall ?? 101) - (b.st.recall ?? 101)))
const dueIn = (t) => { const d = (t - Date.now()) / 86_400_000; return d <= 0 ? 'пора' : d < 1 ? `через ${Math.max(1, Math.round(d * 24))} ч` : `через ${Math.round(d)} дн` }
const missItems = (t) => { const m = missOf(t.id); return m.length ? okSteps(t).filter(s => m.includes(s.id)).map(s => ({ id: s.id, w: stepWord(s), ex: exName(s), hot: open.value?.id === t.id && misses.has(s.id) })) : [] }
const ckInfo = (id) => ckMap.value.flatMap(c => c.cks).find(k => k.id === id)
const rvInfo = (uid) => ckMap.value.find(c => c.id === uid)?.rv
// итог урока: что уйдёт в чекпоинт этой Chapter (экраны с ошибкой) — для проверки, что автоматика сработала
const stepWord = (s) => hitsOf(s, { ok: true })[0]?.text || (s.kind === 'kp' ? s.text?.trim() ?? '' : '')          // «Ответ по смыслу» — сам вопрос
const ckLog = computed(() => {
  const x = open.value; if (!x || x.type === 'checkpoint' || x.virtual) return null
  const u = units.value.find(u => u.tasks.some(t => t.id === x.id))
  const ck = u?.tasks.slice(u.tasks.findIndex(t => t.id === x.id) + 1).find(t => t.type === 'checkpoint')
  if (!ck) return { none: true }
  return { title: ck.title || 'Чекпоинт', items: (x.steps ?? []).filter(s => misses.has(s.id)).map(s => ({ id: s.id, ex: exName(s), w: stepWord(s) })) }
})
const rvWords = computed(() => Object.keys(snap).map(k => review.items[k] && { ...review.items[k], before: snap[k], now: sOf(k), next: stateOf(review.items[k], Date.now(), { ...algo }).ivl, log: rvLog[k] ?? [] }).filter(Boolean)
  .map(x => ({ ...x, lv: x.now == null ? 'weak' : levelOf(x.now) })).sort((a, b) => a.text.localeCompare(b.text, undefined, { sensitivity: 'base' })))
// при наведении кружок тихо проигрывается
const hover = (e, on) => { const v = e.currentTarget.querySelector('video'); if (!v) return; if (on) v.play().catch(() => {}); else { v.pause(); v.currentTime = 0 } }
const steps = computed(() => (open.value ? stepsOf(open.value) : []))
// 08.12.2026: кнопка «Графики» — круглая, в ряду справа вверху (PresenceBar); состояние общее (composables/useLessonGraphs.js)
const gAvail = computed(() => !!(open.value && graphsOk.value && steps.value.length && !props.of && auth.role === 'teacher'))
watch(gAvail, (v) => { lg.avail = v }, { immediate: true })
watch(rvChart, (v) => { lg.on = v }, { immediate: true })
watch(() => lg.on, (v) => { rvChart.value = v })
watch(() => !!open.value, (v) => { lg.open = v }, { immediate: true })
onUnmounted(() => { lg.avail = false; lg.open = false })
// «С места» (26.11.2026): урок оборвался — под ним «Остановились: упражнение N из M · «…»», карточка — «Продолжить с N-го / Заново».
// Где остановились — по журналу заходов (сервер, GET /my/courses/:id/resume; без сервера — журнал этого браузера); по ходу урока — resumeLoc.
// В Chapter выключается кнопкой «С места» (u.rs === 'off')
const resumeSrv = ref({}), resumeLoc = reactive({})
// Позиция «с места» хранится ещё и в браузере (tma.resume.<курс>): журнал на сервере пишется с задержкой и каждый заход — отдельная запись,
// новый заход без ответов затирал старый, а resumeLoc жил только в памяти — после перезагрузки всё терялось. -1 — урок закончен / «Заново».
const RSK = (id) => 'tma.resume.' + id
const readRs = (id) => { try { return JSON.parse(localStorage.getItem(RSK(id))) ?? {} } catch { return {} } }
function markRs(x, at) {
  resumeLoc[x.id] = at
  if (!props.id) return
  try { const m = readRs(props.id); m[x.id] = at; localStorage.setItem(RSK(props.id), JSON.stringify(m)) } catch { /* приватный режим */ }
}
const rsMax = (x, at) => markRs(x, Math.max(resumeLoc[x.id] ?? -1, at))          // дальше всего, где был ученик: повторный заход с начала не сбрасывает
async function loadResume() {
  if (props.of || !props.id) return
  for (const [k, v] of Object.entries(readRs(props.id))) if (!(k in resumeLoc)) resumeLoc[k] = v          // сохранённое в этом браузере: переживает перезагрузку
  try {
    if (online) { const r = await apiRequest(`/my/courses/${props.id}/resume`); resumeSrv.value = r?.ok ? (await r.json()).items ?? {} : {}; return }          // 26.11.2026: был ответ без .json() — после перезагрузки «с места» пропадало
    const m = {}; for (const r of readLocal()) if (r.course === props.id && (!m[r.item] || m[r.item].at < r.at)) m[r.item] = { at: r.at, fin: !!r.fin, done: (r.steps ?? []).filter(isDone).map((s) => String(s.id)) }
    resumeSrv.value = m
  } catch { /* нет журнала — просто без «с места» */ }
}
watch(() => props.id, loadResume, { immediate: true })
// 11.12.2026: цвет кружка и тега зависит от kind упражнения (как в журнале): kp — серый, card — голубой, остальные — из палитры по названию kind (палитра светлая — фон панели фиолетовый)
const KIND_PAL = ['#ffd166', '#7ee787', '#ff9ec4', '#5eead4', '#ffb067', '#c4b5fd']
const kindColor = (st) => { const k = String(st?.kind || 'screen'); if (k === 'kp') return '#d5d9e0'; if (k === 'card' || k === 'screen') return '#8fdcff'; let h = 0; for (const c of k) h = (h * 31 + c.charCodeAt(0)) >>> 0; return KIND_PAL[h % KIND_PAL.length] }
const stepName = (s) => String(s?.text || stepWord(s) || exName(s) || '').replace(/\s+/g, ' ').trim().slice(0, 80)
function resumeOf(x, u) {
  if (props.of || u?.rs === 'off' || !ready(x) || x.type === 'checkpoint' || x.virtual) return null          // 26.11.2026: и у пройденного — проходил заново и вышел на середине
  const list = stepsOf(x), loc = resumeLoc[x.id]
  if (loc === -1) return null          // закончил / нажал «Заново»
  let sa = -1; const r = resumeSrv.value[x.id]
  if (r && !r.fin) { const ds = new Set((r.done ?? []).map(String)); let mx = -1; list.forEach((s, k) => { if (ds.has(String(s.id))) mx = k }); sa = mx + 1 }
  // раньше resumeLoc перекрывал журнал: открыл 1-й экран → «с 1-го» → не показывалось — поэтому берём большее.
  // 05.12.2026: но журнал помнит ответы на ВСЕ экраны из прошлых заходов (sa = n) — тогда «больше» затирало позицию текущего захода (loc = 1) и плашка пропадала:
  // «все пройдены» из старых заходов не показываем, остаётся позиция этого захода
  let at = sa >= list.length ? (loc ?? -1) : Math.max(loc ?? -1, sa)
  // 09.12.2026: ответил на ПОСЛЕДНЕЕ упражнение, но урок не завершил («Готово» не нажато) — at = n, раньше плашка пропадала и предлагалось «с начала».
  // Урок не закончен — предлагаем продолжить с последнего упражнения.
  if (at >= list.length) at = list.length - 1
  if (!(at > 0 && at < list.length)) return null
  return { at, n: list.length, name: stepName(list[at]) }
}
// 26.11.2026: урок оборвался — кружок и карточка оранжевые (макет «Продолжить с места»), а не цвета типа урока
const rsSt = (x, u) => (resumeOf(x, u) ? { '--c': '#ff9600', '--d': '#c26a00' } : { '--c': (T[x.type] ?? T.lesson).c, '--d': (T[x.type] ?? T.lesson).d })
// экран пройден, но «Продолжить» не нажали — следующий экран уже «с места» (для любого типа, не только с оценкой)
function onPassed(st) { const x = open.value; if (!x || x.virtual || props.of) return; const k = steps.value.findIndex((s) => s.id === st?.id); if (k >= 0) rsMax(x, k + 1) }
function onStepRes(st) { const x = open.value; if (!x || x.virtual || props.of) return; const k = steps.value.findIndex((s) => s.id === st?.id); if (k >= 0) rsMax(x, k) }
// ↓ только здесь, после steps: сразу читает simMobile → steps (выше по файлу steps ещё не объявлен — курс не открывался вовсе, если «Графики» были включены)
watch(simMobile, (on) => document.documentElement.classList.toggle('sim-mobile', on), { immediate: true })
watch(open, (x) => setQ({ l: x?.virtual ? null : x?.id, s: null }))
watch(curStep, (st) => { if (!open.value || !st) return; const k = steps.value.indexOf(st); setQ({ s: k > 0 ? String(k) : null }) })
watch(() => props.id, (id) => { if (id) setQ({ c: id }) }, { immediate: true })
// курс загрузился — открыть задание из адреса (урок — на том же экране; кружок / фото — под строкой; остальное — карточкой)
function restore() {
  const id = route.query.l; if (!urlOn() || !id || open.value) return
  const x = units.value.flatMap(u => u.tasks).find(t => t.id === id); if (!x) return setQ({ l: null, s: null })
  if (x.type === 'video' || x.type === 'photo') { inline.value = x.id; return }
  if (ready(x) && state(x) !== 'todo') go(x, Math.min(Math.max(0, +route.query.s || 0), stepsOf(x).length - 1))
  else peek.value = x.id
}

// файлы курса: свой ключ в S3, «idb:» из этого браузера, остальное — как в карточках (composables/useCourseMedia)
const { resolve, local } = useCourseMedia(online)
const fileOf = (x) => (x.file ? resolve(x.file) : x.media ? local(x.media) : '')
// всё объявлено — можно грузить выбранный курс (immediate)
watch(() => props.id, loadCourse, { immediate: true })
const edit = () => router.push({ name: 'courses', query: { id: props.id } })
</script>

<template>
  <div ref="rootEl" class="cv">
    <!-- как в Busuu: «Уроки» и «Review» (слова и фразы из пройденных уроков) -->
    <p v-if="err" class="hint">Не удалось загрузить курс {{ err }}</p>
    <div v-if="loading || !course" class="card hint none">{{ loading ? 'Загрузка…' : 'Выберите курс выше' }}</div>

    <!-- курс тем же рельсом, что в редакторе -->
    <!-- как в Busuu: узкая колонка по центру, название курса, плашка с прогрессом, юниты — карточками -->
    <div v-else class="cr">
      <!-- преподаватель: одна тонкая строка — прогресс и кружок «Сбросить моё прохождение» (подпись — в подсказке); курс уже выделен карточкой выше -->
      <div v-if="!student && !of" class="tbar">
        <b class="tnm">{{ course.title }}</b>          <!-- 25.11.2026: какой курс выбран — тут; карандаш и корзина — рядом (слот actions, TeacherPath) -->
        <b>{{ done }} из {{ total }} · {{ total ? Math.round(done / total * 100) : 0 }}%</b><span class="tpr"><i :style="{ width: (total ? done / total * 100 : 0) + '%' }" /></span>
        <small v-if="ltTotal" class="ltd" :title="ltTotalTip">⏱ сегодня <b class="ltn">{{ durExact(ltTotal) }}</b></small>
        <slot name="actions" />
        <button v-if="done" class="trs" title="Сбросить моё прохождение" aria-label="Сбросить моё прохождение" @click="resetMine"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.3-5.7" /><path d="M20 4v5h-5" /></svg></button>
      </div>
      <template v-else>
      <h2 class="ctl">{{ course.title }}</h2>
      <div class="cpill"><svg viewBox="0 0 24 24"><path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01" /></svg><b>{{ done }} из {{ total }}</b><span>·</span><b>{{ total ? Math.round(done / total * 100) : 0 }}%</b><small v-if="ltTotal" class="ltd" :title="ltTotalTip">⏱ сегодня <b class="ltn">{{ durExact(ltTotal) }}</b></small></div>
      </template>
      <!-- «что попадёт в чекпоинты» — только в панели «Графики» урока (вкладка «Экраны → чекпоинты»), над путём курса не показываем -->
      <!-- «Повторить сейчас» (как в Busuu «Повторяй изученный материал», но одна на весь курс): всё, чему пора, со всех глав -->
      <div v-if="repeatAll.started" class="rpt all" :class="{ due: repeatAll.steps.length, on: peek === 'rv-all' }" role="button" tabindex="0" @click="peek = peek === 'rv-all' ? null : 'rv-all'" @keydown.enter="peek = peek === 'rv-all' ? null : 'rv-all'">
        <span class="rpi" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M20 12a8 8 0 1 1-2.3-5.7" /><path d="M20 4v5h-5" /><path d="M9 12.5l2 2 4-4.5" /></svg></span>
        <div class="rpt-t">
          <b>Повторить сейчас</b>
          <p v-if="repeatAll.steps.length">Со всего курса — в какой бы главе ни был: {{ repeatAll.words ? repeatAll.words + ' ' + plural(repeatAll.words, 'слово', 'слова', 'слов') : '' }}{{ repeatAll.words && repeatAll.screens ? ' и ' : '' }}{{ repeatAll.screens ? repeatAll.screens + ' ' + plural(repeatAll.screens, 'упражнение', 'упражнения', 'упражнений') : '' }} · по алгоритму FSRS</p>
          <p v-else-if="repeatAll.later.length">Всё отложено на потом — лежит в кармашке.</p>
          <p v-else>Повторять пока нечего — всё свежее{{ repeatAll.next ? `, следующее ${relWhen(repeatAll.next)}` : '' }}.</p>
        </div>
        <span v-if="repeatAll.steps.length" class="rpn">{{ repeatAll.list.length }}</span>
      </div>
      <div v-if="peek === 'rv-all'" class="pv rpv" style="--c: #9747ff; --d: #6b3fd1" @click.stop>
        <div class="pth" :class="{ flt: rvKinds.length > 1 }"><small>Повторение · весь курс</small>
        <div v-if="rvKinds.length > 1" class="rvf" role="group" aria-label="Какие упражнения">
          <button type="button" :class="{ on: rvShown === repeatAll }" :aria-pressed="rvShown === repeatAll" @click="pickKind(null, $event)">Все {{ repeatAll.list.length }}</button>
          <button v-for="f in rvKinds" :key="f.k" type="button" :class="{ on: rvShown !== repeatAll && rvKind === f.k }" :aria-pressed="rvShown !== repeatAll && rvKind === f.k" @click="pickKind(f.k, $event)"><i :style="{ background: kindColor({ kind: f.k }) }" />{{ f.k }} {{ f.n }}</button>
        </div>
          <small v-if="rvShown.steps.length">≈ {{ lessonMin(rvShown.steps) }} мин</small></div>
        <ul v-if="rvShown.list.length" class="rpl" :style="rvShown !== repeatAll && rvH ? { height: rvH + 'px' } : null"><li v-for="(o, k) in rvShown.list" :key="o.st.id" :class="{ pick: !of }" :role="of ? null : 'button'" :tabindex="of ? null : 0" :title="of ? null : 'Пройти это упражнение'" @click="goRepeatAt(rvShown, k)" @keydown.enter="goRepeatAt(rvShown, k)"><i :style="{ background: kindColor(o.st) }" :title="exName(o.st)" /><b>{{ o.w || '—' }}</b><bdi v-if="unitOfTask(o.t.id)?.title" class="pc" :title="[unitOfTask(o.t.id)?.title, o.t.title, exName(o.st)].filter(Boolean).join(' › ')">{{ unitOfTask(o.t.id).title }}</bdi><svg v-if="unitOfTask(o.t.id)?.title" class="ar a1" viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3.5L10.5 8L6 12.5" /></svg><bdi class="pn" :title="[unitOfTask(o.t.id)?.title, o.t.title, exName(o.st)].filter(Boolean).join(' › ')">{{ o.t.title }}</bdi><svg class="ar a2" viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3.5L10.5 8L6 12.5" /></svg><code class="kb" :style="{ color: kindColor(o.st) }" :title="[unitOfTask(o.t.id)?.title, o.t.title, exName(o.st)].filter(Boolean).join(' › ')">{{ o.st.kind }}</code><em>{{ o.pct == null ? 'ошибка' : o.pct + '%' }}</em><button v-if="!of" type="button" class="lb" title="Повторю позже" :aria-label="'Повторю позже: ' + (o.w || exName(o.st))" @click.stop="later.park(laterKey(o), o.st.id)" @keydown.enter.stop><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z" /></svg></button></li></ul>
        <p v-if="repeatAll.list.length > 1 && !of" class="psub">Нажмите любое упражнение — можно проходить в любом порядке. За раз — до {{ RV_MAX }} одного типа.</p>
        <button v-if="repeatAll.steps.length && !of" class="pgo" @click="goRepeat(rvShown)">Повторить</button>
        <p v-else-if="!repeatAll.steps.length && !repeatAll.later.length" class="psub">Слова и упражнения вернутся сюда сами, когда начнут забываться.</p>
        <div v-if="repeatAll.later.length" class="pk">
          <button type="button" class="pkh" :aria-expanded="laterOpen" @click="laterOpen = !laterOpen"><span>Повторю позже · {{ repeatAll.later.length }}</span><span aria-hidden="true">{{ laterOpen ? '▲' : '▼' }}</span></button>
          <template v-if="laterOpen">
            <ul><li v-for="(o, k) in repeatAll.later" :key="o.st.id"><button type="button" class="pkw" title="Пройти это упражнение" @click="goLater(k)"><i :style="{ background: kindColor(o.st) }" /><b>{{ o.w || '—' }}</b></button><button type="button" class="pkr" :aria-label="'Вернуть: ' + (o.w || exName(o.st))" @click="later.unpark(laterKey(o))">вернуть</button></li></ul>
            <button type="button" class="pgo ghost" @click="goLater()">Повторить отложенные</button>
          </template>
        </div>
      </div>
      <template v-for="u in units" :key="u.id">
      <section class="un" :class="{ all: u.tasks.length && u.pct === 100, sq: u.look === 'sq' }">
        <template v-if="u.title">
          <div class="uh"><b>{{ u.title }}<template v-if="u.sub">: {{ u.sub }}</template></b><svg v-if="u.tasks.length && u.pct === 100" viewBox="0 0 24 24" class="uok"><circle cx="12" cy="12" r="10" /><path d="M7.5 12.3l3 3 6-6.5" /></svg><small v-if="ltDay(u)" class="ltd">сегодня <b class="ltn">{{ durExact(ltDay(u)) }}</b></small></div>
          <div class="ubar"><i :style="{ width: u.pct + '%' }" /><em :style="{ left: u.pct + '%', transform: `translate(-${u.pct}%, -50%)` }">{{ u.pct }}%</em></div>
        </template>
        <div v-for="(x, k) in u.tasks" :key="x.id" class="vrow" :data-tid="x.id" :class="[state(x), { first: k === 0, last: k === u.tasks.length - 1, peek: peek === x.id, rs: !!resumeOf(x, u) }]" :style="rsSt(x, u)">
          <button class="bead" :class="[x.type, state(x), { open: inline === x.id, rs: !!resumeOf(x, u) }]" @pointerenter="hover($event, true)" @pointerleave="hover($event, false)" :style="rsSt(x, u)" :title="(T[x.type] ?? T.lesson).t" @click="tap(x)">
            <video v-if="(x.type === 'video' || x.ck === 'video') && fileOf(x)" :src="fileOf(x)" class="vid" muted loop playsinline preload="metadata" />
            <img v-else-if="(x.type === 'photo' || x.ck === 'photo') && fileOf(x)" :src="fileOf(x)" class="vid img" :class="{ round: x.ck }" alt="" />
            <svg v-else-if="resumeOf(x, u)" viewBox="0 0 24 24" class="ic rsi"><path d="M8 5.5v13l10.5-6.5z" /></svg>          <!-- оборвался — оранжевый с «▶», как на макете «Продолжить с места» -->
            <svg v-else viewBox="0 0 24 24" class="ic" v-html="(T[x.type] ?? T.lesson).ic" />
            <svg v-if="state(x) === 'done'" viewBox="0 0 24 24" class="ok"><circle cx="12" cy="12" r="11" /><path d="M7 12.3l3.2 3.2 6.3-6.8" /></svg>
          </button>
          <div class="cap" role="button" tabindex="0" @click="tap(x)" @keydown.enter="tap(x)"><span v-if="state(x) === 'current'" class="start" :style="{ '--c': (T[x.type] ?? T.lesson).c }">Сейчас</span><span class="ct" :title="x.title || (T[x.type] ?? T.lesson).t">{{ x.title || (T[x.type] ?? T.lesson).t }}</span><span v-if="x.sub" class="csub">{{ x.sub }}</span><small>{{ [x.type === 'lesson' ? '' : (T[x.type] ?? T.lesson).t, ltOf(x) ? '' : qnOf(x, u), ready(x) ? `≈ ${lessonMin(stepsOf(x))} мин` : ''].filter(Boolean).join(' · ') }}</small>          <!-- 26.11.2026: у урока слово «Урок» не пишем — лишнее --><span v-if="ltOf(x)" class="ltt">⏱ {{ durExact(ltOf(x).total) }}</span></div>
          <div v-if="ltOf(x)" class="lt" :class="{ ck: x.type === 'checkpoint', ov: stepsOf(x).length > 10, sc: stepsOf(x).length > 20 }" :style="{ '--n': ltCols(stepsOf(x).length) }"><div v-lsc class="lsc"><div v-for="c in ltCells(x, u)" :key="c.id" class="lc" :class="{ d: c.done, rs: c.rs, f: c.f, go: canGo(x) }" :role="canGo(x) ? 'button' : null" :tabindex="canGo(x) ? 0 : null" :title="`Упражнение ${c.q}${c.x > 1 ? ` · проходили ×${c.x}` : ''}${canGo(x) ? ' · нажмите, чтобы открыть' : ''}`" @click.stop="goQ(x, c.k)" @keydown.enter.stop="goQ(x, c.k)"><b>{{ c.t }}</b><i>{{ c.q }}<em v-if="c.x > 1" class="xn">×{{ c.x }}</em></i></div></div></div>          <!-- время по вопросам: кружок = вопрос, не пройденные серые -->
          <div v-if="resumeOf(x, u)" class="rsr"><span v-if="resumeOf(x, u)" class="rsm" :title="`Остановились: упражнение ${resumeOf(x, u).at + 1} из ${resumeOf(x, u).n}`"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>Остановились: упражнение {{ resumeOf(x, u).at + 1 }} из {{ resumeOf(x, u).n }}<template v-if="resumeOf(x, u).name"> · «{{ resumeOf(x, u).name }}»</template></span></div>          <!-- «Остановились: упражнение N из M» — отдельной строкой под уроком, как раньше -->
          <!-- карточка урока перед стартом -->
          <div v-if="peek === x.id" class="pv" @click.stop>
            <div class="pth"><small><svg viewBox="0 0 24 24" v-html="(T[x.type] ?? T.lesson).ic" />{{ [(T[x.type] ?? T.lesson).t, qnOf(x, u)].filter(Boolean).join(' · ') }}</small><small v-if="ready(x)">≈ {{ lessonMin(stepsOf(x)) }} мин</small></div>
            <b>{{ x.title || (T[x.type] ?? T.lesson).t }}</b>
            <p v-if="x.sub" class="psub">{{ x.sub }}</p>
            <template v-if="!ready(x)">
              <p>{{ x.type === 'tutor' ? 'Занятие с репетитором — проходит на уроке.' : x.type === 'reward' ? 'Награда за пройденный Chapter.' : x.type === 'checkpoint' ? 'Чекпоинт собирается сам из уроков этой Chapter, но в них пока нет проверяемых экранов (выбор, пары, собрать, пропуск).' : 'В этом уроке пока нет экранов — их собирают в редакторе («Интерактив»).' }}</p>
              <button v-if="canMark(x)" class="pgo" @click="markDone(x)">Готово — дальше</button>
              <button v-else-if="INTERACTIVE.includes(x.type) && !student" class="pgo ghost" @click="edit">Открыть в редакторе</button>
            </template>
            <template v-else>
            <p>{{ screens(stepsOf(x).length) }}{{ state(x) === 'done' ? ' · уже пройден' : '' }}</p>
            <p v-if="x.type === 'checkpoint'" class="cka">{{ ckParts(x).fromErrors ? `Собран сам: ${ckParts(x).auto.length} — где ${student ? 'вы ошибались' : of ? 'ученик ошибался' : 'были ошибки'} в уроках Chapter` : `Собран сам из уроков Chapter: ${ckParts(x).auto.length}` }}{{ ckParts(x).own.length ? ` + ${ckParts(x).own.length} от преподавателя` : '' }}</p>
            <!-- пройденный — как в Busuu: повторить навыки (в разработке) или пройти урок заново -->
            <template v-if="state(x) === 'done'">
              <template v-if="resumeOf(x, u)">
                <div class="rsb"><i :style="{ width: Math.round((resumeOf(x, u).at / resumeOf(x, u).n) * 100) + '%' }" /></div>
                <p class="rsp">Проходили заново и остановились на упражнении {{ resumeOf(x, u).at + 1 }} из {{ resumeOf(x, u).n }}<template v-if="resumeOf(x, u).name"> — «{{ resumeOf(x, u).name }}»</template></p>
                <button class="pgo rso" @click="go(x, resumeOf(x, u).at)">Продолжить с {{ resumeOf(x, u).at + 1 }}-го</button>
              </template>
              <button v-if="!of" class="pgo" title="Коротко: до 10 заданий только по этому уроку — где ошибались, что забывается, слабые слова" @click="skillsReview(x)">Повторить навыки</button>
              <button class="pgo ghost" @click="go(x)">Пройти заново</button>
            </template>
            <button v-else-if="!of && state(x) === 'todo'" class="pgo" disabled title="Курс проходится по порядку — и учеником, и преподавателем">Сначала пройдите предыдущие</button>
            <template v-else-if="resumeOf(x, u)">
              <div class="rsb"><i :style="{ width: Math.round((resumeOf(x, u).at / resumeOf(x, u).n) * 100) + '%' }" /></div>
              <p class="rsp">Остановились на упражнении {{ resumeOf(x, u).at + 1 }} из {{ resumeOf(x, u).n }}<template v-if="resumeOf(x, u).name"> — «{{ resumeOf(x, u).name }}»</template></p>
              <div class="rsg"><button class="pgo rso" @click="go(x, resumeOf(x, u).at)">Продолжить с {{ resumeOf(x, u).at + 1 }}-го</button><button class="pgo ghost" @click="markRs(x, -1); go(x)">Заново</button></div>
            </template>
            <button v-else class="pgo" @click="go(x)">Поехали!</button>
            </template>
          </div>
          <!-- открыт прямо тут: кружок крупно со звуком / фото -->
          <div v-if="inline === x.id" class="kin" @click.stop>
            <video v-if="x.type === 'video' && fileOf(x)" :src="fileOf(x)" class="kbig" autoplay playsinline @click="$event.target.paused ? $event.target.play() : $event.target.pause()" @ended="$event.target.currentTime = 0" />
            <img v-else-if="x.type === 'photo' && fileOf(x)" :src="fileOf(x)" class="pbig" alt="" />
            <p v-else class="hint">{{ x.type === 'video' ? 'Кружок ещё не загружен' : 'Фото ещё не загружено' }}</p>
            <button v-if="canMark(x)" class="pgo" @click="markDone(x)">Посмотрел — дальше</button>
          </div>
        </div>
      </section>
      </template>
      <p v-if="!units.length" class="hint none">В курсе пока нет заданий</p>
    </div>

    <!-- открытое задание — во весь экран, как в Busuu -->
    <Teleport to="body">
      <div v-if="open" class="full" :class="{ split: rvChart && graphsOk && steps.length && !of && auth.role === 'teacher', simm: simMobile }" :style="{ '--pw': panelNow + 'px' }">
        <div v-if="isSplit && sizeTip" class="szt" :style="{ right: panelNow + 18 + 'px' }">{{ lessonW }} × {{ winH }}</div>
        <!-- преподаватель: график Review сверху урока — сразу видно, куда ушло слово после ответа (как график колоды в сессии) -->
        <template v-if="graphsOk && steps.length && !of && auth.role === 'teacher'">
          <div v-if="rvChart" class="spl" title="Потяните, чтобы изменить ширину урока — до ширины телефона" @pointerdown="dragSplit" />
          <div v-if="rvChart" class="rvd" :class="{ dark: gDark }">
            <div class="dtabs" role="tablist"><label class="gth" title="Тёмная тема панели" aria-label="Тёмная тема панели"><svg class="gmo" viewBox="0 0 24 24" aria-hidden="true"><path d="M20.5 14.2A8.5 8.5 0 1 1 9.8 3.5a6.8 6.8 0 0 0 10.7 10.7z" /></svg><input v-model="gDark" type="checkbox" role="switch" :aria-checked="gDark" /><i aria-hidden="true" /></label><button role="tab" :aria-selected="dockTab === 'curve'" :class="{ on: dockTab === 'curve' }" @click="dockTab = 'curve'">Слово сейчас</button><button role="tab" :aria-selected="dockTab === 'words'" :class="{ on: dockTab === 'words' }" @click="dockTab = 'words'">Где сейчас слова</button><button role="tab" :aria-selected="dockTab === 'ck'" :class="{ on: dockTab === 'ck' }" @click="dockTab = 'ck'">Путь → чекпоинты</button></div>
            <WordNow v-if="dockTab === 'curve'" :focus="pickedKey || focusKey" :items="dictWords" :cfg="{ retention: algo.retention, maxDays: algo.maxDays }" :lesson="open.title" dock />
            <div v-else-if="dockTab === 'words'" class="gw">
              <ReviewChart :items="dictWords" :cfg="{ retention: algo.retention, maxDays: algo.maxDays }" :lesson="open.title" dock tall />
              <!-- список слов — как в Review «Словарь»: слабые сверху; нажал — кривая слова во вкладке «Слово сейчас» -->
              <div v-if="wordRows.length" class="wt" role="table" aria-label="Слова ученика">
                <div class="wtr wth" role="row"><span>Слово</span><span>Перевод</span><span>Сила</span><span class="r">Помнит</span><span class="r">Повтор</span></div>
                <button v-for="r in wordRows" :key="r.x.key" class="wtr" role="row" :class="{ on: r.x.key === (pickedKey || focusKey) }" @click="pickWord(r.x.key)">
                  <span class="w1">{{ r.x.text }}</span><span class="w2">{{ r.x.tr }}</span>
                  <span class="w3"><i class="sb" :class="r.lv"><b /><b /><b /></i>{{ { new: 'Новое', weak: 'Слабое', medium: 'Среднее', strong: 'Сильное' }[r.lv] }}</span>
                  <span class="r" :class="r.st.failed || (r.st.recall != null && r.st.recall < algo.retention * 100) ? 'bad' : ''">{{ r.st.isNew ? '—' : r.st.failed ? 'ошибка' : r.st.recall + '%' }}</span>
                  <span class="r mu">{{ r.st.isNew ? '—' : dueIn(r.st.due) }}</span>
                </button>
              </div>
            </div>
            <!-- путь курса, как у ученика; справа: у урока — экраны с ошибкой (→ в чекпоинт), у чекпоинта и «Повторения» — что в них сейчас -->
            <div v-else class="ckp">
              <p class="ckh">Ошибка в уроке → экран уходит в чекпоинт своей Chapter. Слова и упражнения, которым пора по FSRS, — в «Повторение».</p>
              <template v-for="u in units" :key="'p' + u.id">
                <section class="un" :class="{ all: u.tasks.length && u.pct === 100, sq: u.look === 'sq' }">
                  <template v-if="u.title">
                    <div class="uh"><b>{{ u.title }}<template v-if="u.sub">: {{ u.sub }}</template></b></div>
                    <div class="ubar"><i :style="{ width: u.pct + '%' }" /><em :style="{ left: u.pct + '%', transform: `translate(-${u.pct}%, -50%)` }">{{ u.pct }}%</em></div>
                  </template>
                  <div v-for="(x, k) in u.tasks" :key="x.id" class="vrow" :class="[state(x), { first: k === 0, last: k === u.tasks.length - 1 }]" :style="{ '--c': (T[x.type] ?? T.lesson).c, '--d': (T[x.type] ?? T.lesson).d }">
                    <span class="bead" :class="[x.type, state(x), { live: open.id === x.id }]" :style="{ '--c': (T[x.type] ?? T.lesson).c, '--d': (T[x.type] ?? T.lesson).d }">
                      <svg viewBox="0 0 24 24" class="ic" v-html="(T[x.type] ?? T.lesson).ic" />
                      <svg v-if="state(x) === 'done'" viewBox="0 0 24 24" class="ok"><circle cx="12" cy="12" r="11" /><path d="M7 12.3l3.2 3.2 6.3-6.8" /></svg>
                      <em v-if="missItems(x).length" class="mb">{{ missItems(x).length }}</em>
                    </span>
                    <div class="cap"><span v-if="open.id === x.id" class="start" style="--c: #1cb0f6">Открыт</span>{{ x.title || (T[x.type] ?? T.lesson).t }}<small>{{ [x.type === 'lesson' ? '' : (T[x.type] ?? T.lesson).t, qnOf(x, u)].filter(Boolean).join(' · ') }}</small></div>
                    <div class="sd">
                      <template v-if="x.type === 'checkpoint' && ckInfo(x.id)">
                        <div class="sbx ck"><h4>{{ ckInfo(x.id).fromErrors ? 'Из ошибок' : ckInfo(x.id).items.length ? 'Ошибок нет — авто' : 'Пусто' }} · {{ ckInfo(x.id).items.length + ckInfo(x.id).own }} {{ plural(ckInfo(x.id).items.length + ckInfo(x.id).own, 'экран', 'экрана', 'экранов') }}</h4>
                          <div class="chs"><span v-for="i in ckInfo(x.id).items" :key="i.id" class="chp" :class="{ au: !ckInfo(x.id).fromErrors, hot: misses.has(i.id) }" :title="i.ex + (i.from ? ' · ' + i.from : '')">{{ i.w || i.ex }}<i>{{ i.ex }}</i></span><span v-if="ckInfo(x.id).own" class="chp own">+ {{ ckInfo(x.id).own }} от преподавателя</span></div>
                          <small v-if="!ckInfo(x.id).items.length && !ckInfo(x.id).own">В уроках нет проверяемых экранов — пройдётся кнопкой «Готово — дальше».</small>
                        </div>
                      </template>
                      <template v-else-if="missItems(x).length">
                        <div class="chs"><span v-for="i in missItems(x)" :key="i.id" class="chp" :class="{ hot: i.hot }">{{ i.w || i.ex }}<i>{{ i.ex }}</i></span><b class="to">→ в чекпоинт</b></div>
                      </template>
                      <span v-else-if="INTERACTIVE.includes(x.type) && state(x) !== 'todo'" class="chp no">ошибок нет</span>
                    </div>
                  </div>
                </section>
                <div v-if="rvInfo(u.id)" class="vrow rvr">
                  <span class="rpi" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M20 12a8 8 0 1 1-2.3-5.7" /><path d="M20 4v5h-5" /><path d="M9 12.5l2 2 4-4.5" /></svg></span>
                  <div class="cap">Повторение<small>{{ rvInfo(u.id).n ? `пора: ${rvInfo(u.id).words} сл. · ${rvInfo(u.id).screens} упр.` : 'пока нечего' + (rvInfo(u.id).next ? ' · следующее ' + rvInfo(u.id).next : '') }}</small></div>
                  <div class="sd"><div v-if="rvInfo(u.id).items.length" class="sbx rv"><h4>По FSRS · пора повторить</h4>
                    <div class="chs"><span v-for="i in rvInfo(u.id).items" :key="i.id" class="chp" :class="i.kind === 'screen' ? 'sc' : 'wd'" :title="i.ex + ' · ' + i.from">{{ i.w || i.ex }}<i>{{ i.pct == null ? (i.isNew ? 'новое' : 'ошибка') : i.pct + '%' }}</i></span></div></div></div>
                </div>
              </template>
            </div>
          </div>
        </template>
        <LessonPlayer v-if="steps.length" :key="open.id" :start="startAt" :steps="steps" :resolve="resolve" closable close-text="К курсу" :track="!of" :hist="histSnap" :review="of ? null : rvWords" :ck-log="of ? null : ckLog" :mem="screenMem" :item-of="screenItem" :can-later="open.id === 'rv-all'" @later="onLater" @answer="onAnswer" @word="onWord" @passed="onPassed" @step="curStep = $event; if (logged($event)) rlog?.step($event?.id); onStepRes($event)" @done="finish(open, $event)" @close="open = null" />
        <div v-else class="sh">
          <BackButton class="x" to="К курсу (Esc)" @click="open = null" />
          <template v-if="open.type === 'video'"><video v-if="fileOf(open)" class="kr" :src="fileOf(open)" controls autoplay playsinline /><p v-else>Кружок ещё не загружен</p><b>{{ open.title }}</b></template>
          <template v-else-if="open.type === 'photo'"><img v-if="fileOf(open)" class="ph" :src="fileOf(open)" alt="" /><p v-else>Фото ещё не загружено</p><b>{{ open.title }}</b></template>
          <template v-else>
            <span class="bi" :style="{ '--c': (T[open.type] ?? T.lesson).c }"><svg viewBox="0 0 24 24" v-html="(T[open.type] ?? T.lesson).ic" /></span>
            <b>{{ open.title || (T[open.type] ?? T.lesson).t }}</b>
            <p>{{ open.type === 'tutor' ? 'Занятие с репетитором — проходит на уроке.' : open.type === 'reward' ? 'Награда за пройденный Chapter.' : 'В этом задании пока нет экранов — соберите их в редакторе («Интерактив»).' }}</p>
            <button v-if="INTERACTIVE.includes(open.type)" class="btn primary" @click="edit">Открыть в редакторе</button>
          </template>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
.cv { display: grid; grid-template-columns: minmax(0, 1fr); gap: 10px; margin-bottom: 22px }
.vh { width: 100%; max-width: 620px; margin: 0 auto; font-size: 15px } .vh small { font-size: 12px; font-weight: 600; color: var(--hint) }
.tabs { flex-wrap: wrap; justify-self: start }
.none { text-align: center; margin: 0 }
/* курс — как рельс в редакторе */
.cr { display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; width: 100%; max-width: 620px; margin: 6px auto 0 }          /* minmax(0) — длинное название модуля не раздвигает курс шире телефона (21.11.2026) */
.ctl { margin: 0; font-size: 30px; font-weight: 900 }
.tbar { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; padding: 8px 12px; border: 1px solid var(--border); border-radius: 8px; font-size: 13px }
.tbar > b { white-space: nowrap } .tbar > .tnm { max-width: 40%; overflow: hidden; text-overflow: ellipsis; font-weight: 900 } .tpr { flex: 1; min-width: 80px; height: 6px; border-radius: 3px; background: var(--border); overflow: hidden } .tpr i { display: block; height: 100%; background: #1fbe78; transition: width .3s }
.trs { flex: none; display: inline-grid; place-items: center; width: 28px; height: 28px; padding: 0; border: 1px solid var(--border); border-radius: 50%; background: var(--card); font: inherit; font-size: 12px; font-weight: 700; color: var(--text); cursor: pointer; white-space: nowrap } .trs:hover { background: var(--surface) }
.trs svg { width: 13px; height: 13px; fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round }
.cpill { display: flex; align-items: center; gap: 8px; padding: 12px 14px; border: 1.5px solid var(--border); border-radius: 14px; font-size: 16px }
.cpill svg { width: 20px; height: 20px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round } .cpill span { color: var(--hint) }
.un { container-type: inline-size; display: grid; grid-template-columns: minmax(0, 1fr); min-width: 0; padding: 22px 24px 14px; border: 1.5px solid var(--border); border-radius: 22px; background: var(--card) }
.un.all { border-color: #1fbe78; background: #f2fbf7 }
.uh { display: flex; align-items: center; gap: 8px; white-space: nowrap; min-width: 0 }
.uh b { font-size: 24px; font-weight: 900; overflow: hidden; text-overflow: ellipsis }
.uok { flex: none; width: 22px; height: 22px } .uok circle { fill: #1fbe78 } .uok path { fill: none; stroke: #fff; stroke-width: 2.6; stroke-linecap: round; stroke-linejoin: round }
.ubar { position: relative; width: 100%; height: 10px; margin: 16px 0 12px; border-radius: 6px; background: var(--border) } .ubar i { display: block; height: 100%; border-radius: 6px; background: #1fbe78 }
.ubar em { position: absolute; top: 50%; padding: 1px 7px; border-radius: 8px; background: #1fbe78; color: #fff; font-size: 11px; font-weight: 900; font-style: normal }
/* строка рельса: линия, кружок, подпись */
.vrow { position: relative; display: flex; flex-wrap: wrap; align-items: center; align-content: flex-start; gap: 22px; min-height: 130px; padding-left: 6px }
.vrow::before { content: ''; position: absolute; left: 45px; top: 0; bottom: 0; width: 4px; margin-left: -2px; background: var(--border); z-index: 0 }
.vrow.done::before, .vrow.current::before { background: #1fbe78 } .vrow.current::before { bottom: auto; height: 65px }
.vrow.first::before { top: 65px } .vrow.last::before { bottom: auto; height: 65px } .vrow.first.current::before { display: none } .vrow.first.last::before { display: none }
.bead { position: relative; z-index: 1; flex: none; display: grid; place-items: center; width: 68px; height: 68px; padding: 0; border: 0; border-radius: 50%; color: #fff; background: var(--c); box-shadow: 0 0 0 3px var(--ring, #fff), 0 0 0 6px #1fbe78; cursor: pointer }
.bead:hover { filter: brightness(1.05) }
.bead.todo { background: var(--surface); color: #b7b7b7; box-shadow: 0 0 0 3px var(--ring, #fff), 0 0 0 6px var(--ring-todo, #e2e2e2) }
.bead.current { box-shadow: 0 0 0 3px var(--ring, #fff), 0 0 0 6px var(--c), 0 0 0 12px color-mix(in srgb, var(--c) 18%, transparent); animation: softpulse 2.4s ease-in-out infinite }
/* текущий урок — мягко «дышит», строка подсвечена, как в Busuu */
@keyframes softpulse { 0%, 100% { box-shadow: 0 0 0 3px var(--ring, #fff), 0 0 0 6px var(--c), 0 0 0 9px color-mix(in srgb, var(--c) 24%, transparent) } 50% { box-shadow: 0 0 0 3px var(--ring, #fff), 0 0 0 6px var(--c), 0 0 0 17px color-mix(in srgb, var(--c) 7%, transparent) } }
.vrow.current:not(.peek) { margin: 0 -14px; padding-left: 20px; padding-right: 14px; border-radius: 18px; background: #eef4fd } .vrow.current:not(.peek)::before { left: 59px }
.bead.photo { border-radius: 16px }
.ic { width: 30px; height: 30px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; pointer-events: none }
.un.sq .bead, .un.sq .bead.photo { border-radius: 20%; box-shadow: none !important; animation: none }          /* 25.11.2026: Chapter «Квадратики» — уроки квадратиками без обводки, как иконки iPhone */
.un.sq .bead.todo { background: #eef0f3 } .un.sq .bead .vid, .un.sq .bead .vid.img.round { border-radius: 20% }
.vid { position: absolute; inset: 0; width: 100%; height: 100%; border-radius: 50%; object-fit: cover; background: #000 } .vid.img { border-radius: 16px } .vid.img.round { border-radius: 50% }
.bead.todo .vid { filter: grayscale(1); opacity: .6 }
.ok { position: absolute; left: 50%; bottom: -12px; width: 22px; height: 22px; margin-left: -11px; pointer-events: none; z-index: 2 }
.ok circle { fill: #1fbe78; stroke: #fff; stroke-width: 2 } .ok path { fill: none; stroke: #fff; stroke-width: 2.6; stroke-linecap: round; stroke-linejoin: round }
.vrow > .bead { margin: 31px 0 }
.pgo:disabled { opacity: .55; cursor: default }
.cka { font-size: 13px; font-weight: 800; opacity: .9 }
.kin { flex: 0 0 100%; padding: 4px 0 18px 64px; position: relative; z-index: 1 } .kin .pgo { margin-top: 10px; max-width: 280px; --d: #1a8bc9 }
.kbig { display: block; width: 260px; height: 260px; border-radius: 50%; object-fit: cover; background: #000; cursor: pointer; box-shadow: 0 0 0 4px var(--ring, #fff), 0 0 0 7px #2aabee }
.pbig { display: block; max-width: 100%; max-height: 420px; border-radius: 16px }
.bead.open { box-shadow: 0 0 0 3px var(--ring, #fff), 0 0 0 6px var(--c), 0 0 0 12px color-mix(in srgb, var(--c) 18%, transparent) }
.cap { flex: 1 1 0; min-width: 0; display: grid; justify-items: start; gap: 3px; padding: 0; border: 0; background: none; font: inherit; text-align: left; font-size: 17px; font-weight: 800; color: var(--text); cursor: pointer }
.csub { font-size: 15px; font-weight: 500; color: #3b4048 } .pv .psub { margin: -2px 0 0; font-size: 16px; font-weight: 500; opacity: 1 }
.cap small { font-size: 14px; font-weight: 500; color: #4b5563 }
.start { margin-bottom: 4px; padding: 2px 8px; border-radius: 6px; background: var(--c); color: #fff; font-size: 10px; font-weight: 900; text-transform: uppercase }
/* карточка урока перед стартом (как в Busuu) */
.vrow.peek { margin: 0 -14px; padding-left: 20px; padding-right: 14px; border-radius: 18px; background: color-mix(in srgb, var(--c) 9%, #fff) }
.vrow.peek::before { left: 59px }
.pv { position: relative; z-index: 2; flex: 0 0 100%; display: grid; grid-template-columns: minmax(0, 1fr); gap: 6px; margin: -14px 0 18px; padding: 18px 20px 20px; border-radius: 18px; background: var(--c); color: #fff; box-shadow: 0 10px 28px color-mix(in srgb, var(--c) 35%, transparent) }
.pv::before { content: ''; position: absolute; left: 30px; top: -9px; border: 10px solid transparent; border-top: 0; border-bottom-color: var(--c) }
.pth { display: flex; justify-content: space-between; align-items: center; gap: 10px }
.pth small:first-child { display: flex; align-items: center; gap: 6px } .pth svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round }
.pgo.ghost { background: transparent; color: #fff; box-shadow: inset 0 0 0 2px rgba(255, 255, 255, .85) }
.pv small { font-size: 12px; font-weight: 900; letter-spacing: .06em; text-transform: uppercase; opacity: .85 }
.pv b { font-size: 22px; font-weight: 900; line-height: 1.2 } .pv p { margin: 0 0 8px; font-size: 14px; font-weight: 600; opacity: .9 }
.pgo { width: 100%; padding: 14px; border: 0; border-radius: 14px; background: var(--card); color: var(--d); font: inherit; font-size: 16px; font-weight: 900; cursor: pointer; box-shadow: 0 3px 0 rgba(0, 0, 0, .12) }
.pgo:active { transform: translateY(2px); box-shadow: none }
/* во весь экран */
.full { position: fixed; inset: 0; z-index: 1000; background: var(--card); display: flex; flex-direction: column }
.full :deep(.lp) { flex: 1; min-height: 0; height: auto }
.rvt { position: absolute; top: 18px; left: 64px; z-index: 3; display: inline-flex; align-items: center; gap: 6px; border: 0; border-radius: 12px; padding: 8px 12px; background: #eaf6fe; color: #1278b0; font: inherit; font-size: 13px; font-weight: 900; cursor: pointer } .rvt.on { background: #1cb0f6; color: #fff }
.rvd { flex: none; max-height: 55vh; overflow: auto; padding: 56px 14px 6px; border-bottom: 1px solid var(--border); color: var(--g-tx); background: var(--g-page);
  --g-page: var(--bg); --g-bg: var(--card); --g-tx: var(--text); --g-mu: var(--hint); --g-bd: var(--border); --g-grid: var(--surface); --g-seg: var(--surface); --g-sub: var(--surface); --g-avg: #7c3aed; --g-sel: #2563eb; --g-bar: var(--surface); --g-hov: var(--border); --g-acc: #1a73e8 }      /* светлая — как тема приложения */
/* тёмная тема панели — свои оттенки (не простое «инвертирование») */
.rvd.dark { --g-page: #17191c; --g-bg: #1e2023; --g-tx: #e8eaed; --g-mu: #9aa0a6; --g-bd: #33373d; --g-grid: #2a2d32; --g-seg: #2f3338; --g-sub: #26292d; --g-avg: #a78bfa; --g-sel: #60a5fa; --g-bar: #202225; --g-hov: #2a2d31; --g-acc: #8ab4f8; border-color: #33373d; color-scheme: dark;
  --card: #1e2023; --surface: #26292d; --border: #33373d; --text: #e8eaed; --hint: #9aa0a6; --hint-2: #6b7078; --blue-l: #263447; --blue: #8ab4f8 }      /* темы приложения внутри панели — для «Где сейчас слова» и пути */
.rvd.dark .ckp .un { background: var(--g-bg); border-color: var(--g-bd) } .rvd.dark .ckp .un.all { background: #17251e; border-color: #1f6f4a } .rvd.dark .ckp .uh b, .rvd.dark .ckp .cap { color: var(--g-tx) } .rvd.dark .ckp .cap small { color: var(--g-mu) }
.rvd.dark .ckp .ubar, .rvd.dark .ckp .vrow::before { background: #33373d } .rvd.dark .ckp .bead.todo { background: #2a2d31; color: #6b7078; box-shadow: 0 0 0 3px var(--g-page), 0 0 0 6px #33373d } .rvd.dark .ckp .bead { box-shadow: 0 0 0 3px var(--g-page), 0 0 0 6px #1fbe78 }
.rvd.dark .chp { background: #3a2326 } .rvd.dark .chp.au, .rvd.dark .chp.no { background: #2a2d31 } .rvd.dark .chp.wd { background: #1f2d3d } .rvd.dark .chp.sc { background: #2a2340 } .rvd.dark .chp.own { background: #2a2340; color: #c4b5fd }
.rvd.dark .sbx { background: #2a2216; box-shadow: inset 0 0 0 1px #5c4316 } .rvd.dark .sbx.rv { background: #221d33; box-shadow: inset 0 0 0 1px #3f3266 } .rvd.dark .ckp .rvr { background: #221d33; box-shadow: inset 0 0 0 1px #3f3266 } .rvd.dark .rpi { background: #2a2d31; box-shadow: none }
.rvd > * { max-width: 760px; margin: 0 auto }
.spl { display: none }
@media (min-width: 900px) {                    /* компьютер: урок слева, графики справа, между ними — перегородка (тянется) */
  .full.split { flex-direction: row }
  .full.split > :deep(.lp), .full.split > .sh { order: 1; flex: 1 1 0; min-width: 0; width: auto }
  .full.split .spl { order: 2; display: block; flex: none; width: 10px; z-index: 2; cursor: col-resize; background: var(--border); touch-action: none; position: relative }
  .full.split .spl::after { content: ''; position: absolute; left: 3.5px; top: 50%; width: 3px; height: 40px; margin-top: -20px; border-radius: 2px; background: #b5bac1 }
  .full.split .spl:hover, .full.split .spl:active { background: #d6ecfb }
  .full.split .rvd { order: 3; flex: 0 0 var(--pw); width: var(--pw); min-width: 0; max-width: calc(100vw - 330px); max-height: none; height: 100%; box-sizing: border-box; border-bottom: 0; padding-top: 0 }      /* ширина — ровно как задана (не сжимается уроком); сверху место под «Сейчас здесь» */
  .full.split .rvd > * { max-width: none } .full.split .dtabs { padding-right: 150px }      /* справа сверху — кнопки «Сейчас здесь» */
}
/* вкладки панели — как в DevTools: плоская полоса сверху, активная подчёркнута */
.dtabs { position: sticky; top: 0; z-index: 3; display: flex; overflow-x: auto; scrollbar-width: none; margin: 0 -14px 10px; padding: 0 8px; background: var(--g-bar); border-bottom: 1px solid var(--g-bd) }
.dtabs button { flex: none; font: inherit; font-size: 12.5px; font-weight: 700; border: 0; border-bottom: 2px solid transparent; margin-bottom: -1px; padding: 8px 11px 7px; background: none; color: var(--g-mu); cursor: pointer; white-space: nowrap }
.dtabs .gth { flex: none; display: inline-flex; align-items: center; gap: 7px; margin-right: 10px; padding-right: 10px; border-right: 1px solid var(--g-bd); font-size: 12px; font-weight: 600; color: var(--g-mu); cursor: pointer; user-select: none }      /* выключатель темы панели, как в iPhone — первым слева */
.gth .gmo { width: 15px; height: 15px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linejoin: round }          /* луна вместо надписи «Тёмная» (19.11.2026) */
.gth input { position: absolute; opacity: 0; width: 1px; height: 1px; pointer-events: none }
.gth i { position: relative; width: 30px; height: 18px; border-radius: 9px; background: var(--g-hov); transition: background .2s } .gth i::after { content: ''; position: absolute; top: 2px; left: 2px; width: 14px; height: 14px; border-radius: 50%; background: #fff; box-shadow: 0 1px 2px rgba(0, 0, 0, .3); transition: transform .2s }
.gth input:checked + i { background: #34c759 } .gth input:checked + i::after { transform: translateX(12px) } .gth input:focus-visible + i { outline: 2px solid var(--g-acc); outline-offset: 2px }
.dtabs button:hover { background: var(--g-hov); color: var(--g-tx) } .dtabs button.on { color: var(--g-acc); border-bottom-color: var(--g-acc) }
.mrs { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; font-size: 12.5px; font-weight: 700; color: var(--hint) } .mrs button { border: 0; border-radius: 10px; padding: 6px 12px; background: var(--border); color: var(--hint); font: inherit; font-size: 12.5px; font-weight: 900; cursor: pointer }
/* «Где сейчас слова» в панели: график + таблица слов (как в Review) */
.gw { display: grid; gap: 12px; container-type: inline-size }
.wt { display: grid; border: 1px solid var(--g-bd); border-radius: 8px; overflow: hidden; background: var(--g-bg); font-variant-numeric: tabular-nums }
.wtr { display: grid; grid-template-columns: minmax(0, 1.3fr) minmax(0, 1.2fr) 110px 64px 84px; gap: 10px; align-items: center; padding: 7px 12px; border: 0; border-top: 1px solid var(--g-bd); background: none; font: inherit; font-size: 12.5px; color: var(--g-tx); text-align: left; cursor: pointer }
.wtr:first-child { border-top: 0 } .wtr:hover:not(.wth) { background: var(--g-sub) } .wtr.on { background: var(--g-seg); box-shadow: inset 2px 0 0 var(--g-sel) }
.wth { cursor: default; font-size: 10.5px; font-weight: 600; letter-spacing: .04em; text-transform: uppercase; color: var(--g-mu); background: var(--g-bar) }
.wtr .r { text-align: right } .wtr .bad { color: #ef4444 } .wtr .mu { color: var(--g-mu) }
.w1 { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap } .w2 { color: var(--g-mu); overflow: hidden; text-overflow: ellipsis; white-space: nowrap }
.w3 { display: inline-flex; align-items: center; gap: 7px; color: var(--g-mu) }
.sb { display: inline-flex; align-items: flex-end; gap: 2px; height: 11px } .sb b { width: 3px; border-radius: 1px; background: var(--g-grid) } .sb b:nth-child(1) { height: 5px } .sb b:nth-child(2) { height: 8px } .sb b:nth-child(3) { height: 11px }
.sb.weak b:nth-child(1) { background: #ef4444 } .sb.medium b:nth-child(-n+2) { background: #f59e0b } .sb.strong b { background: #22c55e }
@container (max-width: 520px) { .wtr { grid-template-columns: minmax(0, 1fr) 96px 56px } .wtr .w2, .wtr > :last-child { display: none } }
/* «Путь → чекпоинты» в панели: тот же путь, компактнее, справа — что куда попадает */
.ckp { display: grid; gap: 10px } .ckh { margin: 0; font-size: 12px; font-weight: 700; color: var(--hint) }
.ckp .un { padding: 14px 16px 6px; border-radius: 16px } .ckp .uh b { font-size: 17px } .ckp .ubar { height: 8px; margin: 10px 0 6px }
.ckp .vrow { min-height: 84px; gap: 12px; flex-wrap: nowrap } .ckp .vrow::before { left: 33px } .ckp .vrow.current::before { height: 42px } .ckp .vrow.first::before { top: 42px } .ckp .vrow.last::before { height: 42px }
.ckp .vrow > .bead { margin: 18px 0; width: 48px; height: 48px; cursor: default } .ckp .ic { width: 22px; height: 22px } .ckp .ok { width: 18px; height: 18px; margin-left: -9px; bottom: -9px }
.ckp .bead.current { animation: none } .ckp .bead.live { box-shadow: 0 0 0 3px var(--ring, #fff), 0 0 0 6px #1cb0f6, 0 0 0 11px rgba(28, 176, 246, .2) }
.ckp .vrow.current { margin: 0; padding-left: 6px; padding-right: 0; background: none } .ckp .vrow.current::before { left: 33px }
.ckp .cap { flex: 0 0 132px; min-width: 0; font-size: 14px; cursor: default } .ckp .cap small { font-size: 11.5px }
.mb { position: absolute; top: -5px; right: -7px; z-index: 3; min-width: 18px; height: 18px; padding: 0 4px; box-sizing: border-box; border-radius: 9px; background: #ff4b4b; color: #fff; font-size: 11px; font-weight: 900; font-style: normal; display: grid; place-items: center; box-shadow: 0 0 0 2px #fff }
.sd { flex: 1; min-width: 0; padding: 8px 0 }
.chs { display: flex; flex-wrap: wrap; align-items: center; gap: 4px }
.chp { display: inline-flex; align-items: baseline; gap: 5px; max-width: 100%; padding: 3px 8px; border-radius: 7px; font-size: 12px; font-weight: 800; background: #fff5f5; box-shadow: inset 2px 0 0 #ff4b4b; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; transition: background .3s }
.chp i { font-style: normal; font-size: 10.5px; font-weight: 700; color: #e53935 } .chp.au { background: var(--surface); box-shadow: inset 2px 0 0 #b5bac1 } .chp.au i { color: #888 }
.chp.wd { background: #f2f9ff; box-shadow: inset 2px 0 0 #1cb0f6 } .chp.sc { background: #f6f1ff; box-shadow: inset 2px 0 0 #9747ff } .chp.own { background: #efe8ff; box-shadow: none; color: #6b3fd1 }
.chp.no { background: var(--surface); box-shadow: none; color: var(--hint) } .chp.hot { background: #fff0c2; animation: ckpop .5s ease-out } @keyframes ckpop { from { transform: scale(.9) } }
.to { font-size: 11px; font-weight: 900; color: #e53935 }
.sbx { display: grid; gap: 5px; padding: 8px 10px; border-radius: 10px; background: #fff8ef; box-shadow: inset 0 0 0 1.5px #ffd59a } .sbx h4 { margin: 0; font-size: 11px; font-weight: 900; text-transform: uppercase; letter-spacing: .02em; color: #b06a00 } .sbx small { font-size: 11.5px; color: var(--hint); font-weight: 600 }
.sbx.rv { background: #f7f2ff; box-shadow: inset 0 0 0 1.5px #d8c3ff } .sbx.rv h4 { color: #6b3fd1 }
.ckp .rvr { min-height: 70px; padding: 0 16px; border-radius: 16px; background: #f7f3ff; box-shadow: inset 0 0 0 1.5px #e6dcff } .ckp .rvr::before { display: none } .ckp .rvr .rpi { width: 44px; height: 44px; margin-left: 2px } .ckp .rvr .rpi svg { width: 24px; height: 24px }
.rpt { display: flex; align-items: center; gap: 16px; margin: 12px 0; padding: 16px 18px; border-radius: 18px; background: #f4f7fb; box-shadow: inset 0 0 0 1.5px var(--border); cursor: pointer; transition: background .15s }
.rpt:hover, .rpt.on { background: #ecf3fc } .rpt.due { background: #f3efff; box-shadow: inset 0 0 0 1.5px #ddd0ff } .rpt.due:hover, .rpt.due.on { background: #ebe4ff }
.rpi { flex: none; width: 52px; height: 52px; border-radius: 50%; display: grid; place-items: center; background: var(--card); box-shadow: 0 2px 0 var(--border) } .rpi svg { width: 28px; height: 28px; fill: none; stroke: #9747ff; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round }
.rpt:not(.due) .rpi svg { stroke: #9aa0a8 }
.rpt-t { display: grid; gap: 3px; min-width: 0 } .rpt-t b { font-size: 16px; font-weight: 900 } .rpt-t p { margin: 0; font-size: 13.5px; font-weight: 600; color: var(--hint); line-height: 1.45 }
.rec { justify-self: start; font-size: 11px; font-weight: 900; color: #fff; background: #6b3fd1; padding: 2px 9px; border-radius: 8px }
.rpv { margin: -4px 0 12px } .rpv::before { left: 40px }
.rpl { margin: 0; padding: 0; list-style: none; display: grid; grid-template-columns: 2px 8px minmax(0, 1fr) fit-content(150px) 4px fit-content(80px) 4px auto auto 32px 2px; column-gap: 8px; row-gap: 4px; align-content: start }
.rpl li > .lb { grid-column: 10 } .lb { display: grid; place-items: center; width: 32px; height: 32px; margin: -6px 0; padding: 0; border: 0; border-radius: 8px; background: none; color: inherit; cursor: pointer } .lb:hover, .lb:focus-visible { background: rgba(255, 255, 255, .28) } .lb svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linejoin: round }
@media (max-width: 560px) { .pv .rpl .pc, .pv .rpl .a1, .pv .rpl .a2, .pv .rpl .kb { display: none } }          /* на телефоне слово важнее главы и тега: иначе с луной от него оставалось «j…» */
.pk { display: grid; gap: 4px; padding: 4px 8px 8px; border: 2px dashed rgba(255, 255, 255, .55); border-radius: 14px } .pk ul { margin: 0; padding: 0; list-style: none; display: grid; gap: 4px } .pk li { display: flex; align-items: center; gap: 6px }
.pk button:not(.pgo) { border: 0; background: none; color: inherit; font: inherit; cursor: pointer } .pkh { display: flex; justify-content: space-between; min-height: 36px; align-items: center; padding: 0 4px; font-weight: 900 !important; font-size: 14px !important }
.pkw { flex: 1; min-width: 0; display: flex; align-items: center; gap: 8px; min-height: 36px; padding: 0 4px; text-align: left } .pkw i { flex: none; width: 8px; height: 8px; border-radius: 50% } .pkw b { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 14px } .pkr { flex: none; min-height: 36px; padding: 0 8px; font-size: 12px !important; font-weight: 800 !important; text-decoration: underline; text-underline-offset: 3px }
.rpl li.pick { cursor: pointer; transition: background .12s } .rpl li.pick:hover, .rpl li.pick:focus-visible { background: rgba(255, 255, 255, .32); outline: none } .rpl li.pick:active { background: rgba(255, 255, 255, .42) }
.rpl li { display: grid; grid-template-columns: subgrid; grid-column: 1 / -1; align-items: center; padding: 7px 0; border-radius: 10px; background: rgba(255, 255, 255, .16); font-size: 13px } .rpl i { flex: none; width: 8px; height: 8px; border-radius: 50%; background: #8fdcff }
.rpl .ar { width: 14px; height: 14px; vertical-align: -3px; margin: 0; justify-self: center; fill: none; stroke: currentColor; stroke-width: 1.1; stroke-linecap: round; stroke-linejoin: round; opacity: .8 } .rpl .kb { display: inline-block; justify-self: start; font: inherit; font-size: 11.5px; font-weight: 800; line-height: 1.55; padding: 0 7px; border-radius: 99px; background: rgba(255, 255, 255, .2) }          /* боковые поля строки — две узкие крайние колонки (2px + gap 8px = 10px): у subgrid свой padding «съедает» фиксированную колонку, и кружок наезжал на слово */
.rpl li > i { grid-column: 2 } .rpl li > b { grid-column: 3 } .rpl .pc { grid-column: 4 } .rpl .a1 { grid-column: 5 } .rpl .pn { grid-column: 6 } .rpl .a2 { grid-column: 7 } .rpl .kb { grid-column: 8 } .rpl li > em { grid-column: 9 }          /* та же схема, что в журнале: вопрос | глава (режется «…») | урок | тег по левому краю | результат; колонки общие у всех строк списка (subgrid), группа прижата вправо */
/* 11.12.2026: подпись — Chapter › урок › kind; kind на подложке в цвет кружка и всегда виден (обрезается только путь). Колонки общие у всех строк (subgrid): слово — по самому длинному, но не шире 40%, дальше подпись и процент — ничего не плывёт */
@supports not (grid-template-columns: subgrid) { .rpl { grid-template-columns: minmax(0, 1fr) } .rpl li { display: flex; align-items: center; gap: 8px; padding: 7px 10px } .rpl li > b { flex: 1 } .rpl li > em { margin-left: auto } }
.pv .rpl b { min-width: 0; font-size: 14px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap } .rpl .pc, .rpl .pn { min-width: 0; opacity: .85; font-weight: 600; font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap } .rpl .ar { opacity: .8; flex: none } .rpl .kb { flex: none } .rpl em { justify-self: end; font-style: normal; font-weight: 900; font-size: 12px; background: rgba(255, 255, 255, .2); padding: 1px 6px; border-radius: 6px }
.sh { position: relative; flex: 1; display: grid; align-content: center; justify-items: center; gap: 12px; padding: 30px 24px; text-align: center }
.sh p { margin: 0; color: var(--hint); font-weight: 600; font-size: 14px } .sh b { font-size: 18px }
.x { position: absolute; left: 18px; top: 18px }
/* на компьютере меню приложения слева остаётся видно поверх урока — в любой момент можно уйти в другой раздел */
@media (min-width: 1024px) { .full { z-index: 9; padding-left: 116px } .x { left: 134px } }
@media (min-width: 1024px) { .rvt { left: 180px } }
@media (max-width: 1023px) { .rvt, .rvd, .spl { display: none !important } }          /* 29.11.2026: уже 1024px — «Графики» нет (было: только до 560px) */          /* 25.11.2026: на телефоне графиков нет — место под полосу прогресса */          /* 19.11.2026: «Графики» — сверху, справа от «назад» (было внизу слева) */
.rvt svg { width: 16px; height: 16px; flex: none; fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round }
@media (max-width: 600px) { .rvt span { display: none } .rvt { padding: 8px 9px } }
@media (max-width: 600px) { .un { padding: 16px 14px 10px; border-radius: 18px } .uh b { font-size: 20px } }          /* телефон: модуль с меньшими полями */          /* на телефоне — только значок, не налезает на полоску */
/* урок уже 1024 (перегородку увели влево) — как на телефоне: меню приложения нет, урок во всю свою ширину */
.full.split.simm { padding-left: 0 } .full.split.simm .x { left: 18px } .full.split.simm .rvt { left: 64px }
/* размер урока, пока тянем перегородку, — как в DevTools */
.szt { position: absolute; top: 8px; z-index: 5; padding: 3px 8px; border-radius: 6px; background: rgba(32, 33, 36, .88); color: #fff; font-size: 12px; font-weight: 700; font-variant-numeric: tabular-nums; pointer-events: none }      /* справа сверху на компьютере — панель «Сейчас здесь» (курсор, чат); кнопка — внизу слева, у «Продолжить» */
.kr { width: min(360px, 80vw); height: min(360px, 80vw); border-radius: 50%; object-fit: cover; background: #000 }
.ph { max-width: min(900px, 92vw); max-height: 75vh; border-radius: 14px }
.bi { display: grid; place-items: center; width: 80px; height: 80px; border-radius: 50%; background: var(--c); color: #fff }
.bi svg { width: 38px; height: 38px; fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round }

/* ── Тёмная тема (05.12.2026): светлые панели были зашиты цветами — «Повторение», «Сейчас», карточки, плашки; в тёмной теме текст на них не читался ── */
html[data-theme='dark'] .vrow { --ring: var(--bg); --ring-todo: var(--border) }
html[data-theme='dark'] .vrow.current:not(.peek) { --row: color-mix(in srgb, var(--c, #1cb0f6) 16%, var(--bg)); background: var(--row); --ring: var(--row) }
html[data-theme='dark'] .vrow.peek { --row: color-mix(in srgb, var(--c, #1cb0f6) 18%, var(--bg)); background: var(--row); --ring: var(--row) }
html[data-theme='dark'] .cap small { color: var(--hint) }
html[data-theme='dark'] .csub { color: #c3d0d6 }
html[data-theme='dark'] .un.all { background: #17251e }
html[data-theme='dark'] .bead.todo { color: var(--hint-2) }
html[data-theme='dark'] .un.sq .bead.todo { background: var(--surface) }
html[data-theme='dark'] .ok circle { stroke: var(--bg) }
html[data-theme='dark'] .mb { box-shadow: 0 0 0 2px var(--bg) }
html[data-theme='dark'] .kbig { --ring: var(--bg) }
html[data-theme='dark'] .rvt { background: var(--blue-l); color: #6cc7f5 }
html[data-theme='dark'] .rvt.on { background: #1cb0f6; color: #fff }
/* «Повторение» */
html[data-theme='dark'] .rpt { background: var(--surface) }
html[data-theme='dark'] .rpt:hover, html[data-theme='dark'] .rpt.on { background: #28393f }
html[data-theme='dark'] .rpt.due { background: var(--purple-l); box-shadow: inset 0 0 0 1.5px #4a3770 }
html[data-theme='dark'] .rpt.due:hover, html[data-theme='dark'] .rpt.due.on { background: #382a52 }
html[data-theme='dark'] .rpt.all.due { background: #7b4df0; box-shadow: none }
html[data-theme='dark'] .rpt.all.due:hover, html[data-theme='dark'] .rpt.all.due.on { background: #6c3fe0 }
/* чекпоинт: плашки слов и блоки */
html[data-theme='dark'] .chp { background: var(--red-l) }
html[data-theme='dark'] .chp.wd { background: var(--blue-l) }
html[data-theme='dark'] .chp.sc { background: var(--purple-l) }
html[data-theme='dark'] .chp.own { background: #3a2a57; color: #c9b2ff }
html[data-theme='dark'] .chp.hot { background: var(--orange-l) }
html[data-theme='dark'] .sbx { background: var(--orange-l); box-shadow: inset 0 0 0 1.5px #6b4a1c }
html[data-theme='dark'] .sbx h4 { color: #ffb347 }
html[data-theme='dark'] .sbx.rv { background: var(--purple-l); box-shadow: inset 0 0 0 1.5px #5a3f8a }
html[data-theme='dark'] .sbx.rv h4 { color: #c9b2ff }
html[data-theme='dark'] .ckp .rvr { background: var(--purple-l); box-shadow: inset 0 0 0 1.5px #4a3770 }
/* «С места» */
html[data-theme='dark'] .rsm { background: var(--orange-l); color: #ffb347 }
html[data-theme='dark'] .rsb { background: var(--border) }
html[data-theme='dark'] .rsp { color: #ffb347 !important }
</style>

<!-- не scoped: меню приложения (BottomNav) — вне этого компонента; в «телефонной» ширине урока его нет, как на телефоне -->
<style>
html.sim-mobile nav.nav { display: none }
/* «Повторить сейчас» по всему курсу — наверху пути: пора — заливка фиолетовым, как в песочнице */
.rvf { display: flex; gap: 6px; min-width: 0; margin: -4px auto -4px 0; overflow-x: auto; scrollbar-width: none }          /* фильтр по виду — в строке заголовка: высоту окна не увеличивает */
.rvf button { flex: none; display: inline-flex; align-items: center; gap: 6px; height: 24px; padding: 0 10px; border: 0; border-radius: 99px; background: rgba(255, 255, 255, .18); color: #fff; font: inherit; font-size: 12px; font-weight: 800; cursor: pointer }
.pth > small:last-child { flex: none }
@media (max-width: 560px) { .pth.flt > small:first-child { display: none } }          /* на телефоне заголовок уступает место кнопкам: «Повторить сейчас» уже написано выше */
.rvf button.on { background: #fff; color: #5b2bbf } .rvf i { width: 8px; height: 8px; border-radius: 50% }
.rpt.all.due { background: #7b4df0; box-shadow: none; color: #fff } .rpt.all.due:hover, .rpt.all.due.on { background: #6c3fe0 }
.rpt.all.due .rpt-t p { color: rgba(255, 255, 255, .85) } .rpt.all.due .rpi { background: rgba(255, 255, 255, .18); box-shadow: none } .rpt.all.due .rpi svg { stroke: #fff }
.rpn { margin-left: auto; flex: none; display: grid; place-items: center; min-width: 28px; height: 28px; padding: 0 6px; box-sizing: border-box; border-radius: 99px; background: #fff; color: #6c3fe0; font-size: 14px; font-weight: 900 }
/* «С места» (26.11.2026) */
/* 26.11.2026: длинная плашка «Остановились…» сталкивала подпись под кружок — подпись теперь занимает остаток строки (flex 1, min-width 0), плашка переносится */
/* 07.12.2026: время по урокам за сегодня (utils/lessonTime.js) */
.ltt { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 8px; width: fit-content; max-width: 100%; margin-top: 2px; padding: 2px 10px; border-radius: 999px; background: #dff5ea; color: #0f7f52; font-size: 13px; font-weight: 800; font-variant-numeric: tabular-nums } .ltt i { font-style: normal; font-size: 12px; font-weight: 700; color: #5f6b66 }
.ltd { margin-left: auto; flex: none; font-size: 13px; font-weight: 700; color: var(--hint, #6b7570) } .ltd .ltn { font-size: 20px; font-weight: 800; line-height: 1; color: #0f7f52; font-variant-numeric: tabular-nums; vertical-align: -2px }          /* «сегодня» — серым, само время крупно и жирно, как в макете */
.lt { container-type: inline-size; flex: 1 1 0; min-width: 0; min-height: 80px; box-sizing: border-box; margin: 0; display: grid; grid-template-columns: repeat(var(--n), minmax(0, 1fr)); align-content: center; gap: 8px 0; padding: 8px 12px; border: 2px solid color-mix(in srgb, #1fbe78 24%, var(--card)); border-radius: 18px; background: var(--card) }          /* как на макете: рамка в цвет урока, кружки крупные; больше 10 — внахлёст */
.lc { --dot: clamp(22px, calc((100cqw - 32px) / var(--n) - 10px), 36px); position: relative; min-width: 0; display: grid; justify-items: center; gap: 6px }
.lc b { width: 100%; height: 16px; overflow: hidden; text-align: center; text-overflow: ellipsis; white-space: nowrap; font-size: clamp(12px, calc(var(--dot) * .42), 15px); font-weight: 700; line-height: 16px; color: var(--text); font-variant-numeric: tabular-nums }          /* время — над кружком (как в плеере), номер вопроса — внутри */
.lc.go { cursor: pointer } .lc.go:hover i { transform: translateY(-1px); filter: brightness(1.05) } .lc.go:focus-visible { outline: 2px solid #1fbe78; outline-offset: 2px; border-radius: 12px }
.lc i { position: relative; z-index: 1; display: grid; place-items: center; width: var(--dot); height: var(--dot); box-sizing: border-box; border: 2.5px solid var(--border); border-radius: 50%; background: var(--surface); color: #b7b7b7; font-size: clamp(10px, calc(var(--dot) * .3), 12px); font-style: normal; font-weight: 800; font-variant-numeric: tabular-nums; white-space: nowrap }
.lc::before { content: ''; position: absolute; top: calc(22px + var(--dot) / 2 - 2px); left: -50%; width: 100%; height: 4px; border-radius: 2px; background: var(--border) } .lc.f::before { display: none }
.lc.d i { border-color: transparent; background: var(--green, #58cc02); color: #fff; box-shadow: 0 0 0 2px #fff, 0 0 0 4px #1fbe78 } .lc.d::before { background: #1fbe78 }
.lc .xn { position: absolute; top: -7px; right: -10px; padding: 0 3px; border-radius: 7px; background: #7b4df0; color: #fff; font-size: 9px; font-style: normal; font-weight: 900; line-height: 12px; box-shadow: 0 0 0 1.5px var(--card) }          /* повтор: ×2 — как в плеере */
.lc.rs i { border-color: transparent; background: #ff9600; color: #fff; box-shadow: 0 0 0 2px #fff, 0 0 0 4px #ff9600 }          /* «остановились здесь» — оранжевый, не зелёный «пройден» (09.12.2026) */
.lt.ck .lc.d i { background: #ff9f1a; box-shadow: 0 0 0 2px #fff, 0 0 0 4px #ff9f1a }          /* чекпоинт — оранжевые кружки, линия и рамка те же */
/* строка с виджетом: колонка подписей узкая (только слово «Урок», минуты и время), остальное место — виджету */
.vrow[data-tid] { scroll-margin: 90px 0 }
.vrow:has(> .lt) { gap: 14px }
.vrow:has(> .lt) > .cap { flex: 0 0 auto; width: 78px }
.rsr { flex: 0 0 100%; min-width: 0; box-sizing: border-box; margin-top: -30px; padding: 0 0 8px 96px } .rsr .rsm { display: block; width: fit-content; max-width: 100% }
/* больше 10 кружков — один ряд внахлёст; время по очереди над и под кружком, чтобы не слипалось */
.lt.ov { padding-bottom: 8px; row-gap: 0 }
.lt.ov .lc { --dot: clamp(22px, calc((100cqw - 8px) / var(--n) + 6px), 30px); grid-template-columns: minmax(0, 1fr); padding-bottom: 22px }
.lt.ov .lc b { width: max-content; overflow: visible; font-size: 10px }
.lt.ov .lc:nth-child(even) b { transform: translateY(calc(var(--dot) + 26px)) }
.lt.ov .lc.rs i { z-index: 2 }
.lt.ov .lc .xn { right: -2px }
/* больше 20 — прокрутка с угасанием краёв */
.lsc { display: contents }
.lt.sc { display: block }
.lt.sc .lsc { display: grid; grid-template-columns: repeat(var(--n), 22px); overflow-x: auto; overscroll-behavior-x: contain; scrollbar-width: none; padding: 6px 6px 0; --l: #000; --r: #000; -webkit-mask-image: linear-gradient(90deg, var(--l), #000 40px, #000 calc(100% - 40px), var(--r)); mask-image: linear-gradient(90deg, var(--l), #000 40px, #000 calc(100% - 40px), var(--r)) }
.lt.sc .lsc::-webkit-scrollbar { display: none }
.lt.sc .lsc.fl { --l: transparent } .lt.sc .lsc.fr { --r: transparent }
.lt.ov.sc .lc { --dot: 26px }
@media (max-width: 600px) { .vrow > .lt.ov { flex: 0 0 100%; position: relative; z-index: 1 } .vrow > .lt.ov ~ .rsr { margin-top: 0 } }          /* телефон: карточка на всю ширину под уроком */
/* надписи у урока не переносим — обрезаем «…», чтобы виджет влезал напротив урока */
.cap > .ct, .cap > small, .cap > .csub { max-width: 100%; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap }
.ltt, .rsm { display: block; max-width: 100%; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap }
.ltt i { margin-left: 8px }
.rsm svg { display: inline-block; margin-right: 6px; vertical-align: -2px }
.ckp .lt, .ckp .ltt, .ckp .ltd { display: none }
html[data-theme='dark'] .ltt { background: #17251e; color: #5fd49a } html[data-theme='dark'] .ltt i { color: var(--hint) } html[data-theme='dark'] .ltd { color: #5fd49a }

.rsm { width: fit-content; max-width: 100%; margin-top: 6px; padding: 4px 9px; border-radius: 9px; background: #fff4e5; color: #b25e00; font-size: 12px; font-weight: 800; line-height: 1.3 }
.rsm svg { width: 13px; height: 13px; fill: none; stroke: currentColor; stroke-width: 2.6 }
.bead.rs { box-shadow: 0 0 0 3px #fff, 0 0 0 6px #ff9600, 0 0 0 12px rgba(255, 150, 0, .18) } .rsi { fill: currentColor; stroke: none; width: 26px; height: 26px; margin-left: 3px }
.vrow.rs .pv .rsp { color: #fff !important; opacity: 1 } .vrow.rs .pv .rsb { background: rgba(255, 255, 255, .35) } .vrow.rs .pv .rsb i { background: #fff }          /* на оранжевой карточке — белым */
.vrow.rs .pv .rsg .rso { background: var(--card); box-shadow: 0 3px 0 rgba(0, 0, 0, .12) }
.rsb { height: 8px; margin: 6px 0 2px; border-radius: 5px; background: #eee; overflow: hidden } .rsb i { display: block; height: 100%; border-radius: 5px; background: #ff9600 }
.rsp { color: #b25e00 !important; font-weight: 700 } .rsg { display: flex; gap: 8px } .rsg .pgo { margin: 0; flex: 1 1 0; width: auto; min-width: 0; padding: 14px 8px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis } .rsg .rso { background: #ff9600; box-shadow: 0 4px 0 #d97f00 }          /* 06.12.2026: обе кнопки одной ширины и в одну строку */
</style>
