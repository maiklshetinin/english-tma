<script setup>
import { computed } from 'vue'
import SpeechVerdict from '../parts/SpeechVerdict.vue'
import { kpEval } from './speechEval'
const props = defineProps({ id: { type: String, required: true } })
const S = computed(() => kpEval[props.id])
</script>

<template>
  <div class="kev" @pointerdown.stop>
    <SpeechVerdict v-if="S" :check="S.check" waiting="оценю, когда выключите микрофон" />
    <span v-else class="kevt">оценю, когда выключите микрофон</span>
  </div>
</template>

<style scoped>
.kev { display: grid; width: 100%; font-family: var(--font); font-style: normal }
.kevt { justify-self: start; padding: 2px 8px; border-radius: 999px; background: var(--surface); color: var(--hint); font-size: 12px; font-weight: 700 }
</style>
