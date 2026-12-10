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
import { shotsOn, hashOf, peek, cached, shoot, grab, markFailed, didFail, DEBUG, MINI_VER } from './miniCache'
defineOptions({ inheritAttrs: false })
const props = defineProps({ step: { type: Object, required: true }, active: Boolean, pct: { type: Number, default: 0 } })

const sig = computed(() => hashOf(JSON.stringify(props.step, (k, v) => (k === 'id' ? undefined : v)) + '|' + props.pct))
const key = computed(() => `step:${sig.value}:v${MINI_VER}`)

const pl = ref(null), shot = ref(null), sess = ref(null), phase = ref('check'), touched = ref(props.active), st = ref('')          // phase: check (смотрим в кэш) / img / live; touched — экран выбирали (плеер остаётся смонтированным)
const STT = { queue: 'ждёт очереди на снимок', shoot: 'снимается…', hit: 'снимок из кэша', made: 'снимок только что сделан', again: 'обновляю снимок после ответов…', sess: 'снимок «как сейчас» (с ответами) — только в памяти', fail: 'снять не удалось — экран живой', skip: 'с картинками/видео — остаётся живым' }

// что показывать картинкой (null — живой экран) и нужен ли смонтированный плеер
const imgEntry = computed(() => (props.active || !shotsOn() ? null : touched.value ? sess.value : phase.value === 'img' ? shot.value : null))
const showPlayer = computed(() => touched.value || props.active || !shotsOn() || phase.value === 'live')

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
  const k = key.value, n = ++rt; st.value = 'again'
  await new Promise((r) => setTimeout(r, 400))          // ответ / подсветка «верно» устаканились
  const el = pl.value?.$el
  if (n !== rt || props.active || k !== key.value || !el?.isConnected) { if (n === rt) st.value = ''; return }
  const why = media(el); if (why) { st.value = 'skip'; return }
  const v = await grab(el)
  if (n !== rt || props.active || k !== key.value) { drop(v); return }
  drop(sess.value); sess.value = v; st.value = v ? 'sess' : ''
}
watch(() => props.active, (a, was) => {
  if (a) { touched.value = true; rt++; return }          // выбрали: плеер живой, прежнее фото не показываем
  if (was && touched.value && shotsOn()) refresh()
})

watch(key, async (k) => {
  shot.value = null; st.value = ''; drop(sess.value); sess.value = null
  if (props.active || !shotsOn()) { phase.value = 'live'; return }
  if (touched.value) { phase.value = 'live'; nextTick(refresh); return }          // тронутую карточку не снимаем в кэш (на ней ответы) — только фото «как сейчас»
  phase.value = 'check'
  const hit = peek(k) ?? (await cached(k)); if (k !== key.value) return
  if (hit) { shot.value = hit; phase.value = 'img'; st.value = 'hit'; return }
  phase.value = 'live'
  if (didFail(k)) { st.value = 'fail'; return }
  st.value = 'queue'
  await nextTick(); await new Promise((r) => setTimeout(r, 400))          // экран «въезжает» — даём ему устояться
  const el = pl.value?.$el; if (k !== key.value || !el?.isConnected || touched.value) return
  const why = media(el); if (why) { markFailed(k, why); st.value = 'skip'; return }
  const v = await shoot(k, el, { start: () => { if (k === key.value) st.value = 'shoot' }, ok: () => k === key.value && !touched.value })
  if (k !== key.value) return
  if (v) { shot.value = v; st.value = 'made'; if (!touched.value) phase.value = 'img' } else st.value = didFail(k) ? 'fail' : ''
}, { immediate: true })
onBeforeUnmount(() => { rt++; drop(sess.value) })
</script>

<template>
  <img v-if="imgEntry" class="shotimg" :src="imgEntry.url" :style="imgEntry.h ? { height: imgEntry.h + 'px' } : null" alt="" draggable="false" inert />
  <div v-else-if="!showPlayer" class="shotph" />
  <LessonPlayer v-if="showPlayer" ref="pl" v-bind="$attrs" :pct="pct" :style="imgEntry ? { display: 'none' } : null" />
  <i v-if="DEBUG && st && (imgEntry || showPlayer)" class="dbg" :class="st" :title="STT[st]" />
</template>

<style scoped>
/* снимок встаёт на место плеера: тот же размер (его высота запомнена при съёмке), нажатия проходят к карточке под ним */
.shotimg { display: block; flex: 1 1 auto; align-self: stretch; width: 100%; min-height: 0; object-fit: fill; user-select: none; -webkit-user-drag: none; pointer-events: none }
.shotph { flex: 1 1 auto; align-self: stretch }
/* метка состояния (только при отладке; в снимок не попадает — miniCache её фильтрует). Карточка масштабирована (--sc), поэтому крупнее, чем у значка */
.dbg { position: absolute; z-index: 5; right: 14px; top: 14px; width: 22px; height: 22px; box-sizing: border-box; border-radius: 50%; border: 4px solid transparent; background: #cfd4dc; pointer-events: none }
.dbg.queue { background: #f5b301 } .dbg.hit { background: #2e8b00 } .dbg.made { background: #1278b0 } .dbg.sess { background: #0aa5a5 } .dbg.fail { background: #d92d20 } .dbg.skip { background: #8a94a6 }
.dbg.shoot, .dbg.again { width: 34px; height: 34px; right: 8px; top: 8px; background: #fff; border-color: #1278b0 #1278b033 #1278b033 #1278b033; animation: dbgspin .7s linear infinite }
@keyframes dbgspin { to { transform: rotate(360deg) } }
</style>
