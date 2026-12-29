<script setup>
// Review → «Журнал»: пройденные упражнения по дням (24.11.2026 — раньше были заходы в уроки с попытками и «не закончен»).
// Упражнение попадает сюда, как только на него ответил, даже если урок не закончен; просто открытое — нет. Текст ответа не показываем.
// Строка: когда ответил, упражнение и вопрос, курс и урок, результат (балл ИИ, ✓ / ✗ или «без оценки»), сколько пробыл.
// Преподаватель (и разработчик) может очистить журнал — прогресс курса и словарь при этом не меняются.
// 06.12.2026: журнал грузится по дням. Сразу приходит лёгкая сводка по дням (GET /progress/log/days: число, время, зачтено) — из неё шапки дней,
// «За 7 дней» и графики. Строки упражнений дня (GET /progress/log?days=…) подгружаются, когда день появляется на экране; несколько дней сразу — одним запросом.
// Данные — server/learn.ts (runDays, runLogs); пишет просмотр курса по ходу урока (utils/runlog.js). Без сервера — этот браузер: всё сразу, из памяти.
import { ref, computed, watch, onMounted, onUnmounted, nextTick } from 'vue'
import { apiRequest, isDemo, API, fb } from '../../../firebase'
import { readLocal, removeLocal, saveLocal, isDone, durExact, exList, exWord, daySums, dayOf } from '../../../utils/runlog'
import { useAuthStore } from '../../../stores/auth'
import { ask } from '../../../composables/useDialog'
import { showToast } from '../../../composables/useToast'
import { exName, kindColor as kindColorOf } from '../utils'
import ExerciseCharts from './ExerciseCharts.vue'

const props = defineProps({ studentId: { type: [String, Number], default: null } })   // карточка ученика у преподавателя; нет — свой журнал
const online = !isDemo && !!API && !!fb
const sums = ref([]), rows = ref({}), failed = ref({}), err = ref(''), loading = ref(false)          // sums — сводка по дням; rows[day] — упражнения дня, когда подгружены
let gen = 0                                                                                       // поколение: ответ от прошлого ученика / до очистки не принимаем
const DAYS_MAX = 31                                                                               // дней в одном запросе (как на сервере)
const url = (path, o = {}) => {
  const p = new URLSearchParams({ tz: String(new Date().getTimezoneOffset()), ...o })
  if (props.studentId != null) p.set('studentId', String(props.studentId))
  return `${path}?${p}`
}
const byDay = (list) => { const m = {}; for (const e of list) (m[dayOf(e.at)] ??= []).push(e); return m }

/** строки упражнений этих дней (одним запросом, до 31 дня) */
async function fetchDays(ds, g) {
  for (let i = 0; i < ds.length; i += DAYS_MAX) {
    const part = ds.slice(i, i + DAYS_MAX)
    try {
      const r = await apiRequest(url('/progress/log', { days: part.join(',') }))
      if (!r.ok) throw new Error(`(${r.status})`)
      const d = await r.json(); if (g !== gen) return
      const m = byDay(exList(d.runs ?? []))
      const next = { ...rows.value }; for (const day of part) next[day] = m[day] ?? []
      rows.value = next
      const f = { ...failed.value }; for (const day of part) delete f[day]; failed.value = f
    } catch { if (g === gen) { const f = { ...failed.value }; for (const day of part) f[day] = true; failed.value = f } }
  }
}
async function load(quiet = false) {
  if (!online) { const l = exList(readLocal()); sums.value = daySums(l); rows.value = { ...Object.fromEntries(sums.value.map((x) => [x.day, []])), ...byDay(l) }; return }
  const g = ++gen; if (!quiet) { loading.value = true; rows.value = {}; failed.value = {} }
  const have = Object.keys(rows.value)
  try {
    const r = await apiRequest(url('/progress/log/days'))
    if (!r.ok) throw new Error(`(${r.status})`)
    const d = await r.json(); if (g !== gen) return
    sums.value = d.days ?? []; err.value = ''
    const live = new Set(sums.value.map((x) => x.day))
    rows.value = Object.fromEntries(Object.entries(rows.value).filter(([day]) => live.has(day)))
    const again = have.filter((day) => live.has(day)); if (again.length) await fetchDays(again, g)          // уже открытые дни обновляем (после удаления записи)
  } catch (e) { if (g === gen && !quiet) err.value = e.message } finally { if (g === gen) loading.value = false }
}
watch(() => props.studentId, () => load(), { immediate: true })
// 28.11.2026: журнал читается один раз — при открытии. Раньше подтягивался раз в 10 с (запрос /progress/log и чтение журнала на сервере круглые сутки);
// свежее — открыть журнал заново.

// ---- день появился на экране → подгрузить его строки ----
const asking = new Set(), pending = new Set()
let timer = null
function ensure(day) {
  if (rows.value[day] || asking.has(day) || failed.value[day]) return
  asking.add(day); pending.add(day)
  if (!timer) timer = setTimeout(flush, 30)                          // несколько дней, вошедших в экран разом, — одним запросом
}
function flush() {
  timer = null
  const ds = [...pending]; pending.clear()
  if (ds.length) fetchDays(ds, gen).finally(() => ds.forEach((x) => asking.delete(x)))
}
function retry(day) { const f = { ...failed.value }; delete f[day]; failed.value = f; ensure(day) }
const els = new Map()
let io = null
function setEl(day, el) {
  const old = els.get(day); if (old && old !== el) io?.unobserve(old)
  if (!el) { els.delete(day); return }
  els.set(day, el); el.dataset.day = day; io?.observe(el)
}
// 11.12.2026: таблица единая на все дни: ширины колонок курс / Chapter / тег / результат — общие (переменные на корне), считаем по всем загруженным строкам.
// Chapter — по самому длинному, но не шире CH_MAX (длиннее режется «…»); хотите «по самому короткому» — замените Math.max на Math.min в строке с --w-ch.
// Текст меряем Range-ом: ширина не зависит от текущей ширины колонки.
const root = ref(null)
const CH_MAX = 140, LS_MAX = 120
function fit() {
  nextTick(() => {
    const r0 = root.value; if (!r0) return
    const tw = (n) => { const r = document.createRange(); r.selectNodeContents(n); return r.getBoundingClientRect().width }
    const mx = (sel, f) => Math.ceil(Math.max(0, ...[...r0.querySelectorAll(sel)].map(f)))
    const pc = mx('.runs .pc', tw), pn = mx('.runs .pn', tw), pl = mx('.runs .pl', tw), kb = mx('.runs .kb', (n) => n.offsetWidth)
    const rb = mx('.runs .rs b', tw), du = mx('.runs .du', tw)          // результат: только число / ✓ (подпись — в подсказке); длительность — по самой длинной
    const set = (k, v, add = 0) => { if (v > 0) r0.style.setProperty(k, v + add + 'px') }
    set('--w-pc', pc, 1); set('--w-ch', Math.min(CH_MAX, Math.max(48, pn)), 1); set('--w-ls', Math.min(LS_MAX, Math.max(48, pl)), 1); set('--w-kb', kb); set('--w-rb', rb, 1); set('--w-rs', rb, 1); set('--w-du', du, 1)
  })
}
watch(rows, fit)
onMounted(() => {
  document.fonts?.ready.then(fit)
  if (typeof IntersectionObserver === 'undefined') { watch(sums, (v) => v.forEach((x) => ensure(x.day)), { immediate: true }); return }          // без наблюдателя — все дни сразу, как раньше
  io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) ensure(e.target.dataset.day) }), { rootMargin: '400px 0px' })
  els.forEach((el) => io.observe(el))
})
onUnmounted(() => { io?.disconnect(); clearTimeout(timer); gen++ })

const auth = useAuthStore()
const canDel = computed(() => auth.role === 'teacher')
const whose = computed(() => (props.studentId != null ? 'ученика' : 'свой'))
async function drop() {
  if (!(await ask(`Очистить ${whose.value === 'свой' ? 'свой журнал' : 'журнал ученика'}?`, { text: 'Все пройденные упражнения пропадут из журнала. Прохождение курса, словарь и ошибки для чекпоинта не меняются.', ok: 'Очистить', danger: true }))) return
  if (!online) { removeLocal(); return load() }
  const r = await apiRequest('/progress/log/remove', { method: 'POST', body: JSON.stringify(props.studentId != null ? { studentId: String(props.studentId) } : {}) }).catch(() => null)
  if (!r?.ok) return showToast('Не удалось очистить — попробуйте ещё раз', null, 'bad')
  gen++; sums.value = []; rows.value = {}; failed.value = {}; showToast('Журнал очищен')
}
// удалить одну запись (одно упражнение из захода) — с подтверждением, как «Очистить журнал»; прогресс курса не меняется
async function dropOne(e) {
  if (!(await ask('Удалить запись?', { text: `«${[kindName(e), e.w].filter(Boolean).join(' · ')}» пропадёт из журнала. Прохождение курса, словарь и ошибки для чекпоинта не меняются.`, ok: 'Удалить', danger: true }))) return
  if (!online) {
    const all = readLocal(), r = all.find((x) => x.run === e.run)
    if (r) { const steps = (r.steps ?? []).filter((x) => String(x.id) !== String(e.id)); removeLocal([e.run]); if (steps.some(isDone)) saveLocal({ ...r, steps }) }
    return load()
  }
  const r = await apiRequest('/progress/log/remove', { method: 'POST', body: JSON.stringify({ run: e.run, step: e.id, ...(props.studentId != null ? { studentId: String(props.studentId) } : {}) }) }).catch(() => null)
  if (!r?.ok) return showToast('Не удалось удалить — попробуйте ещё раз', null, 'bad')
  showToast('Запись удалена'); load(true)          // сводка и уже загруженные дни — заново
}
// «За 7 дней» — из сводки: сегодня и 6 дней назад
const week = computed(() => { const from = dayOf(Date.now() - 6 * 864e5), d = sums.value.filter((x) => x.day >= from); return { n: d.reduce((a, x) => a + x.n, 0), sec: d.reduce((a, x) => a + x.sec, 0), ok: d.reduce((a, x) => a + x.ok, 0), all: d.reduce((a, x) => a + x.ok + x.bad, 0) } })
const dayName = (d) => {
  const t = new Date(d + 'T12:00:00'), today = new Date(), y = new Date(Date.now() - 864e5)
  const same = (a, b) => a.toDateString() === b.toDateString()
  const s = t.toLocaleDateString('ru-RU', { weekday: 'short', day: 'numeric', month: 'long' })
  return same(t, today) ? `Сегодня, ${s}` : same(t, y) ? `Вчера, ${s}` : s[0].toUpperCase() + s.slice(1)
}
const hm = (t) => new Date(t).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })
// результат упражнения: балл ИИ, ✓ / ✗ или «без оценки»
const res = (e) => (e.sc != null ? `${e.sc}%` : e.ok === true ? '✓' : e.ok === false ? '✗' : '•')
const resT = (e) => (e.ok === true ? (e.sc != null ? 'зачтено' : 'верно') : e.ok === false ? (e.sc != null ? 'не зачтено' : 'ошибка') : 'без оценки')
const tone = (e) => (e.ok === true ? 'g' : e.ok === false ? 'b' : 'z')
const kindName = (e) => (e.kind ? exName(e) : 'Экран')
// 10.12.2026: в строке журнала — тег упражнения (kp, talk…) на подложке, а не название вида («Ответ по смыслу»); полное название — в подсказке и в окне удаления
const kindTag = (e) => e.kind || 'screen'
// 11.12.2026: цвет кружка и тега — по kind, общий с «Повторением» (utils: kindColor)
const kindColor = (e) => kindColorOf(kindTag(e))
// курс · Chapter (e.unit, например «Chapter 2 Тема»); урок (e.title) — между Chapter и kind, как в фиолетовом блоке «Повторить сейчас»
// 11.12.2026: подпись строки — курс › Chapter › kind (стрелочки вместо точек)
const path = (e, k) => [e.courseTitle, e.unit, e.title, k].filter(Boolean).join(' › ')
const pathParts = (e) => [e.courseTitle, e.unit, e.title].filter(Boolean)
const where = (e) => [e.courseTitle, e.unit].filter(Boolean).join(' · ')
</script>

<template>
  <div ref="root" class="lg">
    <p v-if="err" class="empty">Не удалось загрузить журнал {{ err }}</p>
    <p v-else-if="loading && !sums.length" class="empty">Загрузка…</p>
    <p v-else-if="!sums.length" class="empty">Журнал пуст. Каждое упражнение, на которое ответили, появится здесь сразу — даже если урок не закончен: результат и сколько времени.</p>
    <template v-else>
      <ExerciseCharts :sums="sums" />
      <div class="wk"><span>За 7 дней</span><b>{{ week.n }}</b> {{ exWord(week.n) }}<i>·</i><b>{{ durExact(week.sec) }}</b><template v-if="week.all"><i>·</i><b>{{ week.ok }}/{{ week.all }}</b> зачтено</template><button v-if="canDel" class="clr" @click="drop()">Очистить журнал</button></div>
      <section v-for="d in sums" :key="d.day" :ref="(el) => setEl(d.day, el)" class="day">
        <header class="dh">
          <h3>{{ dayName(d.day) }}</h3>
          <span class="ds"><b>{{ d.n }}</b> {{ exWord(d.n) }}<i>·</i><b>{{ durExact(d.sec) }}</b><template v-if="d.ok + d.bad"><i>·</i><b>{{ d.ok }}/{{ d.ok + d.bad }}</b> зачтено</template></span>
        </header>
        <div class="runs" :style="rows[d.day] ? null : { minHeight: Math.min(d.n, 30) * 34 + 'px' }">
          <p v-if="failed[d.day]" class="dload">Не удалось загрузить день · <button type="button" @click="retry(d.day)">Повторить</button></p>
          <p v-else-if="!rows[d.day]" class="dload">Загрузка…</p>
          <div v-for="e in rows[d.day]" :key="e.key" class="run rh">
            <span class="tm">{{ hm(e.at) }}</span>
            <span class="tt"><i class="kt" :style="{ background: kindColor(e) }" :title="kindName(e)" :aria-label="kindName(e)"></i><b class="q">{{ e.w }}</b><small class="cl" :title="path(e, kindName(e))"><bdi v-if="e.courseTitle" class="pc">{{ e.courseTitle }}</bdi><svg v-if="e.courseTitle && e.unit" class="ar a1" viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3.5L10.5 8L6 12.5" /></svg><bdi v-if="e.unit" class="pn">{{ e.unit }}</bdi><svg v-if="(e.courseTitle || e.unit) && e.title" class="ar a3" viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3.5L10.5 8L6 12.5" /></svg><bdi v-if="e.title" class="pl">{{ e.title }}</bdi><svg v-if="pathParts(e).length" class="ar a2" viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3.5L10.5 8L6 12.5" /></svg><span class="kb" :style="{ background: kindColor(e) }" :title="kindName(e)">{{ kindTag(e) }}</span></small></span>
            <span class="rs" :title="resT(e)"><b :class="[tone(e), { ic: e.sc == null }]">{{ res(e) }}</b></span>
            <span class="du">{{ durExact(e.sec) }}</span>
            <button v-if="canDel" type="button" class="x1" title="Удалить запись" aria-label="Удалить запись" @click="dropOne(e)"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg></button>
          </div>
        </div>
      </section>
    </template>
  </div>
</template>

<style scoped>
.lg { display: grid; gap: 14px; min-width: 0 }
.empty { margin: 8px 0 0; color: var(--hint); font-weight: 600; font-size: 14px; line-height: 1.45 }
.wk { font-size: 13px; font-weight: 700; color: var(--hint); display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 5px; padding-top: 6px }
.wk span { margin-right: 4px } .wk b, .ds b { color: var(--text); font-weight: 900 } .wk i, .ds i { font-style: normal; opacity: .5; margin: 0 2px }
.clr { margin-left: auto; border: 0; border-radius: 12px; padding: 6px 12px; background: #f0f1f3; font: inherit; font-size: 12.5px; font-weight: 900; color: #555; cursor: pointer } .clr:hover { background: #fdecea; color: #d92d20 }
.dload { margin: 0; padding: 10px 16px; color: var(--hint); font-size: 13px; font-weight: 600 } .dload button { border: 0; background: none; padding: 0; font: inherit; font-weight: 800; color: #1278b0; cursor: pointer }
.rdel { padding: 0 16px 12px 70px }
.del { display: inline-flex; align-items: center; gap: 6px; border: 0; border-radius: 10px; padding: 6px 11px; background: none; font: inherit; font-size: 12.5px; font-weight: 800; color: #d92d20; cursor: pointer } .del:hover { background: #fdecea }
.del svg { width: 15px; height: 15px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round }
.day { background: var(--card); border-radius: 18px; box-shadow: 0 1px 0 rgba(0, 0, 0, .04), 0 6px 22px rgba(0, 0, 0, .05); overflow: hidden; min-width: 0 }
.dh { display: flex; align-items: baseline; justify-content: space-between; gap: 6px 12px; flex-wrap: wrap; padding: 14px 16px 10px }
.dh h3 { margin: 0; font-size: 16px; font-weight: 900 }
.ds { font-size: 13px; font-weight: 700; color: var(--hint); white-space: nowrap }
.runs { display: grid }
.run { border-top: 1px solid var(--border) }
.rh { box-sizing: border-box; width: 100%; display: grid; grid-template-columns: auto minmax(0, 1fr) auto 52px 26px; align-items: center; gap: 10px; padding: 10px 16px }
.rh:hover { background: var(--surface) }
.x1 { width: 26px; height: 26px; display: grid; place-items: center; padding: 0; border: 0; border-radius: 8px; background: none; color: var(--hint); cursor: pointer; opacity: .55 } .x1:hover { opacity: 1; background: #fdecea; color: #d92d20 }
.x1 svg { width: 14px; height: 14px; fill: none; stroke: currentColor; stroke-width: 2.4; stroke-linecap: round }
.tm { font-size: 13px; font-weight: 800; color: var(--hint); font-variant-numeric: tabular-nums }
.tt { display: grid; min-width: 0 } .tt b { font-size: 14.5px; font-weight: 800; overflow: hidden; text-overflow: ellipsis; white-space: nowrap }
.tt small { font-size: 12px; color: var(--hint); font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap }
.cl { display: flex; align-items: center; min-width: 0 } .cl .pc, .cl .pn, .cl .pl { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap } .cl .ar, .cl .kb { flex: none }          /* курс (pl) — свой элемент и не режется первым; режется Chapter (.pn) */
.kb { display: inline-block; padding: 0 7px; border-radius: 99px; color: #23262d; font-size: 11.5px; font-weight: 800; line-height: 1.55 }          /* 11.12.2026: kind — подложка в цвет кружка (цвета светлые — текст тёмный) */
.ar { width: 14px; height: 14px; vertical-align: -3px; margin: 0 1px; fill: none; stroke: currentColor; stroke-width: 1.1; stroke-linecap: round; stroke-linejoin: round; opacity: .8 }          /* 11.12.2026: разделитель — тонкий шеврон, как в хлебных крошках VS Code */
.kt { display: block; justify-self: start; align-self: center; box-sizing: border-box; width: 8px; height: 8px; border-radius: 50%; background: #3bb3ee }          /* 11.12.2026: кружок kind — цвет по kind (kindColor), название вида — в подсказке */
.try { font-size: 11.5px; font-weight: 800; color: #1278b0; background: #e6f6fe; border-radius: 8px; padding: 2px 7px; white-space: nowrap }
.try.no { visibility: hidden }
.rs { display: grid; justify-items: end; line-height: 1.15 } .rs b { font-size: 14px; font-weight: 900; white-space: nowrap }
.g { color: #2e8b00 } .m { color: #c2590a } .b { color: #d92d20 } .z { color: var(--hint) } .ip { color: #c2590a }
.du { min-width: 44px; font-size: 13px; font-weight: 800; color: var(--hint); text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums }
.ch { width: 16px; height: 16px; fill: none; stroke: var(--hint); stroke-width: 2.4; stroke-linecap: round; stroke-linejoin: round; transition: transform .15s } .run.on .ch { transform: rotate(90deg) }
.st { list-style: none; margin: 0; padding: 2px 16px 12px 70px; display: grid; gap: 2px }
.st li { display: grid; grid-template-columns: 20px 22px minmax(0, 1fr) auto; gap: 8px; align-items: baseline; padding: 5px 0; border-top: 1px dashed var(--border); font-size: 13.5px }
.st li:first-child { border-top: 0 } .st li.no { opacity: .5 }
.mk { font-weight: 900; text-align: center } .mk.no { color: var(--hint) }
.sn { font-size: 12px; color: var(--hint); font-weight: 700; font-variant-numeric: tabular-nums }
.sw { min-width: 0; overflow-wrap: anywhere } .sw b { font-weight: 800 } .sw small { display: block; font-size: 12px; color: var(--hint); font-weight: 600; margin-top: 1px }
.sm { font-size: 12px; color: var(--hint); font-weight: 700; white-space: nowrap; font-variant-numeric: tabular-nums }
/* 11.12.2026: порядок в строке — тег (kind), затем вопрос, затем курс · Chapter */
/* 11.12.2026: колонки общие у всех строк дня (subgrid): время, кружок, вопрос (по самому длинному, до 40%), подпись, результат, длительность, «×». Длина слова или kind ничего не сдвигает; боковые поля — крайние колонки (2×8px + gap 8px = 16px) */
@media (min-width: 561px) {
  .runs { grid-template-columns: 8px auto 8px minmax(0, 1fr) var(--w-pc, auto) 4px var(--w-ch, 130px) 4px var(--w-ls, 110px) 4px var(--w-kb, auto) var(--w-rs, auto) var(--w-du, 52px) 26px 0; column-gap: 8px }
  .runs > .dload { grid-column: 1 / -1 }
  .rh { grid-template-columns: subgrid; grid-column: 1 / -1; padding: 5px 0; gap: 0 8px }
  .tt { display: contents } .tt b { min-width: 0 }
  .rh > .tm { grid-column: 2 } .rh .kt { grid-column: 3; justify-self: center } .rh .q { grid-column: 4 } .rh .cl { display: contents } .rh .pc { grid-column: 5 } .rh .a1 { grid-column: 6; justify-self: center } .rh .pn { grid-column: 7 } .rh .a3 { grid-column: 8; justify-self: center } .rh .pl { grid-column: 9 } .rh .a2 { grid-column: 10; justify-self: center } .rh .kb { grid-column: 11; justify-self: start }          /* курс | Chapter | тег — фиксированные колонки (Chapter — var(--ch), длинное режется «…»), тег по левому краю: больше — едет вправо; стрелки — узкие колонки, рисунок выступает в зазоры */
  .rh > .rs b { min-width: var(--w-rb, 0); text-align: right } .rh > .rs b.ic { text-align: center }          /* ✓ / ✗ / • — по центру ячейки, проценты — по правому краю */ .rh > .rs { grid-column: 12; display: flex; align-items: baseline; gap: 5px } .rh > .du { grid-column: 13; margin: 0 10px 0 -10px } .rh > .rs { margin-left: -5px }          /* процент ближе к тегу и к длительности (−5px с каждой стороны); крестик — к самому краю */ .rh > .x1 { grid-column: 14; justify-self: end; margin-right: -2px }
  .dh { padding: 12px 16px 8px }
}
@media (max-width: 560px) {
  .rh { grid-template-columns: 40px minmax(0, 1fr) auto 44px 26px; gap: 8px; padding: 10px 12px }
  .dh { padding: 12px 12px 8px } .st { padding: 2px 12px 10px 12px } .rdel { padding: 0 12px 10px } .tt b { white-space: normal; line-height: 1.2 }
  /* телефон: колонка тега фиксированная (8px), вопрос и курс · Chapter строго друг под другом */
  .tt { display: grid; grid-template-columns: 8px minmax(0, 1fr); align-items: baseline; gap: 2px 4px } .tt b.q { min-width: 0 } .tt small.cl { grid-column: 2 }
}
</style>
