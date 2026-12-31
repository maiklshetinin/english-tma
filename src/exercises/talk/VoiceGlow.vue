<script setup>
// Голосовое облачко за полем ввода: голубое — говорит ученик, тёплое — Gemini, серое — подключение.
import { ref, onMounted, onBeforeUnmount } from 'vue'
const props = defineProps({ state: String, get: { type: Function, required: true } })   // get() → { mine, theirs }, 0..1
const emit = defineEmits(['phase'])          // 'me' | 'ai' | 'wait' | ''
const cv = ref(null)
const COL = { me: [120, 170, 225], ai: [225, 150, 120], wait: [225, 150, 120], conn: [170, 170, 170], '': [120, 170, 225] }
const calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
let raf = 0, amp = 0, vis = 0, col = [...COL.me], phase = '', heard = false, meAt = 0, aiAt = 0

function blob(g, x, y, rx, ry, a) {
  g.save(); g.translate(x, y); g.scale(rx, ry)
  const c = col.map(Math.round), f = g.createRadialGradient(0, 0, 0, 0, 0, 1)
  for (const [s, k] of [[0, 1], [.25, .82], [.5, .45], [.75, .13], [1, 0]]) f.addColorStop(s, `rgba(${c},${a * k})`)
  g.fillStyle = f; g.beginPath(); g.arc(0, 0, 1, 0, 7); g.fill(); g.restore()
}
function tick(ms) {
  raf = requestAnimationFrame(tick)
  const el = cv.value, live = props.state === 'live', conn = props.state === 'connecting'
  const { mine, theirs } = live ? props.get() : { mine: 0, theirs: 0 }
  if (theirs > .05) { aiAt = ms; heard = false } else if (mine > .08) { meAt = ms; heard = true }
  // паузы между словами не переключают цвет; после реплики ученика тишина = Gemini думает
  const next = !live ? '' : ms - aiAt < 500 && aiAt ? 'ai' : ms - meAt < 900 && meAt ? 'me' : heard && ms - meAt < 6000 ? 'wait' : ''
  if (next !== phase) emit('phase', (phase = next))
  const breath = calm ? .2 : .2 + .06 * Math.sin(ms / 500)
  const v = conn || phase === 'wait' ? breath : phase === 'ai' ? theirs : mine
  amp += (v - amp) * (v > amp ? .3 : .08)          // растёт быстро, оседает плавно
  vis += ((live || conn ? 1 : 0) - vis) * .08      // появляется и гаснет мягко
  col = col.map((x, i) => x + (COL[conn ? 'conn' : phase][i] - x) * .1)
  if (!el) return
  const w = el.clientWidth, h = el.clientHeight, d = window.devicePixelRatio || 1
  if (el.width !== Math.round(w * d) || el.height !== Math.round(h * d)) { el.width = w * d; el.height = h * d }
  const g = el.getContext?.('2d'); if (!g) return
  g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, h)
  if (vis < .01) return
  const m = calm ? 0 : Math.sin(ms / 1100) * w * .025, a = (.12 + .48 * Math.min(1, amp * 1.4)) * vis
  blob(g, w * .34 + m, h, w * (.19 + .17 * amp), 55 + 140 * amp, a)
  blob(g, w * .68 - m, h, w * (.15 + .13 * amp), 40 + 90 * amp, a * .4)
}
onMounted(() => { raf = requestAnimationFrame(tick) })
onBeforeUnmount(() => cancelAnimationFrame(raf))
</script>

<template><canvas ref="cv" class="vg" aria-hidden="true" /></template>

<style scoped>
.vg { position: absolute; left: 0; bottom: 36px; width: 100%; height: 200px; pointer-events: none; z-index: 0; }
</style>
