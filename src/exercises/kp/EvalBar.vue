<script setup>
import { computed, ref } from 'vue'
import SpeechReport from '../parts/SpeechReport.vue'
import MistakeFeed from '../parts/MistakeFeed.vue'
import { useSpeechSum, newMistakeUi } from '../parts/speechSum'
import { avgLevel } from '../parts/speechLevel'
import { kpEval, STEP } from './speechEval'
const props = defineProps({ id: { type: String, required: true } })
const S = computed(() => kpEval[props.id])
const segs = computed(() => S.value?.segs ?? [])
const avg = computed(() => avgLevel(segs.value.map((g) => g.rep)))
const none = newMistakeUi()
const ui = computed(() => S.value?.ui ?? none)          // общий на оба места, где стоит строка оценки
const { groups, report, pending, newIn } = useSpeechSum(() => segs.value, () => ui.value)
const left = computed(() => Math.max(0, Math.ceil(STEP - (S.value?.speech ?? 0))))
const open = ref(false)
</script>

<template>
  <div class="kev" @pointerdown.stop>
    <div class="kevr">
      <span v-if="!segs.length" class="kevt">{{ left ? `первая оценка через ${left} с речи` : 'оцениваю…' }}</span>
      <span v-for="g in segs" :key="g.n" class="kevt" :class="g.st" :title="g.err">#{{ g.n }} · {{ g.st === 'sent' ? 'отправлено…' : g.st === 'err' ? 'ошибка' : `${g.rep.level}${g.rep.plus ? '+' : ''} · +${newIn(g.n)} ош.` }}</span>
      <b v-if="avg">Среднее ≈ {{ avg }}</b>
      <button v-if="report" type="button" :aria-expanded="open" @click="open = !open">{{ open ? 'Свернуть' : 'Отчёт' }}</button>
    </div>
    <div v-if="open && report" class="kevrep" @wheel.stop><SpeechReport :report="report" :groups="groups" :removed="ui.removed" bare /></div>
    <MistakeFeed v-else :items="pending" :ui="ui" />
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
