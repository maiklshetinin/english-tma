<script setup>
import FullHist from './FullHist.vue'
import { durExact } from '../../../utils/runlog'
// График Review «Где сейчас слова» — тот же график, что у колод (PileChart.vue): каждое слово урока — мини-карточка
// (фото слова или текст) в стопке дня, когда его пора повторять; цвет карточки без фото — уровень (слабое / среднее / сильное).
//  • Наведение / нажатие на стопку — её слова: перевод и когда повтор; нажатие на слово в попапе раскрывает прямо там
//    его кривую памяти и историю ответов.
//  • В реальном времени: слово получило ответ (свой урок или — у преподавателя — ответ ученика с сервера) → над графиком
//    строка «go ahead · верно → повтор завтра», карточка падает в свою стопку и подсвечивается.
//  • Фильтр: все / слова / фразы / один урок. Слова без ответов («новые») — в стопки не попадают, их число — снизу.
import { ref, computed, watch, onMounted, onUnmounted } from 'vue'
import { stateOf, screenKind, screenWord, itemKind } from '../utils'
import PileChart from '../../../components/PileChart.vue'
import WordCurve from '../../../components/WordCurve.vue'

const props = defineProps({
  items: { type: Object, required: true },             // словарь { ключ: RItem }
  studentId: { type: [String, Number], default: null },
  cfg: { type: Object, required: true },               // { retention, maxDays }
  lesson: { type: String, default: '' },               // сразу показать только слова этого урока
  dock: Boolean,                                       // компактно — сверху урока
  tall: Boolean,                                       // высокий, без своего заголовка (счётчики — в шапке Review)
  peekOn: { type: null, default: null },               // блок, на месте которого показывать список при наведении (баночки)
})
const DAY = 86_400_000
const now = ref(Date.now()); let clock = null
onMounted(() => { clock = setInterval(() => { now.value = Date.now() }, 30_000) }); onUnmounted(() => clearInterval(clock))

const filter = ref(props.lesson ? 'lesson:' + props.lesson : 'all')
watch(() => props.lesson, (v) => { if (v) filter.value = 'lesson:' + v })
const lessons = computed(() => [...new Set(Object.values(props.items).map(x => x.lesson).filter(Boolean))].sort())
const pass = (x) => filter.value === 'all' || x.kind === filter.value || (filter.value.startsWith('lesson:') && (x.lesson === filter.value.slice(7) || x.hist.some(h => h.lesson === filter.value.slice(7))))
const startOf = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime() }
const rel = (t) => { const d = Math.round((startOf(t) - startOf(now.value)) / DAY); return d <= 0 ? 'сегодня' : d === 1 ? 'завтра' : `через ${d} дн` }
// 30.11.2026: срок уже прошёл — «пора»; сегодня и завтра — с точным временем («сегодня в 18:30»), дальше — «через N дн»
const hhmm = (t) => new Date(t).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })
const whenOf = (t) => { if (t <= now.value) return 'пора'; const r = rel(t); return r === 'сегодня' || r === 'завтра' ? `${r} в ${hhmm(t)}` : r }

const states = computed(() => Object.values(props.items).filter(pass).map(x => ({ x, st: stateOf(x, now.value, props.cfg) })))
const fresh = computed(() => states.value.filter(r => r.st.isNew).length)
// урок: у экрана — название урока (tr), у старых записей слова — lesson; «Повторение слов» — не урок
const lessonName = (x) => { const l = x.lesson || (x.kind === 'screen' ? x.tr : ''); return l && l !== 'Повторение слов' ? l : '' }
const pathOf = (x) => { const k = itemKind(x); return x.kind === 'screen' || k ? { course: x.course, unit: x.unit, lesson: lessonName(x), kind: k } : null }
const rows = computed(() => states.value.filter(r => !r.st.isNew).map(({ x, st }) => ({
  id: x.key, front: x.kind === 'screen' && screenKind(x) ? screenWord(x) : x.text, back: x.kind === 'screen' ? '' : x.tr, hint: [x.course, x.lesson].filter(Boolean).join(' › '),
  path: pathOf(x),          // путь «курс › Chapter › kind», как в журнале: у упражнения и у слова / фразы (kind — упражнение, где встретилось в последний раз)
  image: x.image, unit: x.kind, k: st.failed ? 'weak' : st.level, at: st.due,          // 30.11.2026: у упражнений в подсказке — «курс · урок», чтобы было видно, из какого они курса
  when: st.failed ? 'ошибка' : `${st.recall}% · ${whenOf(st.due)}`,
})))
const count = computed(() => { const o = { weak: 0, medium: 0, strong: 0 }; for (const r of rows.value) o[r.k]++; return o })

// ── в реальном времени: какое слово только что получило ответ ──
const flash = ref(null), hotId = ref(null); let flashT = null
const sig = () => Object.fromEntries(Object.values(props.items).map(x => [x.key, x.hist[0]?.t ?? 0]))
let seen = sig()
watch(() => props.items, () => {
  const cur = sig(), first = !Object.keys(seen).length, changed = Object.keys(cur).filter(k => cur[k] > (seen[k] ?? 0)); seen = cur
  if (!changed.length || first) return                    // первая загрузка словаря — это не «ответ», не подсвечиваем
  const x = props.items[changed[0]], h = x.hist[0], st = stateOf(x, Date.now(), props.cfg)
  flash.value = { text: x.text, more: changed.length - 1, ok: h.ok, what: h.ok === null ? 'встретилось — новое' : `${h.ok ? 'верно' : 'ошибка'} → повтор ${rel(st.due)}` }
  if (!st.isNew && !pass(x)) filter.value = 'all'
  hotId.value = st.isNew ? null : x.key
  clearTimeout(flashT); flashT = setTimeout(() => { flash.value = null; hotId.value = null }, 4000)
}, { deep: true })
onUnmounted(() => clearTimeout(flashT))

const fmtAt = (t) => new Date(t).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
</script>

<template>
  <div class="rc" :class="{ dock }">
    <div class="fl" :class="{ on: flash }" aria-live="polite"><template v-if="flash"><i :class="flash.ok === true ? 'y' : flash.ok === false ? 'x' : 'n'" /><b>{{ flash.text }}</b> · {{ flash.what }}<span v-if="flash.more"> · и ещё {{ flash.more }}</span></template></div>
    <PileChart :items="rows" :dock="dock" :tall="tall" :fresh="hotId" :peek-on="peekOn" :order="['strong', 'medium', 'weak']">
      <template #top>
        <!-- в панели урока — одна строка, как у «Памяти словаря» и «Слово сейчас»: название + счётчики · фильтр · масштаб справа -->
        <div v-if="dock" class="hb"><b class="ttl2">Где сейчас слова</b><span class="cnt">{{ count.weak }} слаб. · {{ count.medium }} сред. · {{ count.strong }} сильн.<template v-if="fresh"> · {{ fresh }} нов.</template></span></div>
        <template v-else-if="!tall"><b class="ttl2">Где сейчас слова</b>
        <span class="cnt">{{ count.weak }} слабых · {{ count.medium }} средних · {{ count.strong }} сильных<template v-if="fresh"> · {{ fresh }} новых без ответа</template></span></template>
        <template v-else><slot name="lead" /><span v-if="fresh" class="cnt" :title="`Новых без ответа: ${fresh} — слово только встречалось`">· {{ fresh }} {{ fresh % 10 === 1 && fresh % 100 !== 11 ? 'новое' : 'новых' }}</span></template>
        <select v-model="filter" aria-label="Какие слова"><option value="all">Все</option><option value="word">Слова</option><option value="phrase">Фразы</option><option v-for="l in lessons" :key="l" :value="'lesson:' + l">Урок: {{ l }}</option></select>
      </template>
      <template v-if="$slots.tabs" #mid><slot name="tabs" /></template>
      <template #detail="{ id }">
        <div v-if="items[id]" class="mem">
          <WordCurve :item="items[id]" :cfg="cfg"><template #side><span class="tot">верно {{ items[id].ok }} · ошибок {{ items[id].bad }}</span></template></WordCurve>
          
          <FullHist :item="items[id]" :student-id="studentId" v-slot="{ hist }"><ul><li v-for="(h, k) in hist" :key="k"><span :class="h.ok === null ? 'n' : h.ok ? 'y' : 'x'">{{ h.ok === null ? 'встретилось' : h.ok ? 'верно' : 'ошибка' }}</span>{{ h.ex }}<template v-if="h.lesson"> · {{ h.lesson }}</template><small>{{ fmtAt(h.t) }}<template v-if="h.sec != null"> · {{ durExact(h.sec) }}</template></small></li></ul></FullHist>
        </div>
      </template>
    </PileChart>
    <p v-if="!rows.length" class="em">Пока пусто — слова появятся здесь после первого ответа в уроке.</p>
  </div>
</template>

<style scoped>
.rc { display: grid; gap: 8px; min-width: 0; padding: 12px; border-radius: 16px; background: var(--card, #fff); box-shadow: inset 0 0 0 1px var(--border, var(--border)) }
.rc:has(.pch.tall) { gap: 4px; padding: 6px 10px 6px }
.rc:has(.pch.tall) :deep(.ttl) { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; min-width: 0 }      /* фильтр и «N новых без ответа» — одной строкой, как шапка над колодой */
.rc:has(.pch.tall) .cnt { font-size: 12px; white-space: nowrap; margin-left: -6px }
/* Review: вся шапка — одна тонкая строка, как над колодой в «Словах»; кнопки мельче, чтобы поместились и вкладки графиков */
.rc:has(.pch.tall) select { font-size: 11.5px; padding: 2px 2px; border-radius: 6px; max-width: 78px }
.rc:has(.pch.tall) :deep(.top) { gap: 6px } .rc:has(.pch.tall) :deep(.seg button) { font-size: 11.5px; padding: 3px 6px } .rc:has(.pch.tall) :deep(.vw button) { padding: 3px 6px }
/* помещается — одна строка; тесно — кнопки переносятся на вторую, за рамку ничего не вылезает (раньше строка не переносилась и распирала график) */
.rc:has(.pch.tall) :deep(.ttl) { flex: 1 1 auto; min-width: 0 } .rc:has(.pch.tall), .rc:has(.pch.tall) :deep(.pch) { grid-template-columns: minmax(0, 1fr) } .rc:has(.pch.tall) :deep(.top) { min-width: 0 }      /* в Review — как над колодой: отступы сняты, место графику */
.rc.dock { padding: 12px 14px; border-radius: 8px; box-shadow: none; border: 1px solid var(--border) }      /* в панели «Графики» курса — строже, как остальные графики панели */
.hb { display: grid; min-width: 0; padding-right: 14px; border-right: 1px solid var(--border) }
.rc.dock .ttl2 { font-size: 16px; font-weight: 700; line-height: 1.2; white-space: nowrap } .rc.dock .cnt { font-size: 11.5px; font-weight: 500; white-space: nowrap }
.rc.dock :deep(.ttl) { display: flex; align-items: center; gap: 12px; min-width: 0 } .rc.dock select { border-radius: 6px; font-weight: 600; font-size: 12px; padding: 4px 8px }
.ttl2 { font-size: 15px; font-weight: 900; color: var(--text) }
.cnt { font-size: 12px; font-weight: 700; color: var(--hint) }
select { justify-self: start; margin: 0; width: auto; max-width: 220px; font: inherit; font-size: 12.5px; font-weight: 700; padding: 3px 8px; border-radius: 9px; border: 1px solid var(--border, var(--border)); background: var(--card, #fff); color: var(--text) }
.fl { height: 0; overflow: hidden; display: flex; align-items: center; gap: 6px; font-size: 13px; font-weight: 700; border-radius: 10px; background: var(--card, #fff); transition: height .2s; padding: 0 10px }
.fl.on { height: 30px; box-shadow: 0 0 0 1.5px #1cb0f6 } .fl i { flex: none; width: 9px; height: 9px; border-radius: 50% } .fl .y { background: #58cc02 } .fl .x { background: #ff4b4b } .fl .n { background: #b5bac1 }
.em { margin: 0; font-size: 13px; color: var(--hint); text-align: center }
.mem { display: grid; grid-template-columns: minmax(0, 1fr); gap: 6px; font-size: 13px }
.mem p { margin: 0; font-size: 12px; font-weight: 700; color: var(--hint) } .mem ul { margin: 0; padding: 0; list-style: none; display: grid; gap: 3px }
.mem li { display: flex; gap: 8px; align-items: center; font-weight: 600 } .mem li small { margin-left: auto; color: var(--hint) }
.mem li span { font-size: 11px; font-weight: 900; padding: 1px 7px; border-radius: 7px; color: #fff } .mem .y { background: #58cc02 } .mem .x { background: #ff4b4b } .mem .n { background: #b5bac1 }
.mem :deep(.leg) { display: none } .tot { margin-left: auto; font-size: 12px; font-weight: 600; white-space: nowrap; color: var(--hint) }          /* в окне списка: без легенды, счётчик ответов — справа в строке «Посмотреть, что будет» */
</style>
