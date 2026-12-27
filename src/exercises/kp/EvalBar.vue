<script setup>
import { computed, ref } from 'vue'
import SpeechReport from '../parts/SpeechReport.vue'
import { kpEval, avgLevel, STEP } from './speechEval'
const props = defineProps({ id: { type: String, required: true } })
const S = computed(() => kpEval[props.id])
const segs = computed(() => S.value?.segs ?? [])
const avg = computed(() => avgLevel(segs.value.map((g) => g.rep)))
const last = computed(() => [...segs.value].reverse().find((g) => g.rep)?.rep ?? null)
const left = computed(() => Math.max(0, Math.ceil(STEP - (S.value?.speech ?? 0))))
const open = ref(false)
</script>

<template>
  <div class="kev" @pointerdown.stop>
    <div class="kevr">
      <span v-if="!segs.length" class="kevt">{{ left ? `первая оценка через ${left} с речи` : 'оцениваю…' }}</span>
      <span v-for="g in segs" :key="g.n" class="kevt" :class="g.st" :title="g.err">#{{ g.n }} · {{ g.st === 'sent' ? 'отправлено…' : g.st === 'err' ? 'ошибка' : `${g.rep.level}${g.rep.plus ? '+' : ''} · ${g.rep.mistakes.length} ош.` }}</span>
      <b v-if="avg">Среднее ≈ {{ avg }}</b>
      <button v-if="last" type="button" :aria-expanded="open" @click="open = !open">{{ open ? 'Свернуть' : 'Отчёт' }}</button>
    </div>
    <div v-if="open && last" class="kevrep" @wheel.stop><SpeechReport :report="last" bare /></div>
  </div>
</template>

<style scoped>
.kev { display: grid; gap: 6px; width: 100%; font-family: var(--font); font-style: normal }
.kevr { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 6px; font-size: 12px }
.kevt { padding: 2px 8px; border-radius: 999px; background: #f1f1f1; color: #555; font-weight: 700 }
.kevt.done { background: #e8f0fe; color: #2f6fe0 } .kevt.err { background: #fdecea; color: #b3261e }
.kevr b { margin-left: auto } .kevr button { border: 0; background: none; color: #2f6fe0; font: inherit; font-weight: 700; cursor: pointer }
.kevrep { max-height: min(50vh, 480px); overflow-y: auto; overscroll-behavior: contain; text-align: left }
</style>
