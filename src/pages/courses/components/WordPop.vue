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
// плашка под выбранным (сверху на телефоне встаёт системное меню «Копировать»); сам попап — только по нажатию на неё
function offer(text, r, byTap = false) {
  btn.value = { text, byTap, x: Math.min(Math.max(r.left + r.width / 2, 100), innerWidth - 100), y: Math.min(r.bottom + 10, innerHeight - 56) }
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
    <button v-if="btn && !word" type="button" class="wpb" :style="{ left: btn.x + 'px', top: btn.y + 'px' }" @pointerdown.prevent @click="show(btn.text)">＋ Добавить в словарь</button>
    <WordCard v-if="word" :word="word" @close="close" @add="emit('add', $event)" />
  </Teleport>
</template>

<style scoped>
.wpb { position: fixed; z-index: 1000; transform: translateX(-50%); padding: 9px 14px; border: 0; border-radius: 20px; background: var(--text); color: var(--surface); font: 600 14px/1 inherit; white-space: nowrap; cursor: pointer }
</style>
