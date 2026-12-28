<script setup>
// Вердикт по речи — общий для КП и «Разговора»: состояние, уровень, ошибки списком уведомлений и полный отчёт.
import { computed } from 'vue'
import SpeechReport from './SpeechReport.vue'
import MistakeFeed from './MistakeFeed.vue'
const props = defineProps({ check: { type: Object, required: true }, waiting: { type: String, default: '' }, noFeed: Boolean })          // waiting — подпись, пока не отправляли; noFeed — без списка ошибок (ошибки только в отчёте)
const rep = computed(() => props.check.rep)
const pending = computed(() => (rep.value?.mistakes ?? []).map((m, id) => ({ ...m, id })).filter((m) => !props.check.ui.closed[m.id] && !props.check.ui.removed[m.id]))
</script>

<template>
  <div class="sv">
    <div class="svr">
      <span v-if="check.st === 'idle'" class="svs">{{ waiting }}</span>
      <span v-else-if="check.st === 'short'" class="svs">мало речи для оценки</span>
      <span v-else-if="check.st === 'sent'" class="svs sent">оцениваю…</span>
      <template v-else-if="check.st === 'err'"><span class="svs err">{{ check.err }}</span><button type="button" class="svb" @click="check.retry?.()">Повторить</button></template>
      <template v-else><span class="svs done">{{ rep.level }}{{ rep.plus ? '+' : '' }} · ошибок: {{ rep.mistakes.length }}</span>
        <button type="button" class="svb" :aria-expanded="check.open" @click="check.open = !check.open">{{ check.open ? 'Свернуть' : 'Отчёт' }}</button></template>
    </div>
    <template v-if="rep">
      <div v-if="check.open" class="svrep" @wheel.stop><SpeechReport :report="rep" :removed="check.ui.removed" bare /></div>
      <MistakeFeed v-else-if="!noFeed" :items="pending" :ui="check.ui" />
    </template>
  </div>
</template>

<style scoped>
.sv { display: grid; gap: 6px; min-width: 0; width: 100%; font-family: var(--font); font-style: normal }
.svr { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; font-size: 12px }
.svs { padding: 2px 8px; border-radius: 999px; background: var(--surface); color: var(--hint); font-weight: 700 }
.svs.sent { color: #2557b8 } .svs.done { color: #1f7a4f; font-size: 13px } .svs.err { color: #b3261e }
.svb { margin-left: auto; min-height: 32px; padding: 0 12px; border: 0; border-radius: 10px; background: var(--card); color: #2557b8; font: inherit; font-weight: 800; cursor: pointer }
.svrep { max-height: min(55vh, 520px); overflow-y: auto; overscroll-behavior: contain; text-align: left }
</style>
