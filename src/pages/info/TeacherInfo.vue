<script setup>
// «Информация» → «Доходы»: сколько заработано по месяцам (или неделям) — график и таблица, выгрузка в CSV (открывается в Excel).
// Считаем так же, как в расписании (utils/price.ts): заработано — проведённые уроки по зафиксированной цене; запланировано —
// ещё не отмеченные уроки периода; отмены — ученики, отменившие урок (по их цене). Групповой урок — где больше одного ученика.
// Данные — GET /lessons/range (все уроки за период). В демо — придуманная история.
// «За всё время» (months = 0): сервер отдаёт не больше 400 дней за запрос, поэтому грузим по 12 месяцев назад, пока не попадётся год без уроков.
import { ref, computed, onMounted, onUnmounted, watch } from 'vue'
import { apiRequest, isDemo } from '../../firebase'
import { useStudentsStore } from '../students/stores/students'
import { lessonMoney, priceAt, fmtMoney, fmtMoneyK } from '../../utils/price'
import { sortedByName } from '../../utils/order'
import AppIcon from '../../components/AppIcon.vue'

const students = useStudentsStore()
// В демо у учеников нет цен — подставляем придуманные, чтобы были видны и отмены, и запланированное
const DEMO_PRICE = [1500, 1800, 2000, 1200, 1700, 1500, 2200]
const find = isDemo ? (id) => { const s = students.findAny(id); return s && { ...s, price: DEMO_PRICE[Number(id) % 7], priceHistory: [] } } : (id) => students.findAny(id)
const months = ref(6), by = ref('month')            // период (6, 12 месяцев или 0 — за всё время) и шаг графика
const lessons = ref(null), err = ref('')

const pad = (n) => String(n).padStart(2, '0')
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const today = ymd(new Date())
const MON = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек']
const MONTH = ['январь', 'февраль', 'март', 'апрель', 'май', 'июнь', 'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь']
// Отрезок из k месяцев, кончающийся месяцем (текущий − back): [первое число; последнее число]
const monthsRange = (k, back = 0) => { const n = new Date(); return { from: ymd(new Date(n.getFullYear(), n.getMonth() - back - k + 1, 1)), to: ymd(new Date(n.getFullYear(), n.getMonth() - back + 1, 0)) } }
const range = computed(() => monthsRange(months.value || 12))
// Сколько месяцев показывать: 6 / 12, а «за всё время» — с месяца первого урока по текущий
const span = computed(() => {
  if (months.value) return months.value
  const first = (lessons.value ?? []).reduce((m, l) => (l.date < m ? l.date : m), today)
  const n = new Date(); return Math.max(1, (n.getFullYear() - +first.slice(0, 4)) * 12 + n.getMonth() - (+first.slice(5, 7) - 1) + 1)
})
const shown = computed(() => monthsRange(span.value))      // показанный период — для имени файла выгрузки

async function load() {
  lessons.value = null; err.value = ''
  if (isDemo) { const r = months.value ? range.value : monthsRange(18); lessons.value = demoLessons(r.from, r.to); return }
  // имена учеников из архива — для выгрузки: приходят к открытию вкладки (stores/screens.ts), здесь не перечитываем при каждой смене периода
  const get = async ({ from, to }) => {
    const r = await apiRequest(`/lessons/range?from=${from}&to=${to}`)
    if (!r.ok) throw new Error(`Не удалось загрузить уроки (${r.status})`)
    return r.json()
  }
  try {
    if (months.value) { lessons.value = await get(range.value); return }
    const all = []
    for (let y = 0; y < 15; y++) {                               // по году назад; пустой год — дальше уроков нет
      const part = await get(monthsRange(12, y * 12))
      if (!part.length && y) break
      all.push(...part)
    }
    lessons.value = all
  } catch (e) { err.value = e.message; lessons.value = [] }
}
onMounted(load); watch(months, load)

// ---------- Считаем по месяцам / неделям ----------
const monday = (date) => { const d = new Date(date + 'T12:00:00'); d.setDate(d.getDate() - (d.getDay() + 6) % 7); return ymd(d) }
function bucketsOf(step) {
  const out = new Map()
  if (step === 'month') {
    const n = new Date()
    for (let i = span.value - 1; i >= 0; i--) { const d = new Date(n.getFullYear(), n.getMonth() - i, 1); out.set(ymd(d).slice(0, 7), { key: ymd(d).slice(0, 7), d }) }
  } else {
    let m = monday(today)
    for (let i = 0; i < 12; i++) { out.set(m, { key: m, d: new Date(m + 'T12:00:00') }); const d = new Date(m + 'T12:00:00'); d.setDate(d.getDate() - 7); m = ymd(d) }
    return new Map([...out].reverse())
  }
  return out
}
function calc(step, src = lessons.value ?? [], B = bucketsOf(step)) {
  for (const b of B.values()) Object.assign(b, { ind: 0, grp: 0, plan: 0, lost: 0, cancels: 0, done: 0, people: new Set() })
  for (const l of src) {
    if (l.trial) continue                                        // пробный урок-стикер — не деньги и не урок
    const b = B.get(step === 'month' ? l.date.slice(0, 7) : monday(l.date)); if (!b) continue
    const m = lessonMoney(l, find), group = l.studentIds.length > 1
    if (l.done) { b[group ? 'grp' : 'ind'] += m.real; b.done++; l.studentIds.forEach(id => !l.canceled?.[id] && b.people.add(id)) }
    else b.plan += m.plan
    b.lost += m.lost; b.cancels += Object.keys(l.canceled ?? {}).length
  }
  return [...B.values()].map(b => ({ ...b, real: b.ind + b.grp, people: b.people.size, now: step === 'month' ? b.key === today.slice(0, 7) : b.key === monday(today) }))
}
const rows = computed(() => calc(by.value))                     // столбики графика
const byMonth = computed(() => (by.value === 'month' ? rows.value : calc('month')))
const table = computed(() => [...byMonth.value].reverse())       // таблица — всегда по месяцам, новые сверху
const total = computed(() => byMonth.value.reduce((a, r) => ({ real: a.real + r.real, ind: a.ind + r.ind, grp: a.grp + r.grp, plan: a.plan + r.plan, lost: a.lost + r.lost, cancels: a.cancels + r.cancels, done: a.done + r.done }), { real: 0, ind: 0, grp: 0, plan: 0, lost: 0, cancels: 0, done: 0 }))
// Доля отмен: сколько денег из всех уроков месяца (проведённые + запланированные + отменённые) ушло на отмены, в процентах
const lostPct = (r) => { const all = r.real + r.plan + r.lost; return all ? Math.round(r.lost / all * 100) : 0 }
const label = (r, step = by.value) => (step === 'month' ? MON[r.d.getMonth()] + (r.d.getMonth() === 0 || r === rows.value[0] ? ` ${String(r.d.getFullYear()).slice(2)}` : '') : `${r.d.getDate()} ${MON[r.d.getMonth()]}`)
const share = (v) => (total.value.real ? Math.round(v / total.value.real * 100) : 0)
const plural = (n, f) => f[n % 10 === 1 && n % 100 !== 11 ? 0 : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? 1 : 2]
const monthName = (r) => `${MONTH[r.d.getMonth()]} ${r.d.getFullYear()}`

// ---------- График ----------
// Ширина графика = ширина блока в пикселях (а не растянутая картинка): на телефоне подписи остаются обычного размера
const plot = ref(null), W = ref(640)
let ro = null
onMounted(() => { if (typeof ResizeObserver === 'undefined') return; ro = new ResizeObserver(([e]) => { W.value = Math.max(280, Math.round(e.contentRect.width)) }); if (plot.value) ro.observe(plot.value) })
onUnmounted(() => ro?.disconnect())
const H = 220, PADL = 4, PADR = 46, TOP = 14, BOT = 26
const scale = computed(() => {
  const max = Math.max(1, ...rows.value.map(r => r.real + (r.now ? r.plan : 0)))
  const raw = max / 3, p = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].map(k => k * p).find(s => s >= raw)
  return { top: step * 3, ticks: [0, step, step * 2, step * 3] }
})
const y = (v) => TOP + (H - TOP - BOT) * (1 - v / scale.value.top)
// Подписи под столбиками: если не влезают (много месяцев на узком экране) — через одну / две, последняя (текущая) — всегда
const labelStep = computed(() => Math.max(1, Math.ceil(bars.value.length * 48 / Math.max(1, W.value))))
const showLabel = (i) => { const n = bars.value.length, k = labelStep.value; return k === 1 || i === n - 1 || ((n - 1 - i) % k === 0 && n - 1 - i >= k) }
const bars = computed(() => {
  const n = rows.value.length, slot = (W.value - PADL - PADR) / n, bw = Math.min(46, slot * 0.56)
  return rows.value.map((r, i) => {
    const x = PADL + slot * i + (slot - bw) / 2
    const top = r.grp > 0 ? 'grp' : 'ind'
    return { r, x, w: bw, cx: x + bw / 2,
      ind: r.ind > 0 ? seg(x, y(r.ind), bw, y(0) - y(r.ind), top === 'ind') : '', grp: r.grp > 0 ? seg(x, y(r.ind + r.grp), bw, y(r.ind) - y(r.ind + r.grp), true) : '',
      plan: r.now && r.plan ? { y: y(r.real + r.plan), h: y(r.real) - y(r.real + r.plan) } : null }
  })
})
// Столбик: скругляем только верх верхнего куска (как в обычных графиках доходов)
function seg(x, yy, w, h, round) {
  const r = round ? Math.min(5, h, w / 2) : 0
  return `M${x},${yy + h}V${yy + r}${r ? `Q${x},${yy} ${x + r},${yy}` : ''}H${x + w - r}${r ? `Q${x + w},${yy} ${x + w},${yy + r}` : ''}V${yy + h}Z`
}
const hover = ref(null)

// ---------- Выгрузка (CSV для Excel: «;» и BOM, чтобы русские буквы открылись) ----------
function download(name, lines) {
  const csv = '﻿' + lines.map(l => l.map(v => { const s = String(v ?? ''); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s }).join(';')).join('\r\n')
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })); a.download = name; a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}
const num = (n) => String(Math.round(n * 100) / 100).replace('.', ',')
// Выгрузка: окно «Скачать CSV» — выбираешь месяц (по умолчанию «Всё время») и что скачать.
const perMax = today.slice(0, 7)
const csvOpen = ref(false), csvMonth = ref('all'), exporting = ref(false), csvAll = ref(null)      // csvAll — все уроки из базы (грузим при первом открытии окна)
const csvMonths = computed(() => [...new Set((csvAll.value ?? []).filter(l => !l.trial).map(l => l.date.slice(0, 7)))].sort().reverse().map(k => { const [y, m] = k.split('-').map(Number); return { k, t: `${MONTH[m - 1]} ${y}` } }))
async function openCsv() {
  csvOpen.value = true; csvMonth.value = 'all'; err.value = ''
  if (csvAll.value) return
  try { csvAll.value = await lessonsAll() } catch (e) { err.value = e.message; csvOpen.value = false }
}
const ymAdd = (ym, k) => { const [y, m] = ym.split('-').map(Number), d = new Date(y, m - 1 + k, 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}` }
const lastDay = (ym) => { const [y, m] = ym.split('-').map(Number); return ymd(new Date(y, m, 0)) }
// Уроки за выбранные месяцы: сервер отдаёт не больше 400 дней за запрос — берём кусками по 12 месяцев
async function lessonsFor(a, b) {
  if (isDemo) return demoLessons(a + '-01', lastDay(b))
  const out = []
  for (let cur = a; cur <= b; cur = ymAdd(cur, 12)) {
    const end = ymAdd(cur, 11) < b ? ymAdd(cur, 11) : b
    const r = await apiRequest(`/lessons/range?from=${cur}-01&to=${lastDay(end)}`)
    if (!r.ok) throw new Error(`Не удалось загрузить уроки (${r.status})`)
    out.push(...await r.json())
  }
  return out
}
// «Всё время»: по году назад, пока не попадётся год без уроков (как в load)
async function lessonsAll() {
  const all = []
  for (let y = 0; y < 15; y++) {
    const part = await lessonsFor(ymAdd(perMax, -(y * 12 + 11)), ymAdd(perMax, -y * 12))
    if (!part.length && y) break
    all.push(...part)
  }
  return all
}
const monthBuckets = (a, b) => { const B = new Map(); for (let k = a; k <= b; k = ymAdd(k, 1)) B.set(k, { key: k, d: new Date(+k.slice(0, 4), +k.slice(5, 7) - 1, 1) }); return B }
async function runExport(fn) {
  if (exporting.value || !csvAll.value) return
  const all = csvAll.value.filter(l => !l.trial)
  const m = csvMonth.value, ls = m === 'all' ? all : all.filter(l => l.date.startsWith(m))
  const a = m === 'all' ? all.reduce((x, l) => (l.date < x ? l.date : x), today).slice(0, 7) : m, b = m === 'all' ? perMax : m
  exporting.value = true
  try { fn(ls, a, b); csvOpen.value = false } finally { exporting.value = false }
}
function exportMonths() {      // те же колонки, что в таблице «По месяцам» на экране, без «запланировано»; «Заработано» — последняя; новые месяцы сверху
  runExport((ls, a, b) => download(`доходы по месяцам ${a}-01 — ${lastDay(b)}.csv`, [['Месяц', 'Уроков', 'Учеников', 'Отмены', '% от суммы', 'Заработано'],
    ...calc('month', ls, monthBuckets(a, b)).reverse().map(r => [monthName(r), r.done, r.people, r.lost ? num(-r.lost) : '', r.lost ? lostPct(r) + '%' : '', num(r.real)])]))
}
const nameOf = (l, id) => find(id)?.name ?? l.names?.[id] ?? 'ученик удалён'
const namesOf = (l, ids) => sortedByName(ids.map(id => nameOf(l, id)), n => n).join(', ')      // порядок как в панели учеников (по алфавиту)
function exportLessons() { runExport((ls, a, b) => exportLessonsOf(ls, a, b)) }
function exportLessonsOf(ls, a, b) {
  const out = [['Дата', 'Время', 'Ученики', 'Тип', 'Статус', 'Сумма', 'Отменили']]
  for (const l of ls) {
    if (l.trial) continue
    const off = Object.keys(l.canceled ?? {})
    if (!l.done && !(l.studentIds.length && off.length === l.studentIds.length)) continue      // в выгрузку — только проведённые и отменённые; запланированные и неотмеченные не нужны
    const m = lessonMoney(l, find)
    out.push([l.date.split('-').reverse().join('.'), `${pad(l.hour)}:${pad(l.minute ?? 0)}`, namesOf(l, l.studentIds), l.studentIds.length > 1 ? 'группа' : 'индивидуальный',
      l.done ? 'проведён' : 'отменён', num(l.done ? m.real : m.plan), namesOf(l, off)])
  }
  download(`уроки ${a}-01 — ${lastDay(b)}.csv`, out)
}

// ---------- Демо: придуманные уроки за период ----------
function demoLessons(from, to) {
  const out = [], list = students.list, rnd = (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647 })()
  const price = (st) => priceAt(st, from, 10)
  for (let d = new Date(from + 'T12:00:00'); ymd(d) <= to; d.setDate(d.getDate() + 1)) {
    const date = ymd(d), wd = d.getDay(); if (wd === 0) continue
    const k = (d.getMonth() + 12 - new Date().getMonth()) % 12, busy = 0.35 + (k % 3) * 0.12
    for (const hour of [10, 13, 16, 18]) {
      if (rnd() > busy) continue
      const group = rnd() < 0.18, ids = group ? [list[(hour + wd) % list.length].id, list[(hour + wd + 2) % list.length].id] : [list[Math.floor(rnd() * list.length)].id]
      const l = { id: `dl-${date}-${hour}`, date, hour, studentIds: [...new Set(ids)] }
      if (rnd() < 0.07) l.canceled = { [l.studentIds[0]]: date }
      if (date < today) { l.done = true; l.prices = Object.fromEntries(l.studentIds.filter(id => !l.canceled?.[id]).map(id => [id, group ? Math.round(price(find(id)) * 0.6) : price(find(id))])) }
      out.push(l)
    }
  }
  return out
}
</script>

<template>
  <div class="page wide info">
    <!-- Заголовок и вкладки — одной строкой, чтобы шапка не съедала высоту -->
    <div class="hdr">
      <h1>Информация</h1>
      <nav class="tabs"><button class="on">Доходы</button></nav>
    </div>

    <p v-if="err" class="hint bad">{{ err }}</p>

    <div class="card chart">
      <!-- 01.12.2026: шапка как в «Журнале» ученика — показатели «подпись / крупное число / пояснение», под ними линия, справа компактный выбор периода -->
      <div class="hd">
        <div class="stats">
          <div class="st main"><span class="sl">Заработано {{ months ? `за ${months} месяцев` : 'за всё время' }}</span><b class="sv">{{ lessons ? fmtMoney(total.real) : '…' }}</b></div>
          <div class="st"><span class="sl"><i class="d ind" />Индивидуальные</span><b class="sv">{{ lessons ? fmtMoney(total.ind) : '…' }}</b><small class="ss">{{ share(total.ind) }}% дохода</small></div>
          <div class="st"><span class="sl"><i class="d grp" />Групповые</span><b class="sv">{{ lessons ? fmtMoney(total.grp) : '…' }}</b><small class="ss">{{ share(total.grp) }}% дохода</small></div>
          <div class="st"><span class="sl"><i class="d lost" />Отмены</span><b class="sv r">{{ lessons ? (total.lost ? '−' : '') + fmtMoney(total.lost) : '…' }}</b><small class="ss">{{ total.cancels }} {{ plural(total.cancels, ['отмена', 'отмены', 'отмен']) }}<template v-if="total.lost"> · {{ lostPct(total) }}%</template></small></div>
        </div>
        <div class="seg per"><button :class="{ on: months === 6 }" @click="months = 6">6 месяцев</button><button :class="{ on: months === 12 }" @click="months = 12">12 месяцев</button><button :class="{ on: months === 0 }" @click="months = 0">За всё время</button></div>
      </div>
      <div class="ch">
        <div class="seg"><button :class="{ on: by === 'month' }" @click="by = 'month'">По месяцам</button><button :class="{ on: by === 'week' }" @click="by = 'week'">По неделям</button></div>
      </div>
      <div ref="plot" class="plot" @mouseleave="hover = null">
        <svg v-if="lessons" :viewBox="`0 0 ${W} ${H}`" role="img" aria-label="Доходы по периодам">
          <g v-for="t in scale.ticks" :key="t"><line :x1="PADL" :x2="W - PADR + 6" :y1="y(t)" :y2="y(t)" class="grid" /><text :x="W - PADR + 12" :y="y(t) + 4" class="tk">{{ fmtMoneyK(t) }}</text></g>
          <g v-for="(b, i) in bars" :key="b.r.key" class="bar" :class="{ dim: hover != null && hover !== i }" @mouseenter="hover = i" @click="hover = hover === i ? null : i">
            <rect :x="b.x - 6" :y="TOP" :width="b.w + 12" :height="H - TOP - BOT" class="hit" />
            <rect v-if="b.plan" :x="b.x + 1" :y="b.plan.y + 1" :width="b.w - 2" :height="Math.max(0, b.plan.h - 1)" rx="5" class="plan" />
            <path v-if="b.ind" :d="b.ind" class="ind" /><path v-if="b.grp" :d="b.grp" class="grp" />
            <text v-if="showLabel(i)" :x="b.cx" :y="H - 8" class="xl" :class="{ now: b.r.now }">{{ label(b.r) }}</text>
          </g>
        </svg>
        <div v-else class="sk" />
        <div v-if="hover != null && bars[hover]" class="tip" :style="{ left: Math.min(Math.max(bars[hover].cx, 100), W - 100) + 'px' }">
          <b>{{ by === 'month' ? monthName(bars[hover].r) : 'неделя с ' + label(bars[hover].r) }}</b>
          <span><i class="d ind" />Индивидуальные <em>{{ fmtMoney(bars[hover].r.ind) }}</em></span>
          <span><i class="d grp" />Групповые <em>{{ fmtMoney(bars[hover].r.grp) }}</em></span>
          <span class="tot">Итого <em>{{ fmtMoney(bars[hover].r.real) }}</em></span>
          <span v-if="bars[hover].r.lost" class="r">Отмены ({{ lostPct(bars[hover].r) }}%) <em>−{{ fmtMoney(bars[hover].r.lost) }}</em></span>
          <span v-if="bars[hover].r.now && bars[hover].r.plan"><i class="d plan" />Всего на {{ by === 'month' ? 'месяц' : 'неделю' }} запланировано <em>{{ fmtMoney(bars[hover].r.real + bars[hover].r.plan) }}</em></span>
        </div>
      </div>
    </div>

    <h2>По месяцам</h2>
    <div class="card tbl">
      <table>
        <thead><tr><th>Месяц</th><th class="n">Уроков</th><th class="n">Учеников</th><th class="n">Отмены</th><th class="n">Заработано</th></tr></thead>
        <tbody v-if="lessons">
          <tr v-for="r in table" :key="r.key">
            <td><span class="mn">{{ monthName(r) }}</span><span class="ms">{{ MON[r.d.getMonth()] }} {{ String(r.d.getFullYear()).slice(2) }}</span><small v-if="r.now" class="badge">идёт</small></td>
            <td class="n">{{ r.done }}</td>
            <td class="n">{{ r.people }}</td>
            <td class="n m">{{ r.lost ? '−' + fmtMoney(r.lost) : '—' }}<small v-if="r.lost" class="lp">{{ lostPct(r) }}% от суммы</small></td>
            <td class="n"><b>{{ fmtMoney(r.real) }}</b><small v-if="r.now && r.plan" class="pl">+ {{ fmtMoney(r.plan) }} запланировано</small></td>
          </tr>
        </tbody>
      </table>
    </div>
    <div class="exp">
      <button class="ln" :disabled="!lessons?.length" @click="openCsv"><AppIcon name="download" :size="18" /> Скачать CSV</button>
    </div>
    <div v-if="csvOpen" class="ov" @click.self="csvOpen = false">
      <div class="dlg" role="dialog" aria-label="Скачать CSV">
        <div class="dh"><h3>Скачать CSV</h3><button class="x" aria-label="Закрыть" @click="csvOpen = false"><AppIcon name="x" :size="20" /></button></div>
        <label class="dl">Выберите месяц
          <select v-model="csvMonth" :disabled="!csvAll"><option value="all">{{ csvAll ? 'Всё время' : 'Загрузка…' }}</option><option v-for="m in csvMonths" :key="m.k" :value="m.k">{{ m.t }}</option></select>
        </label>
        <div class="db">
          <button :disabled="exporting || !csvAll" @click="exportMonths">По месяцам</button>
          <button :disabled="exporting || !csvAll" @click="exportLessons">Все уроки</button>
        </div>
        <small class="hint">CSV открывается в Excel и Google Таблицах</small>
      </div>
    </div>
  </div>
</template>

<style scoped>
.info { gap: 12px }
h1 { margin: 0; font-size: 26px; font-weight: 900 }
.hdr { display: flex; align-items: flex-end; gap: 24px; border-bottom: 1px solid var(--border) } .hdr h1 { padding-bottom: 6px } .hdr .tabs { border-bottom: 0 }
h2 { margin: 14px 0 0; font-size: 20px; font-weight: 900 }
.tabs { display: flex; gap: 22px; border-bottom: 1px solid var(--border) }
.tabs button { padding: 8px 0 10px; margin-bottom: -1px; border: 0; border-bottom: 2px solid transparent; background: none; font: inherit; font-size: 15px; font-weight: 800; color: var(--hint); cursor: pointer }
.tabs button.on { color: var(--blue); border-color: var(--blue) }
.seg { display: inline-flex; gap: 2px; padding: 3px; border-radius: 12px; background: var(--surface) }
.seg button { border: 0; border-radius: 9px; padding: 5px 12px; background: none; font: inherit; font-size: 13px; white-space: nowrap; font-weight: 800; color: var(--hint); cursor: pointer }
.seg button.on { background: var(--card); color: var(--text); box-shadow: 0 1px 3px rgba(0, 0, 0, .12) }
.chart { display: grid; gap: 10px; padding: 4px 16px 16px; container-type: inline-size }
/* шапка карточки: показатели слева, период справа (обычного размера, не растянут); линия под шапкой, у первого показателя — синее подчёркивание, как во вкладках «Журнала» */
.hd { display: flex; align-items: flex-end; justify-content: space-between; gap: 10px 20px; border-bottom: 1px solid var(--border) }
.stats { display: flex; align-items: stretch; gap: 10px 30px; min-width: 0 }
.st { display: grid; gap: 1px; align-content: start; padding: 12px 0; min-width: 0 }
/* главное — «Заработано за …» и крупная сумма; остальное — расшифровка: мельче, тоньше, серым */
.sl { font-size: 12px; font-weight: 600; color: var(--hint); white-space: nowrap; overflow: hidden; text-overflow: ellipsis }
.sv { font-size: 17px; line-height: 1.2; font-weight: 800; color: var(--text) } .sv.r { color: var(--red-d) }
.ss { font-size: 11.5px; font-weight: 600; color: var(--hint); opacity: .85; white-space: nowrap }
.main { align-content: space-between }   /* подпись — на одной линии с остальными подписями, сумма — вниз, на уровень строк «% дохода» */
.main .sl { font-size: 13px }
.main .sv { font-size: 30px; line-height: 1.1; font-weight: 900; letter-spacing: -.5px }
/* период: низ кнопок на одной линии с низом подписей (отступ = нижний отступ показателей) */
.hd .seg.per { margin-bottom: 12px }
@container (max-width: 720px) {
  .hd { display: grid; border-bottom: 0; gap: 10px }
  .stats { display: grid; grid-template-columns: 1.4fr 1fr 1fr 1fr; align-items: stretch; gap: 8px 14px; border-bottom: 1px solid var(--border) }
  .main .sl { white-space: normal }
  .hd .seg.per { justify-self: start; margin-bottom: 0 }
}
@container (max-width: 480px) {
  .stats { grid-template-columns: repeat(2, minmax(0, 1fr)); padding-bottom: 6px } .st { padding: 8px 0 }
}
.ch { display: flex; justify-content: flex-end }
.plot { position: relative } svg { display: block; width: 100%; height: auto; overflow: visible }
.grid { stroke: var(--border); stroke-width: 1 } .tk { font-size: 11px; font-weight: 700; fill: var(--hint) }
.xl { font-size: 11.5px; font-weight: 700; fill: var(--hint); text-anchor: middle } .xl.now { fill: var(--text); font-weight: 900 }
.bar { cursor: pointer; transition: opacity .12s } .bar.dim { opacity: .35 } .hit { fill: transparent }
.ind { fill: #1cb0f6 } .grp { fill: #ffc800 } .plan { fill: rgba(28, 176, 246, .12); stroke: #1cb0f6; stroke-width: 1.5; stroke-dasharray: 4 3 }
.d { display: inline-block; width: 10px; height: 10px; border-radius: 3px; margin-right: 6px; vertical-align: -1px }
.d.ind { background: #1cb0f6 } .d.grp { background: #ffc800 } .d.lost { background: var(--red) } .d.plan { background: rgba(28, 176, 246, .15); box-shadow: inset 0 0 0 1.5px #1cb0f6 }
.tip { position: absolute; top: 0; transform: translateX(-50%); z-index: 2; display: grid; gap: 3px; min-width: 210px; padding: 10px 12px; border-radius: 12px; background: var(--card); box-shadow: 0 6px 24px rgba(0, 0, 0, .14), 0 0 0 1px var(--border); font-size: 13px; font-weight: 600; pointer-events: none }
.tip b { font-size: 13px; margin-bottom: 2px } .tip span { display: flex; align-items: center } .tip em { margin-left: auto; padding-left: 14px; font-style: normal; font-weight: 800 }
.tip .r em { color: var(--red-d) }
/* Подсказка месяца как чек: индивидуальные и групповые — обычным шрифтом, под ними черта и «Итого» жирнее, ниже — отмены */
.tip span:not(.tot):not(.r) em { font-weight: 600 } .tip span { white-space: nowrap }
.tip .tot { margin-top: 3px; padding-top: 5px; border-top: 1px solid var(--border); font-weight: 900 } .tip .tot em { font-weight: 900 }
.r { color: var(--red-d) }
.sk { height: 220px; border-radius: 12px; background: var(--surface); opacity: .6 }
.tbl { padding: 6px 16px } table { width: 100%; border-collapse: collapse; font-size: 14px }
th { padding: 12px 6px; text-align: left; font-size: 13px; font-weight: 800; color: var(--hint); border-bottom: 1.5px solid var(--border) }
td { padding: 14px 6px; border-bottom: 1px solid var(--border); font-weight: 600; vertical-align: top } tr:last-child td { border-bottom: 0 }
.n { text-align: right; white-space: nowrap } td.m { color: var(--hint) }
.mn, .ms { text-transform: capitalize; font-weight: 800 } .ms { display: none }
.badge { display: inline-block; margin-left: 8px; padding: 1px 7px; border-radius: 6px; background: var(--blue-l); color: var(--blue); font-size: 11px; font-weight: 800; vertical-align: 1px }
.pl { display: block; margin-top: 2px; font-size: 12px; font-weight: 700; color: var(--blue) }
.lp { display: block; margin-top: 2px; font-size: 12px; font-weight: 700; color: var(--hint) }
.exp { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 18px; padding: 2px 4px }
.ov { position: fixed; inset: 0; z-index: 50; display: grid; place-items: center; padding: 16px; background: rgba(0, 0, 0, .45) }
.dlg { width: min(440px, 100%); display: grid; gap: 14px; padding: 22px; border-radius: 20px; background: var(--card); box-shadow: 0 10px 40px rgba(0, 0, 0, .25) }
.dh { display: flex; align-items: center; justify-content: space-between } .dh h3 { margin: 0; font-size: 20px; font-weight: 900 }
.x { display: grid; place-items: center; width: 32px; height: 32px; border: 0; border-radius: 50%; background: none; color: var(--text); cursor: pointer }
.dl { display: grid; gap: 8px; font-size: 14px; font-weight: 800 }
.dl select { padding: 11px 12px; border: 1px solid var(--border); border-radius: 12px; background: var(--surface); color: var(--text); font: inherit; font-size: 15px; font-weight: 700 }
.db { display: grid; grid-template-columns: 1fr 1fr; gap: 10px }
.db button { padding: 11px 12px; border: 0; border-radius: 12px; background: var(--blue); color: #fff; font: inherit; font-size: 14px; font-weight: 800; cursor: pointer } .db button:disabled { opacity: .5; cursor: default }
.ln :deep(svg) { flex: none; width: 18px; height: 18px }
.ln { white-space: nowrap; display: inline-flex; align-items: center; gap: 6px; padding: 0; border: 0; background: none; font: inherit; font-size: 14px; font-weight: 800; color: var(--blue); text-decoration: underline; text-underline-offset: 3px; cursor: pointer }
.ln:disabled { opacity: .4; cursor: default } .exp .hint { font-size: 12px }
.bad { color: var(--red-d) }
@media (max-width: 600px) {
  h1 { font-size: 22px }
  .tbl { padding: 2px 10px } th, td { padding-left: 3px; padding-right: 3px } th:nth-child(3), td:nth-child(3) { display: none }
  .tip { min-width: 190px } .mn { display: none } .ms { display: inline } .badge { margin-left: 4px }
  /* телефон: период компактный, «+ … запланировано» под суммой переносится, таблица не шире экрана */
  .seg.per button { padding: 5px 9px; font-size: 12.5px }
  table { font-size: 13px } th { font-size: 12px } .pl, .lp { white-space: normal; font-size: 11px }
}
</style>
