<script setup>
// Выбрать слово в уроке → карточка → «В словарь» (раздел Review). Подключает LessonPlayer, когда урок проходит ученик.
// Упражнению достаточно разметки: data-word — слово выбирается тапом, data-pick — внутри можно выделить слово или фразу.
import { onMounted, onUnmounted, ref } from 'vue'
import WordCard from './WordCard.vue'
import { cleanPick } from './wordPick'

const props = defineProps({
  root: { type: Object, default: null },                  // корень плеера: слушаем только внутри него
})
const emit = defineEmits(['add'])

const btn = ref(null)          // кнопка у выделения: { text, x, y }
const word = ref(null)         // выбранное слово — открыта карточка

function show(raw) {
  const text = cleanPick(raw)
  if (!text) return
  btn.value = null
  word.value = { text }
}
const close = () => { word.value = null }

const picked = () => { const s = window.getSelection(); return s && !s.isCollapsed ? s : null }
const areaOf = (n) => (n?.nodeType === 1 ? n : n?.parentElement)?.closest('[data-pick]')
// 19.12.2026: плашка «＋» — над выбранным словом, хвостик вниз, дизайн как у плашки перевода в субтитрах (синий #00639e, скругление 12, белый жирный);
// сверху нет места — под словом (up: false), хвостик вверх
function offer(text, r, byTap = false) {
  const up = r.top >= 64, x = Math.min(Math.max(r.left + r.width / 2, 56), innerWidth - 56)
  btn.value = { text, byTap, up, x, y: up ? r.top - 12 : Math.min(r.bottom + 12, innerHeight - 64) }
}
function onSelect() {
  const s = picked(), area = s && areaOf(s.anchorNode)
  const text = area && area === areaOf(s.focusNode) && props.root?.contains(area) ? cleanPick(String(s)) : ''
  if (text) offer(text, s.getRangeAt(0).getBoundingClientRect())
  else if (!btn.value?.byTap) btn.value = null          // тап снимает выделение — плашку, открытую тапом, это не гасит
}
function onTap(e) {
  if (picked()) return
  const el = e.target?.closest?.('[data-word]'), text = el ? cleanPick(el.textContent) : ''
  if (text) offer(text, el.getBoundingClientRect(), true)
  else btn.value = null
}
const hideBtn = () => { btn.value = null }
let host = null
onMounted(() => {
  host = props.root
  host?.addEventListener('click', onTap)
  document.addEventListener('selectionchange', onSelect)
  addEventListener('scroll', hideBtn, true)
})
onUnmounted(() => {
  host?.removeEventListener('click', onTap)
  document.removeEventListener('selectionchange', onSelect)
  removeEventListener('scroll', hideBtn, true)
})
</script>

<template>
  <Teleport to="body">
    <button v-if="btn && !word" type="button" class="wpb" :class="{ dn: !btn.up }" aria-label="Добавить в словарь" :style="{ left: btn.x + 'px', top: btn.y + 'px' }" @pointerdown.prevent @click="show(btn.text)">＋</button>
    <WordCard v-if="word" :word="word" @close="close" @add="emit('add', $event)" />
  </Teleport>
</template>

<style scoped>
/* 19.12.2026: раньше — широкая плашка «＋ Добавить в словарь» под словом. Теперь — как плашка перевода в субтитрах (замерено по скриншоту): сплошной синий #00639e,
   скругление 12 px, белый жирный текст, хвостик 15×8 px по центру; над словом (под словом — хвостик вверх) */
.wpb { position: fixed; z-index: 1000; transform: translate(-50%, -100%); padding: 6px 18px; border: 0; border-radius: 12px; background: #00639e; color: #fff; font: 900 22px/1.1 var(--font, inherit); white-space: nowrap; cursor: pointer; filter: drop-shadow(0 2px 6px rgba(0, 0, 0, .25)); -webkit-tap-highlight-color: transparent }
.wpb.dn { transform: translate(-50%, 0) }
.wpb::after { content: ''; position: absolute; left: 50%; top: 100%; margin-left: -7.5px; border-style: solid; border-width: 8px 7.5px 0; border-color: #00639e transparent transparent }
.wpb.dn::after { top: auto; bottom: 100%; border-width: 0 7.5px 8px; border-color: transparent transparent #00639e }
.wpb:active { scale: .96 }
</style>
