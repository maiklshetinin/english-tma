<script setup>
// «Повторяется N-й раз» в подвале упражнения: наведение или нажатие открывает тот же график памяти (WordCurve) и список ответов.
import FullHist from '../pages/review/components/FullHist.vue'
import { ref, computed, onBeforeUnmount } from 'vue'
import WordCurve from './WordCurve.vue'
import { durExact } from '../utils/runlog'

const props = defineProps({
  item: { type: Object, default: null },          // запись Review (RItem) этого упражнения
  held: Boolean,                                  // текущий ответ ещё не записан (ждёт «Продолжить»)
  took: { type: Number, default: null },          // время этой попытки, с
  cfg: { type: Object, required: true },
})
const n = computed(() => (props.item ? props.item.ok + props.item.bad : 0) + (props.held ? 1 : 0))
const open = ref(false), pinned = ref(false)
let t = null
const enter = (e) => { if (e.pointerType === 'mouse') { clearTimeout(t); open.value = true } }
const leave = (e) => { if (e.pointerType === 'mouse' && !pinned.value) t = setTimeout(() => { open.value = false }, 300) }
const toggle = () => { clearTimeout(t); pinned.value = !pinned.value; open.value = pinned.value }
const close = () => { clearTimeout(t); pinned.value = open.value = false }
onBeforeUnmount(() => clearTimeout(t))
const fmtAt = (x) => new Date(x).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
</script>

<template>
  <span v-if="n" class="rh" @pointerenter="enter" @pointerleave="leave" @keydown.esc.stop="close" @keydown.enter.stop>
    <button type="button" class="rhb" :aria-expanded="open && !!item" :disabled="!item" @click="toggle">Повторяется {{ n }}-й раз</button>
    <div v-if="open && item" class="rhp" role="dialog" aria-label="История повторений">
      <button type="button" class="rhx" aria-label="Закрыть" @click="close">✕</button>
      <WordCurve :item="item" :cfg="cfg"><template #side><span class="tot">верно {{ item.ok }} · ошибок {{ item.bad }}</span></template></WordCurve>
      <FullHist :item="item" v-slot="{ hist }"><ul>
        <li v-if="held"><span class="now">сейчас</span>ещё не записан<small v-if="took != null">{{ durExact(took) }}</small></li>
        <li v-for="(h, k) in hist" :key="k"><span :class="h.ok === null ? 'n' : h.ok ? 'y' : 'x'">{{ h.ok === null ? 'встретилось' : h.ok ? 'верно' : 'ошибка' }}</span>{{ h.ex }}<template v-if="h.lesson"> · {{ h.lesson }}</template><small>{{ fmtAt(h.t) }}</small><em>{{ h.sec != null ? durExact(h.sec) : '—' }}</em></li>
      </ul></FullHist>
    </div>
  </span>
</template>

<style scoped>
.rh { justify-self: start }
.rhb { border: 0; padding: 0; min-height: 24px; background: none; font: inherit; font-weight: 700; color: inherit; text-decoration: underline dotted; text-underline-offset: 4px; cursor: pointer }
.rhb:disabled { text-decoration: none; cursor: default }
/* окно — относительно подвала (.foot), чтобы не вылезало за край на телефоне */
.rhp { position: absolute; left: 8px; bottom: 100%; z-index: 30; box-sizing: border-box; width: min(540px, calc(100% - 16px)); padding: 36px 14px 14px; border-radius: 16px; background: var(--card, #fff); color: var(--text, #23262d); box-shadow: 0 10px 36px rgba(0, 0, 0, .2); font-size: 13px; text-align: left }
.rhx { position: absolute; top: 6px; right: 8px; width: 28px; height: 28px; border: 0; background: none; color: var(--hint); cursor: pointer }
ul { margin: 8px 0 0; padding: 0; list-style: none; display: grid; gap: 3px }
li { display: flex; gap: 8px; align-items: center; font-weight: 600 } li small { margin-left: auto; color: var(--hint) } li em { min-width: 38px; text-align: right; font-style: normal; font-variant-numeric: tabular-nums; color: var(--hint) }
li span { font-size: 11px; font-weight: 900; padding: 1px 7px; border-radius: 7px; color: #fff } .y { background: #2e8b00 } .x { background: #d92d20 } .n { background: #6b7079 } .now { background: #2563eb }
.rhp :deep(.leg) { display: none } .tot { margin-left: auto; font-size: 12px; color: var(--hint); white-space: nowrap }
</style>
