<script setup>
// Вся история ответов слова: с сервера (GET /review/history) плюс то, что ещё не отправлено. Нет сети — последние из записи.
import { ref, computed, watch } from 'vue'
import { apiRequest, isDemo, API, fb } from '../../../firebase'

const props = defineProps({ item: { type: Object, required: true }, studentId: { type: [String, Number], default: null } })
const full = ref([])
watch(() => [props.item.key, props.studentId], async ([key, sid]) => {
  full.value = []
  if (isDemo || !API || !fb) return
  try {
    const r = await apiRequest(`/review/history?key=${encodeURIComponent(key)}${sid ? `&studentId=${encodeURIComponent(sid)}` : ''}`)
    if (r.ok && key === props.item.key) full.value = (await r.json()).hist
  } catch { /* нет сети — покажем последние */ }
}, { immediate: true })
const hist = computed(() => {
  const all = new Map([...full.value, ...props.item.hist].map((h) => [`${h.t}|${h.ex}`, h]))
  const name = props.item.kind === 'screen' ? props.item.lesson : ''          // у упражнений — нынешнее название урока
  return [...all.values()].sort((a, b) => b.t - a.t).map((h) => (name ? { ...h, lesson: name } : h))
})
</script>

<template><slot :hist="hist" /></template>
