<script>
// Ответы сервера помним, пока открыто приложение: повторное открытие окна не делает новый запрос.
// Новые ответы всё равно видны — они добавляются из item.hist.
const cache = new Map()
</script>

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
    const url = `/review/history?key=${encodeURIComponent(key)}${sid ? `&studentId=${encodeURIComponent(sid)}` : ''}`
    if (!cache.has(url)) {
      // кладём сам запрос, чтобы быстрое «закрыл — открыл» не отправило второй
      const req = apiRequest(url).then(async (r) => { if (!r.ok) throw new Error(r.status); return (await r.json()).hist })
      req.catch(() => cache.delete(url))          // ошибку не запоминаем
      cache.set(url, req)
    }
    const list = await cache.get(url)
    if (key === props.item.key && sid === props.studentId) full.value = list
  } catch { /* нет сети — покажем последние */ }
}, { immediate: true })
const hist = computed(() => {
  const all = new Map([...full.value, ...props.item.hist].map((h) => [`${h.t}|${h.ex}`, h]))
  const name = props.item.kind === 'screen' ? props.item.lesson : ''          // у упражнений — нынешнее название урока
  return [...all.values()].sort((a, b) => b.t - a.t).map((h) => (name ? { ...h, lesson: name } : h))
})
</script>

<template><slot :hist="hist" /></template>
