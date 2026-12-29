<script setup>
// Путь упражнения «курс › Chapter › урок › kind» — как в строке журнала (LessonLog): тонкие шевроны между частями, kind — тегом на подложке своего цвета.
// Курс и Chapter режутся «…» (Chapter — первым), тег не сжимается. Урок — как в фиолетовом блоке «Повторить сейчас».
import { computed } from 'vue'
import { KINDS } from '../utils/lesson'
import { kindColor } from '../pages/review/utils'

const props = defineProps({ course: { type: String, default: '' }, unit: { type: String, default: '' }, lesson: { type: String, default: '' }, kind: { type: String, default: '' }, full: Boolean })          // full — целиком, с переносом, без всплывающей подписи
const tag = computed(() => props.kind || 'screen')
const name = computed(() => KINDS[props.kind]?.t ?? props.kind)
const tip = computed(() => [props.course, props.unit, props.lesson, name.value].filter(Boolean).join(' › '))
const color = computed(() => kindColor(tag.value))
</script>

<template>
  <small v-if="course || unit || lesson || kind" class="cl" :class="{ full }" :title="full ? null : tip">
    <bdi v-if="course" class="pc">{{ course }}</bdi>
    <svg v-if="course && unit" class="ar" viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3.5L10.5 8L6 12.5" /></svg>
    <bdi v-if="unit" class="pn">{{ unit }}</bdi>
    <svg v-if="(course || unit) && lesson" class="ar" viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3.5L10.5 8L6 12.5" /></svg>
    <bdi v-if="lesson" class="pl">{{ lesson }}</bdi>
    <svg v-if="(course || unit || lesson) && kind" class="ar" viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3.5L10.5 8L6 12.5" /></svg>
    <span v-if="kind" class="kb" :style="{ background: color }" :title="full ? null : name">{{ tag }}</span>
  </small>
</template>

<style scoped>
.cl { display: flex; align-items: center; min-width: 0; font-size: 12px; color: var(--hint); font-weight: 600; white-space: nowrap }
.pc, .pn, .pl { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis }
.pc { max-width: 45% } .pn, .pl { flex-shrink: 2 }          /* курс (pl) не режется первым; режется Chapter */
.full { flex-wrap: wrap; row-gap: 2px; white-space: normal } .full .pc { max-width: none }
.ar, .kb { flex: none }
.kb { display: inline-block; padding: 0 7px; border-radius: 99px; color: #23262d; font-size: 11.5px; font-weight: 800; line-height: 1.55 }
.ar { width: 14px; height: 14px; margin: 0 1px; fill: none; stroke: currentColor; stroke-width: 1.1; stroke-linecap: round; stroke-linejoin: round; opacity: .8 }
</style>
