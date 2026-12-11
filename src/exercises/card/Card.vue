<script setup>
// «Карточка слова». Один шаблон и для ученика, и для правки (p.edit). «Показать перевод», четыре оценки и FSRS — в плеере.
import ExHead from '../parts/ExHead.vue'
import ExMedia from '../parts/ExMedia.vue'
import ExAudio from '../parts/ExAudio.vue'
import ExText from '../parts/ExText.vue'
import { usePlay } from '../ctx'
import J from './card.json'

defineProps({ step: { type: Object, required: true }, part: { type: String, default: 'body' } })
const p = usePlay()
</script>

<template>
  <template v-if="part === 'body'">
    <ExHead :step="step" :def="J.head" />
    <div class="wcd">
      <ExMedia v-if="p.edit || step.image" :step="step" :kinds="['image']" :audio="true" ph="Фото" />
      <ExAudio v-else-if="step.audio" :step="step" at="plain" />
      <ExText v-model="step.word" tag="b" ph="слово или фраза" />
      <ExText v-if="p.edit || p.st.done" v-model="step.tr" tag="span" ph="перевод" />
    </div>
  </template>
</template>

<style scoped>
.wcd { width: 100%; max-width: 380px; align-self: center; display: grid; justify-items: center; gap: 14px; text-align: center; overflow-wrap: anywhere }
.wcd > b { font-size: 30px }
.wcd > span { font-size: 22px; color: var(--hint) }
</style>
