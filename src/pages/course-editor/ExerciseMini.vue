<script setup>
// Миниатюра экрана (меню «Exercise», плитки на ветке урока): сам экран ученика — LessonPlayer с шаблоном из src/exercises
// и «рыбой» шаблона (TEMPLATES в utils/lesson.ts), уменьшенный. Точь-в-точь как в уроке: полоска прогресса, экран, подвал с кнопкой.
// Поменяли шаблон или плеер — поменялся и значок (18.11.2026). Нажатия выключены, звук и видео не грузятся.
// size: 'tray' / 'rail' — 124×156, как в меню «Exercise». idle (23.11.2026) — таймеры и анимации шаблона в значке стоят. Не шаблон экрана (например, «Готовый урок») — стопка карточек.
import { computed, ref, watch, nextTick } from 'vue'
import { shotKey, shotsOn, cached, shoot, didFail, DEBUG } from './miniCache'
import LessonPlayer from '../courses/components/LessonPlayer.vue'
import { TEMPLATES, PHONE_W, MINI_W, MINI_H } from '../../utils/lesson'
const props = defineProps({ id: { type: String, required: true }, size: { type: String, default: 'tray' } })
const ALIAS = { spell: 'order', speak: 'sayword' }          // старые id шаблонов
const bid = computed(() => { const b = props.id.replace(/^pg_/, ''); return ALIAS[b] ?? b })
const steps = computed(() => { const t = TEMPLATES.find(x => x.id === bid.value); if (!t) return null; const s = t.make(); if (props.id.startsWith('pg_')) s.bs = 'page'; return [s] })
const resolve = (v, k) => (k === 'image' ? v : '')          // в значке — только картинки
const small = computed(() => props.size === 'tray' || props.size === 'rail')
// плитка в пропорции экрана на ветке: экран верстается шириной PHONE_W, как на холсте, и уменьшается до ширины плитки (внутри рамки 1 px)
const K = (MINI_W - 2) / PHONE_W
const boxStyle = computed(() => (small.value ? { width: MINI_W + 'px', height: MINI_H + 'px' } : null))
const scStyle = computed(() => (small.value ? { width: PHONE_W + 'px', height: (MINI_H - 2) / K + 'px', transform: `scale(${K})` } : null))
// 07.12.2026: снимок значка в IndexedDB (miniCache.js). Есть — рисуем <img> и плеер вообще не монтируем; нет — живой значок, и когда он отрисовался, снимаем его и кладём в кэш.
const root = ref(null), shot = ref(''), st = ref('')          // st — состояние для метки: queue (ждёт очереди) / shoot (снимается) / hit (из кэша) / made (только что снят) / fail
const STT = { queue: 'ждёт очереди на снимок', shoot: 'снимается…', hit: 'снимок из кэша', made: 'снимок только что сделан', fail: 'снять не удалось — значок живой' }
const key = computed(() => shotKey(props.id, props.size))
watch(key, async (k) => {
  shot.value = st.value = ''
  if (!steps.value || !small.value || !shotsOn()) return
  const u = await cached(k); if (k !== key.value) return
  if (u) { shot.value = u.url; st.value = 'hit'; return }
  st.value = 'queue'
  await nextTick(); if (!root.value) return
  const v = await shoot(k, root.value, { start: () => { if (k === key.value) st.value = 'shoot' } }); if (k !== key.value) return
  if (v) { shot.value = v.url; st.value = 'made' } else st.value = didFail(k) ? 'fail' : ''
}, { immediate: true })
</script>

<template>
  <span v-if="steps && shot" class="mini xmt shotbox" :class="size" :style="boxStyle" inert aria-hidden="true"><img :src="shot" alt="" draggable="false" /><i v-if="DEBUG && st" class="dbg" :class="st" :title="STT[st]" /></span>
  <span v-else-if="steps" ref="root" class="mini xmt" :class="size" :style="boxStyle" inert aria-hidden="true">
    <span class="sc" :class="{ big: !small }" :style="scStyle"><LessonPlayer :steps="steps" :resolve="resolve" embedded mini idle :pct="30" /></span>
    <i v-if="DEBUG && st" class="dbg" :class="st" :title="STT[st]" />
  </span>
  <span v-else class="mini" :class="[id, size]" :style="boxStyle"><span class="ms"><i /><i /><i /></span></span>
</template>

<style scoped>
.mini { position: relative; display: flex; flex-direction: column; align-items: center; gap: 5px; width: 150px; height: 104px; box-sizing: border-box; padding: 8px 12px; border: 1px solid #e3e3e3; border-radius: 10px; background: var(--card); transition: transform .15s, box-shadow .15s }
/* размер «как в меню Exercise» (CourseEditor → .tray.inter .mini) */
.mini.tray, .mini.rail { padding: 6px 9px 16px; gap: 4px; overflow: hidden }          /* размер — из MINI_W / MINI_H (boxStyle) */
/* экран — как карточка на ветке урока (460 px), уменьшенный; высотой во весь значок: подвал с кнопкой — внизу, лишнее уходит под него */
.mini.xmt { display: block; padding: 0 !important; overflow: hidden; pointer-events: none; user-select: none }
.sc { position: absolute; left: 0; top: 0; width: 460px; height: calc(154px * 460 / 122); transform: scale(calc(122 / 460)); transform-origin: 0 0 }
.sc.big { height: calc(102px * 460 / 148); transform: scale(calc(148 / 460)) }
/* 04.12.2026: экран в плитке — на всю высоту (как карточка на ветке, .card min-height): подвал с «Продолжить» — прижат к низу, а не сразу под текстом */
.mini.xmt .sc :deep(.lp) { display: flex; flex-direction: column; height: 100% !important; min-height: 100%; border-radius: 0 }
.mini.xmt .sc :deep(.lp > .body) { flex: 1 1 0 !important; min-height: 0; overflow: hidden }
.mini.xmt .sc :deep(.lp > .top), .mini.xmt .sc :deep(.lp > .bkh) { flex: none }
.mini.xmt .sc :deep(.lp > .foot) { flex: none; margin-top: auto }
/* 25.11.2026: подвал в значке — того же цвета, что экран (у «Ответа по смыслу» там своя панель с микрофоном и «Готово»), без белой полосы под ней */
.mini.xmt .sc :deep(.lp .foot:not(.good):not(.bad)) { background: transparent; border-top-color: transparent }
.mini.xmt:has(.lp.book) { background: #fffdf6; border-color: #eadfc4 } .mini.xmt:has(.lp.bkpg) { background: #fff; border-color: #d3d1c7 }
/* снимок: рамка и фон уже на самой картинке (снимали корень значка целиком) */
.mini.shotbox { border: 0; background: none; overflow: visible } .mini.shotbox img { display: block; width: 100%; height: 100%; user-select: none; -webkit-user-drag: none }
/* метка состояния снимка (только при отладке; в сам снимок не попадает — miniCache её фильтрует): точка в углу, при съёмке — крутится */
.dbg { position: absolute; z-index: 5; right: 4px; top: 4px; width: 10px; height: 10px; box-sizing: border-box; border-radius: 50%; border: 2px solid transparent; background: #cfd4dc; pointer-events: none }
.dbg.queue { background: #f5b301 } .dbg.hit { background: #2e8b00 } .dbg.made { background: #1278b0 } .dbg.fail { background: #d92d20 }
.dbg.shoot { width: 16px; height: 16px; right: 2px; top: 2px; background: #fff; border-color: #1278b0 #1278b033 #1278b033 #1278b033; animation: dbgspin .7s linear infinite }
@keyframes dbgspin { to { transform: rotate(360deg) } }
/* «Готовый урок» и прочее — стопка карточек */
.mini .ms { position: relative; width: 120px; height: 90px; transform: scale(.82); transform-origin: top center }
.mini .ms i { position: absolute; display: block; width: 84px; height: 62px; border: 1px solid #e3e3e3; border-radius: 8px; background: var(--card); box-shadow: 0 2px 5px rgba(0, 0, 0, .08) }
.mini .ms i:nth-child(1) { left: 0; top: 0; background: linear-gradient(#fff 20%, #8fb8e8 20% 60%, #fff 60%) } .mini .ms i:nth-child(2) { left: 18px; top: 13px; background: linear-gradient(#fff 35%, #8ff0c8 35% 70%, #fff 70%) } .mini .ms i:nth-child(3) { left: 36px; top: 26px; background: radial-gradient(circle at 50% 40%, #ffc800 12px, #fff 13px) }
.mini.lesson { background: none; border: 0; padding: 4px; overflow: visible }
</style>
