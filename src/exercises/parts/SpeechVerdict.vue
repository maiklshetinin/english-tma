<script setup>
// Вердикт по речи — общий для КП и «Разговора»: состояние, уровень, ошибки списком уведомлений и полный отчёт.
import { computed, ref, watch, onBeforeUnmount } from 'vue'
import SpeechReport from './SpeechReport.vue'
import MistakeFeed from './MistakeFeed.vue'
const props = defineProps({ check: { type: Object, required: true }, waiting: { type: String, default: '' }, noFeed: Boolean })          // waiting — подпись, пока не отправляли; noFeed — итоговый футер: без списка ошибок, отчёт — окном поверх экрана (высота футера не меняется)
const rep = computed(() => props.check.rep)
const modal = ref(false)          // окно своё, не check.open: раскрытый в строке ввода отчёт не должен сам всплывать после «Готово»
const shown = computed(() => (props.noFeed ? modal.value : props.check.open))
const toggle = () => { if (props.noFeed) modal.value = !modal.value; else props.check.open = !props.check.open }
const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); modal.value = false } }
watch(modal, (v) => { if (v) window.addEventListener('keydown', onKey, true); else window.removeEventListener('keydown', onKey, true) })
watch(rep, () => { modal.value = false })
onBeforeUnmount(() => window.removeEventListener('keydown', onKey, true))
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
        <button type="button" class="svb" :aria-expanded="shown" @click="toggle">{{ shown && !noFeed ? 'Свернуть' : 'Отчёт' }}</button></template>
    </div>
    <template v-if="rep">
      <Teleport v-if="noFeed" to="body">
        <div v-if="modal" class="svm" @pointerdown.stop @click.self="modal = false" @wheel.stop>
          <div class="svw" role="dialog" aria-modal="true" aria-label="Отчёт о речи">
            <div class="svh"><b>Отчёт о речи</b><button type="button" class="svx" aria-label="Закрыть отчёт" @click="modal = false">✕</button></div>
            <div class="svrep"><SpeechReport :report="rep" :removed="check.ui.removed" bare /></div>
          </div>
        </div>
      </Teleport>
      <div v-else-if="check.open" class="svrep" @wheel.stop><SpeechReport :report="rep" :removed="check.ui.removed" bare /></div>
      <MistakeFeed v-else :items="pending" :ui="check.ui" />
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
.svm { position: fixed; inset: 0; z-index: 1000; display: grid; place-items: center; padding: 12px; background: rgba(0, 0, 0, .45); font-family: var(--font) }
.svw { display: flex; flex-direction: column; gap: 8px; width: min(560px, 100%); max-height: 100%; box-sizing: border-box; padding: 12px; border-radius: 20px; background: var(--bg); color: var(--text); text-align: left }
.svh { display: flex; align-items: center; justify-content: space-between; padding-left: 4px; font-size: 16px }
.svx { width: 40px; height: 40px; border: 0; border-radius: 12px; background: var(--surface); color: var(--text); font: inherit; cursor: pointer }
.svw .svrep { min-height: 0; max-height: none }
</style>
