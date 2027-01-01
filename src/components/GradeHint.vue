<script setup>
// Подсказка над кнопкой оценки: какими будут четыре кнопки в следующий раз, если нажать эту.
// Только показывает — в память ничего не пишет.
import { computed, ref, watch, onMounted } from 'vue'
import { forecastOf, gradeName } from '../pages/review/utils'
import { fmtSpan } from '../utils/fsrs'

const props = defineProps({
  g: { type: Number, required: true },            // кнопка: 1 Снова … 4 Легко
  anchor: { type: Object, required: true },       // сама кнопка — окно встаёт над ней
  mem: { type: Object, default: null },           // память экрана (RMem); нет — экран новый
  cfg: { type: Object, required: true },
})
const now = Date.now()
const all = computed(() => forecastOf(props.mem ?? undefined, now, props.cfg))
const next = computed(() => all.value[props.g - 1].next)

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
    <small>в следующий раз</small>
    <div class="nx"><span v-for="o in next" :key="o.g"><b :class="'g' + o.g">{{ gradeName(o.g) }}</b>{{ fmtSpan(o.minutes, o.days) }}</span></div>
  </div>
</template>

<style scoped>
.gh { position: absolute; bottom: calc(100% + 8px); z-index: 31; box-sizing: border-box; width: min(300px, calc(100% - 16px)); display: grid; gap: 6px; padding: 8px;
  border-radius: 16px; background: var(--card, #fff); color: var(--text, #23262d); box-shadow: 0 10px 36px rgba(0, 0, 0, .2); line-height: 1.35; pointer-events: none }
small { font-size: 11px; font-weight: 700; color: var(--hint); text-align: center }
.nx { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px }
.nx span { display: grid; padding: 6px 2px; border-radius: 10px; background: var(--surface); text-align: center; font-size: 12px; font-weight: 700 }
.nx b { font-size: 12px; font-weight: 800 }
b.g1 { color: var(--red-d, #d33) } b.g2 { color: #c77800 } b.g3 { color: #128a55 } b.g4 { color: var(--blue-d, #1c7ed6) }
</style>
