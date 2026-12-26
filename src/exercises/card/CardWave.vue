<script>
const cache = new Map()          // ссылка → высоты столбиков, чтобы не качать файл дважды
</script>

<script setup>
// Звук карточки как голосовое сообщение: кнопка ▶, столбики-эквалайзер (пройденные закрашиваются), время, скорость 1× / 0.75×.
// Высоты — настоящая волна файла; если файл не скачать (чужой домен без CORS), рисуем похожую по ссылке — выглядит так же.
import { computed, onBeforeUnmount, ref, watch } from 'vue'

const props = defineProps({ src: { type: String, required: true } })
const N = 40
const audio = ref(null), playing = ref(false), pos = ref(0), dur = ref(0), slow = ref(false)

/** Похожая на речь волна из ссылки: у одной ссылки всегда одна и та же */
function fake(s) {
  let h = 7; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0
  const a = (h % 628) / 100, b = ((h >> 8) % 628) / 100
  return Array.from({ length: N }, (_, i) => Math.max(.16, Math.min(1, .3 + .7 * Math.abs(Math.sin(i * .5 + a) * .62 + Math.sin(i * 1.35 + b) * .38))))
}
/** Настоящая волна файла: N высот 0…1. Декодируем в OfflineAudioContext — он не трогает звуковое устройство,
 *  а обычный AudioContext во время проигрывания обрывает звук на полуслове (Chrome, Windows). */
async function peaks(buf) {
  const a = await new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(1, 1, 44100).decodeAudioData(buf)
  const ch = a.getChannelData(0), step = Math.floor(ch.length / N) || 1, out = []
  for (let i = 0; i < N; i++) { let m = 0; for (let j = i * step; j < (i + 1) * step && j < ch.length; j += 16) m = Math.max(m, Math.abs(ch[j])); out.push(m) }
  const top = Math.max(...out) || 1
  return out.map((v) => Math.max(.16, v / top))
}

const bars = ref(cache.get(props.src) ?? fake(props.src))
watch(() => props.src, async (u) => {
  pos.value = 0; playing.value = false; bars.value = cache.get(u) ?? fake(u)
  if (cache.has(u)) return
  try {
    const r = await fetch(u); if (!r.ok) throw new Error(r.status)
    const v = await peaks(await r.arrayBuffer())
    cache.set(u, v); if (u === props.src) bars.value = v
  } catch { cache.set(u, bars.value) }          // не вышло — остаются похожие столбики
}, { immediate: true })

// плавный ход: каждый кадр, а не раз в 250 мс, как у timeupdate
let raf = 0
const frame = () => { const el = audio.value; pos.value = el?.duration ? el.currentTime / el.duration : 0; if (playing.value) raf = requestAnimationFrame(frame) }
const onPlay = () => { playing.value = true; cancelAnimationFrame(raf); raf = requestAnimationFrame(frame) }
const onStop = () => { playing.value = false; cancelAnimationFrame(raf) }
const onEnd = () => { onStop(); pos.value = 0 }
onBeforeUnmount(() => { cancelAnimationFrame(raf); audio.value?.pause() })

function toggle() {
  const el = audio.value; if (!el) return
  if (el.paused) { el.playbackRate = slow.value ? .75 : 1; el.play()?.catch(() => {}) } else el.pause()
}
function seek(e) {
  const el = audio.value; if (!el?.duration) return
  const r = e.currentTarget.getBoundingClientRect()
  el.currentTime = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * el.duration; pos.value = el.currentTime / el.duration
}
function speed() { slow.value = !slow.value; if (audio.value) audio.value.playbackRate = slow.value ? .75 : 1 }

const cur = computed(() => Math.floor(pos.value * N))
const mmss = (s) => { s = Math.max(0, Math.round(s || 0)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` }
const time = computed(() => mmss(playing.value ? dur.value * (1 - pos.value) : dur.value))
defineExpose({ toggle })
</script>

<template>
  <div class="cw" @pointerdown.stop @keydown.stop>
    <audio ref="audio" :src="src" preload="auto" @loadedmetadata="dur = $event.target.duration" @play="onPlay" @pause="onStop" @ended="onEnd" />
    <button type="button" class="pp" :aria-label="playing ? 'Пауза' : 'Слушать'" @click="toggle">
      <svg v-if="!playing" viewBox="0 0 24 24"><path d="M8 5.5v13l10.5-6.5z" /></svg>
      <svg v-else viewBox="0 0 24 24"><rect x="7" y="5.5" width="3.6" height="13" rx="1" /><rect x="13.4" y="5.5" width="3.6" height="13" rx="1" /></svg>
    </button>
    <div class="bars" @click="seek"><i v-for="(h, i) in bars" :key="i" :class="{ on: i < cur, eq: playing && i >= cur - 1 && i <= cur + 2 }" :style="{ height: h * 100 + '%', animationDelay: (i % 3) * .08 + 's' }" /></div>
    <span class="t">{{ time }}</span>
    <button type="button" class="sp" aria-label="Скорость" @click="speed">{{ slow ? '0.75×' : '1×' }}</button>
  </div>
</template>

<style scoped>
.cw { display: flex; align-items: center; gap: 10px; width: 100%; max-width: 300px; height: 44px; padding: 0 8px 0 6px; box-sizing: border-box; border-radius: 22px; background: color-mix(in srgb, var(--blue) 12%, transparent) }
.pp { flex: none; display: grid; place-items: center; width: 32px; height: 32px; padding: 0; border: 0; border-radius: 50%; background: var(--blue); color: #fff; cursor: pointer; transition: background-color .15s }
.pp:hover { background: var(--blue-d) }
.pp svg { width: 16px; height: 16px; fill: currentColor }
.bars { flex: 1; height: 28px; display: flex; align-items: center; gap: 2px; cursor: pointer }
.bars i { flex: 1; min-width: 2px; border-radius: 2px; background: color-mix(in srgb, var(--blue) 32%, transparent); transition: background-color .12s }
.bars i.on { background: var(--blue) }
.bars i.eq { animation: eq .45s ease-in-out infinite alternate }
@keyframes eq { from { transform: scaleY(1) } to { transform: scaleY(1.3) } }
.t { flex: none; min-width: 30px; font-size: 12px; font-weight: 800; text-align: right; color: var(--blue-d); font-variant-numeric: tabular-nums }
.sp { flex: none; padding: 2px 6px; border: 0; border-radius: 10px; background: color-mix(in srgb, var(--blue) 14%, transparent); color: var(--blue-d); font: inherit; font-size: 11px; font-weight: 800; cursor: pointer }
@media (prefers-reduced-motion: reduce) { .bars i.eq { animation: none } }
</style>
