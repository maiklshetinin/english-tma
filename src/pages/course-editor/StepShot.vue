<script setup>
// Карточка экрана на доске (LessonRail): вместо живого LessonPlayer — снимок из IndexedDB (miniCache.js), пока экран не трогали.
//  • Ключ снимка — содержимое экрана (без id) + pct полоски прогресса: поменяли экран или добавили соседа — ключ другой, снимок пересоберётся сам.
//  • Нет снимка — живой плеер (как раньше), и когда он отрисовался и не тронут — снимаем и кладём в кэш («чистый» снимок: экран без ответов).
//  • Выбрали / активировали — живой плеер. Сняли выделение — экран фотографируется «как есть» (с ответами) и вместо него встаёт эта фотка (только в памяти, в базу не пишется);
//    сам плеер при этом остаётся смонтированным, но скрытым — выберут снова, и состояние никуда не делось. После перезагрузки страницы — снова чистый снимок из базы.
//  • Экран с чужими картинками (http) или видео не снимаем — html-to-image их не возьмёт (CORS), остаётся живым.
// Всё, что не props, уходит в LessonPlayer как есть (inert, idle, steps, start, resolve, again, @next, @miss…).
import { ref, computed, watch, nextTick, onBeforeUnmount } from 'vue'
import LessonPlayer from '../courses/components/LessonPlayer.vue'
import { shotsOn, hashOf, peek, cached, shoot, grab, markFailed, didFail, MINI_VER } from './miniCache'
defineOptions({ inheritAttrs: false })
const props = defineProps({ step: { type: Object, required: true }, active: Boolean, pct: { type: Number, default: 0 } })

const sig = computed(() => hashOf(JSON.stringify(props.step, (k, v) => (k === 'id' ? undefined : v)) + '|' + props.pct))
const key = computed(() => `step:${sig.value}:v${MINI_VER}`)

const pl = ref(null), shot = ref(null), sess = ref(null), phase = ref('check'), touched = ref(props.active)          // phase: check (смотрим в кэш) / img / live; touched — экран выбирали (плеер остаётся смонтированным)

// что показывать картинкой (null — живой экран) и нужен ли смонтированный плеер
const imgEntry = computed(() => (props.active || !shotsOn() ? null : touched.value ? sess.value : phase.value === 'img' || phase.value === 'check' ? shot.value : null))          // 11.12.2026: пока смотрим в кэш — остаётся прежняя картинка, а не бежевая заглушка (ключ меняется у всех карточек, когда экран переставляют)
// 11.12.2026: поиск снимка не должен оставлять пустую карточку: если картинки нет и кэш молчит дольше 150 мс (ключ меняется на каждом движении, пока тянут) — показываем живой экран
const slow = ref(false); let slowT = 0
const leaveCheck = () => { clearTimeout(slowT); slowT = 0; slow.value = false }
const showPlayer = computed(() => touched.value || props.active || !shotsOn() || phase.value === 'live' || (phase.value === 'check' && slow.value && !imgEntry.value))

// чужие картинки и видео html-to-image не снимет (CORS / видео) — такие экраны не трогаем
const media = (el) => {
  if (el.querySelector('video, iframe')) return 'видео'
  for (const i of el.querySelectorAll('img')) { const u = i.currentSrc || i.src; if (u && !/^(data|blob):/.test(u) && new URL(u, location.href).origin !== location.origin) return 'картинка с другого домена' }
  return ''
}
const drop = (e) => { if (e) URL.revokeObjectURL(e.url) }

// фото «как сейчас» — после того, как с карточки сняли выделение (или поменялся её ключ, пока она была тронута)
let rt = 0
async function refresh() {
  const k = key.value, n = ++rt
  await new Promise((r) => setTimeout(r, 400))          // ответ / подсветка «верно» устаканились
  const el = pl.value?.$el
  if (n !== rt || props.active || k !== key.value || !el?.isConnected) return
  if (media(el)) return
  const v = await grab(el)
  if (n !== rt || props.active || k !== key.value) { drop(v); return }
  drop(sess.value); sess.value = v
}
watch(() => props.active, (a, was) => {
  if (a) { touched.value = true; rt++; return }          // выбрали: плеер живой, прежнее фото не показываем
  if (was && touched.value && shotsOn()) refresh()
})

watch(key, async (k) => {
  drop(sess.value); sess.value = null
  if (props.active || !shotsOn()) { leaveCheck(); shot.value = null; phase.value = 'live'; return }
  if (touched.value) { leaveCheck(); shot.value = null; phase.value = 'live'; nextTick(refresh); return }          // тронутую карточку не снимаем в кэш (на ней ответы) — только фото «как сейчас»
  phase.value = 'check'
  if (!slowT) slowT = setTimeout(() => { slowT = 0; if (phase.value === 'check') slow.value = true }, 150)
  const hit = peek(k) ?? (await cached(k)); if (k !== key.value) return
  if (hit) { leaveCheck(); shot.value = hit; phase.value = 'img'; return }
  leaveCheck(); shot.value = null; phase.value = 'live'
  if (didFail(k)) return
  await nextTick(); await new Promise((r) => setTimeout(r, 400))          // экран «въезжает» — даём ему устояться
  const el = pl.value?.$el; if (k !== key.value || !el?.isConnected || touched.value) return
  const why = media(el); if (why) { markFailed(k, why); return }
  const v = await shoot(k, el, { ok: () => k === key.value && !touched.value })
  if (k !== key.value) return
  if (v) { shot.value = v; if (!touched.value) phase.value = 'img' }
}, { immediate: true })
onBeforeUnmount(() => { rt++; clearTimeout(slowT); drop(sess.value) })
</script>

<template>
  <img v-if="imgEntry" class="shotimg" :src="imgEntry.url" :style="imgEntry.h ? { height: imgEntry.h + 'px' } : null" alt="" draggable="false" inert />
  <div v-else-if="!showPlayer" class="shotph" />
  <LessonPlayer v-if="showPlayer" ref="pl" v-bind="$attrs" :pct="pct" :style="imgEntry ? { display: 'none' } : null" />
</template>

<style scoped>
/* снимок встаёт на место плеера: тот же размер (его высота запомнена при съёмке), нажатия проходят к карточке под ним */
.shotimg { display: block; flex: 1 1 auto; align-self: stretch; width: 100%; min-height: 0; object-fit: fill; user-select: none; -webkit-user-drag: none; pointer-events: none }
.shotph { flex: 1 1 auto; align-self: stretch }
</style>
