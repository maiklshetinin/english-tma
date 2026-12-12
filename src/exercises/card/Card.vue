<script setup>
// «Карточка слова». Один шаблон и для ученика, и для правки (p.edit). «Показать перевод», четыре оценки и FSRS — в плеере.
import { ref, watch } from 'vue'
import ExHead from '../parts/ExHead.vue'
import ExMedia from '../parts/ExMedia.vue'
import ExAudio from '../parts/ExAudio.vue'
import ExText from '../parts/ExText.vue'
import { usePlay } from '../ctx'
import J from './card.json'

const props = defineProps({ step: { type: Object, required: true }, part: { type: String, default: 'body' } })
const p = usePlay()

// карандашик: те же word и tr правятся на месте, прямо в JSON карточки
const fix = ref(false)
let before
const toggle = () => {
  if (!fix.value) before = { word: props.step.word, tr: props.step.tr }
  else for (const k of ['word', 'tr']) if (!props.step[k]?.trim()) props.step[k] = before[k] // пустое не оставляем
  fix.value = !fix.value
}
watch(() => props.step, () => { fix.value = false; failed.value = '' })

// озвучка: ссылка на звук Google Translate кладётся прямо в audio карточки — ни сервера, ни файлов
const busy = ref(false)
const failed = ref('')
async function voice() {
  const step = props.step, text = step.word.trim()
  const url = 'https://translate.google.com/translate_tts?' + new URLSearchParams({ ie: 'UTF-8', client: 'tw-ob', tl: 'pl', q: text })
  busy.value = true; failed.value = ''
  try {
    if (text.length > 200 || url.length > 500) throw new Error('long')
    await new Audio(url).play() // сразу послушать; не заиграло — ссылку не сохраняем
    step.audio = url
  } catch (e) { failed.value = e?.name === 'NotSupportedError' ? 'Google не отдал звук (ссылку заблокировал или отклонил)' : e?.name === 'NotAllowedError' ? 'браузер не разрешил воспроизведение' : e?.message === 'long' ? 'слишком длинный текст' : String(e?.name || e); console.error('озвучка:', e) } finally { busy.value = false }
}
</script>

<template>
  <template v-if="part === 'body'">
    <ExHead :step="step" :def="J.head" />
    <div class="wcd" :class="{ low: !p.edit }">
      <ExMedia v-if="p.edit || step.image" :step="step" :kinds="['image']" :audio="true" ph="Фото" />
      <ExAudio v-else-if="step.audio" :step="step" at="plain" />
      <template v-if="fix">
        <textarea v-model="step.word" class="in word" rows="1" :aria-label="J.fields.word.label" @keydown.stop />
        <textarea v-model="step.tr" class="in tr" rows="1" :aria-label="J.fields.tr.label" @keydown.stop />
      </template>
      <template v-else>
        <ExText v-model="step.word" tag="b" ph="слово или фраза" />
        <ExText v-if="p.edit || p.st.done" v-model="step.tr" tag="span" ph="перевод" />
      </template>
      <small v-if="failed" role="alert">Не получилось озвучить: {{ failed }}</small>
      <div v-if="!p.edit && p.st.done" class="tools">
        <button v-if="fix" type="button" class="btn" :disabled="busy || !step.word?.trim()" @click="voice">{{ busy ? 'Озвучиваю…' : step.audio ? '🔊 Переозвучить' : '🔊 Озвучить' }}</button>
        <button type="button" class="btn" @click="toggle">{{ fix ? '✓ Готово' : '✏️ Исправить' }}</button>
      </div>
    </div>
  </template>
</template>

<style scoped>
.wcd { width: 100%; max-width: 380px; align-self: center; display: grid; justify-items: center; gap: 14px; text-align: center; overflow-wrap: anywhere }
.wcd > b { font-size: 30px }
.wcd > span { font-size: 22px; color: var(--hint) }
.wcd.low { margin-block: auto; padding-top: 24px }
.in { width: 100%; box-sizing: border-box; field-sizing: content; resize: none; font: inherit; text-align: center; background: transparent; border: 0; border-bottom: 2px dashed #8886; padding: 0 }
.in.word { font-size: 30px; font-weight: 700; color: inherit }
.in.tr { font-size: 22px; color: var(--hint) }
.tools { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px }
.btn { font: inherit; font-size: 15px; color: inherit; background: #8881; border: 0; border-radius: 12px; padding: 10px 16px; cursor: pointer }
.btn:disabled { opacity: .5; cursor: default }
</style>
