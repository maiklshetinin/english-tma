<script setup>
// Подсказка над кнопкой оценки: когда упражнение вернётся, если её нажать, какими будут кнопки в тот раз
// и сроки, если дальше каждый раз «Хорошо». Только показывает — в память ничего не пишет.
import { computed, ref, watch, onMounted } from 'vue'
import { forecastOf, gradeName } from '../pages/review/utils'
import { fmtSpan } from '../utils/fsrs'

const props = defineProps({
  g: { type: Number, required: true },            // кнопка: 1 Снова … 4 Легко
  anchor: { type: Object, required: true },       // сама кнопка — окно встаёт над ней
  mem: { type: Object, default: null },           // память экрана (RMem); нет — экран новый
  cfg: { type: Object, required: true },
  again: Boolean,                                 // «Снова» вернёт экран ещё и в конец этого урока (карточка слова)
  suggested: Boolean,                             // оценка подсвечена по проценту и уйдёт на «Продолжить»
})
const now = Date.now()
const all = computed(() => forecastOf(props.mem ?? undefined, now, props.cfg))
const cur = computed(() => all.value[props.g - 1])
const span = (o) => fmtSpan(o.minutes, o.days)
const bare = (o) => span(o).replace('<', '')
const when = computed(() => {
  const d = new Date(cur.value.due), day = (x) => new Date(x).toDateString()
  const time = d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })
  if (day(d) === day(now)) return `сегодня в ${time}`
  if (cur.value.minutes) return `завтра в ${time}`
  const far = d.getFullYear() !== new Date(now).getFullYear()
  return d.toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long', ...(far ? { year: 'numeric' } : {}) })
})

// по центру над кнопкой, но не за краем подвала (.foot — относительно него и стоит)
const box = ref(null), left = ref(8)
function place() {
  const el = box.value, foot = el?.offsetParent
  if (!foot) return
  const a = props.anchor.getBoundingClientRect(), f = foot.getBoundingClientRect()
  left.value = Math.max(8, Math.min(a.left - f.left + a.width / 2 - el.offsetWidth / 2, f.width - el.offsetWidth - 8))
}
onMounted(place)
watch(() => props.anchor, place, { flush: 'post' })
</script>

<template>
  <div id="grade-hint" ref="box" class="gh" role="tooltip" :style="{ left: left + 'px' }">
    <div>
      <b class="ttl" :class="'g' + g">{{ gradeName(g) }}: вернётся через {{ bare(cur) }}</b>
      <small>{{ when }}<template v-if="again && g === 1">, и ещё раз в конце этого урока</template></small>
      <small v-if="suggested">Подсказано по проценту — «Продолжить» запишет её</small>
    </div>
    <div>
      <small>В следующий раз кнопки будут такими</small>
      <div class="nx"><span v-for="o in cur.next" :key="o.g"><b :class="'g' + o.g">{{ gradeName(o.g) }}</b>{{ span(o) }}</span></div>
    </div>
    <div class="then">
      <small>Если потом каждый раз «Хорошо»</small>
      <b>{{ cur.then.map(bare).join(' → ') }}</b>
    </div>
  </div>
</template>

<style scoped>
.gh { position: absolute; bottom: calc(100% + 8px); z-index: 31; box-sizing: border-box; width: min(360px, calc(100% - 16px)); display: grid; gap: 12px; padding: 14px;
  border-radius: 16px; background: var(--card, #fff); color: var(--text, #23262d); box-shadow: 0 10px 36px rgba(0, 0, 0, .2); text-align: left; line-height: 1.35; pointer-events: none }
.gh small { display: block; font-size: 12px; font-weight: 700; color: var(--hint) }
.ttl { display: block; font-size: 15px; font-weight: 900 }
.nx { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; margin-top: 6px }
.nx span { display: grid; padding: 6px 2px; border-radius: 10px; background: var(--surface); text-align: center; font-size: 12px; font-weight: 700 }
.nx b { font-size: 12px; font-weight: 800 }
.then { border-top: 1px solid var(--border); padding-top: 10px } .then b { font-size: 14px; font-weight: 800 }
b.g1 { color: var(--red-d, #d33) } b.g2 { color: #c77800 } b.g3 { color: #128a55 } b.g4 { color: var(--blue-d, #1c7ed6) }
</style>
