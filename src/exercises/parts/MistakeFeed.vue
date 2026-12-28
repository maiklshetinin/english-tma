<script setup>
// Ошибки по ходу речи — как уведомления в телефоне: появляются сразу открытыми, новые сверху; можно свернуть, закрыть
// по одной (✕ или смахнуть) или все. Закрытая ошибка остаётся в итоговом отчёте.
import { ref } from 'vue'
const props = defineProps({ items: { type: Array, required: true }, ui: { type: Object, required: true } })
const drag = ref(null)          // { id, x, dx }
const close = (id) => { props.ui.closed[id] = true }
const closeAll = () => { for (const m of props.items) close(m.id) }
function down(e, m) { if (e.target.closest('button')) return; e.currentTarget.setPointerCapture?.(e.pointerId); drag.value = { id: m.id, x: e.clientX, dx: 0 } }
function move(e) { if (drag.value) drag.value.dx = e.clientX - drag.value.x }
function up() { const d = drag.value; drag.value = null; if (d && Math.abs(d.dx) > 90) close(d.id) }
const cancel = () => { drag.value = null }
const shift = (m) => (drag.value?.id === m.id ? { transform: `translateX(${drag.value.dx}px)`, opacity: Math.max(0.3, 1 - Math.abs(drag.value.dx) / 240) } : null)
</script>

<template>
  <div v-if="items.length" class="mf" @pointerdown.stop>
    <div class="mfh">
      <b>Ошибки · {{ items.length }}</b>
      <button type="button" class="mff" :aria-expanded="!ui.folded" @click="ui.folded = !ui.folded">{{ ui.folded ? 'Открыть' : 'Свернуть' }}</button>
      <button type="button" class="mfa" @click="closeAll">Закрыть все</button>
    </div>
    <TransitionGroup v-if="!ui.folded" tag="div" name="mf" class="mfl" @wheel.stop>
      <div v-for="m in items" :key="m.id" class="mfc" :style="shift(m)" @pointerdown="down($event, m)" @pointermove="move" @pointerup="up" @pointercancel="cancel">
        <div class="mft"><span class="q">{{ m.quote }}</span> → <span class="fx">{{ m.fix }}</span><small>{{ m.why }} · проверка #{{ m.n }}</small></div>
        <button type="button" class="mfx" aria-label="Закрыть уведомление" @click="close(m.id)">✕</button>
      </div>
    </TransitionGroup>
  </div>
</template>

<style scoped>
.mf { display: grid; gap: 6px; min-width: 0; text-align: left; font-family: var(--font); font-style: normal }
.mfh { display: flex; align-items: center; gap: 6px; font-size: 12px }
.mfh b { margin-right: auto; color: var(--hint) }
.mfh button { min-height: 32px; padding: 0 12px; border: 1px solid var(--border); border-radius: 16px; background: var(--card); color: var(--text); font: inherit; font-size: 12px; font-weight: 800; cursor: pointer }
.mfl { display: grid; gap: 6px; max-height: min(30vh, 260px); overflow: hidden auto; overscroll-behavior: contain }
.mfc { display: flex; align-items: center; gap: 8px; padding: 8px 6px 8px 12px; border: 1px solid var(--border); border-radius: 14px; background: var(--card); touch-action: pan-y; user-select: none }
.mft { flex: 1; min-width: 0; font-size: 13.5px; font-weight: 700; line-height: 1.4; overflow-wrap: anywhere }
.mft small { display: block; font-size: 12px; font-weight: 600; color: var(--hint) }
.q { color: #b3261e; text-decoration: line-through } .fx { color: #1f7a4f; font-weight: 800 }
.mfx { flex: none; width: 36px; height: 36px; border: 0; border-radius: 10px; background: var(--surface); color: var(--text); font: inherit; cursor: pointer }
.mf-enter-active { transition: transform .25s, opacity .25s } .mf-enter-from { transform: translateY(16px); opacity: 0 }
</style>
