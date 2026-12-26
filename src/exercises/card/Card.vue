<script setup>
// «Карточка слова». Один шаблон и для ученика, и для правки (p.edit). «Показать перевод», четыре оценки и FSRS — в плеере.
import { computed, nextTick, reactive, ref, watch } from 'vue'
import ExHead from '../parts/ExHead.vue'
import ExMedia from '../parts/ExMedia.vue'
import CardWave from './CardWave.vue'
import ExText from '../parts/ExText.vue'
import { usePlay } from '../ctx'
import J from './card.json'
import TtsDialog from '../../components/TtsDialog.vue'
import { useAuthStore } from '../../stores/auth'
import { review, editWord } from '../../pages/review/store'
import { useCardMedia, online } from '../../composables/useCardMedia'
import { showToast } from '../../composables/useToast'

const props = defineProps({ step: { type: Object, required: true }, part: { type: String, default: 'body' } })
const p = usePlay()

// Правка на месте: те же word и tr, прямо в JSON карточки. ✓ — сохранить в словарь, ✕ и Esc — вернуть как было.
const fix = ref(false)
const wordEl = ref(null)
let before
const start = () => { before = { word: props.step.word, tr: props.step.tr }; fix.value = true; nextTick(() => wordEl.value?.focus()) }
const cancel = () => { props.step.word = before.word; props.step.tr = before.tr; fix.value = false }
function done() {
  for (const k of ['word', 'tr']) if (!props.step[k]?.trim()) props.step[k] = before[k] // пустое не оставляем
  if (props.step.word !== before.word || props.step.tr !== before.tr) editWord(props.step.key, { text: props.step.word, tr: props.step.tr })
  fix.value = false
}

// Правка и звук слова из словаря прямо на карточке повторения. Только преподаватель: файлы грузятся в хранилище.
// Озвучка — окно Gemini (TtsDialog), загрузка — та же, что у карточек колод, в папку d/words.
// Удалили слово из словаря или заменили звук — файл уходит вместе с ним (pages/review/store.ts).
const auth = useAuthStore()
const can = computed(() => auth.role === 'teacher' && !!props.step.key && !!review.items[props.step.key])
const { attach } = useCardMedia(() => ({ id: 'words' }))
const busy = ref('')          // что сейчас грузится: 'tts' (озвучка) или 'up' (свой файл)
const picker = ref(null)
const player = ref(null)
const tts = ref(false)          // открыто окно озвучки
async function setAudio(file, how = 'tts') {
  if (!online) { showToast('Звук сохраняется только при подключении к серверу', null, 'bad'); return false }
  busy.value = how
  try {
    const tmp = reactive({ id: props.step.key })          // attach кладёт файл в хранилище и пишет ссылку в tmp.audio
    if (!(await attach(tmp, 'audio', file))) return false
    editWord(props.step.key, { audio: tmp.audio }); props.step.audio = tmp.audio
    nextTick(() => player.value?.toggle())          // сразу послушать
    return true
  } finally { busy.value = '' }
}
const upload = (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) setAudio(f, 'up') }
const clear = () => { editWord(props.step.key, { audio: '' }); props.step.audio = undefined }
// Слова в повторении по курсу приходят без звука (CourseViewer собирает {key, word, tr}) — берём сохранённый звук из словаря
const fill = () => { const a = review.items[props.step.key]?.audio; if (!props.step.audio && a) props.step.audio = a }
watch(() => props.step, () => { fix.value = false; tts.value = false; fill() }, { immediate: true })

// иконки (24×24, линия)
const IC = {
  pencil: ['M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z', 'm15 5 4 4'],
  check: ['M20 6 9 17l-5-5'],
  x: ['M18 6 6 18', 'm6 6 12 12'],
  voice: ['M11 5 6 9H2v6h4l5 4V5z', 'M15.54 8.46a5 5 0 0 1 0 7.07', 'M19.07 4.93a10 10 0 0 1 0 14.14'],
  up: ['M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4', 'm17 8-5-5-5 5', 'M12 3v12'],
  trash: ['M3 6h18', 'M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6', 'M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2', 'M10 11v6', 'M14 11v6'],
  load: ['M21 12a9 9 0 1 1-6.219-8.56'],
}
</script>

<template>
  <template v-if="part === 'body'">
    <ExHead :step="step" :def="J.head" />
    <div class="wcd" :class="{ low: !p.edit, ed: fix }">
      <!-- как в Telegram: карандаш в углу, в правке — ✕ и ✓. Углы не двигают текст -->
      <div v-if="can && !p.edit && p.st.done" class="bar">
        <template v-if="fix">
          <button type="button" class="ib" title="Отмена" aria-label="Отмена" @click="cancel"><svg viewBox="0 0 24 24"><path v-for="d in IC.x" :key="d" :d="d" /></svg></button>
          <button type="button" class="ib ok" title="Готово" aria-label="Готово" @click="done"><svg viewBox="0 0 24 24"><path v-for="d in IC.check" :key="d" :d="d" /></svg></button>
        </template>
        <button v-else type="button" class="ib" title="Исправить" aria-label="Исправить" @click="start"><svg viewBox="0 0 24 24"><path v-for="d in IC.pencil" :key="d" :d="d" /></svg></button>
      </div>

      <ExMedia v-if="p.edit || step.image" :step="step" :kinds="['image']" :audio="true" ph="Фото" />
      <CardWave v-else-if="step.audio" ref="player" :src="p.src(step.audio, 'audio')" />
      <div v-else-if="!p.edit" class="slot" />          <!-- место под звук есть и у карточки без него: фраза у всех начинается на одной высоте -->

      <!-- @keydown.stop — чтобы горячие клавиши плеера не срабатывали при наборе -->
      <textarea v-if="fix" ref="wordEl" v-model="step.word" class="in word" rows="1" :aria-label="J.fields.word.label" @keydown.stop @keydown.enter.exact.prevent="done" @keydown.esc.stop="cancel" />
      <ExText v-else v-model="step.word" tag="b" ph="слово или фраза" />
      <textarea v-if="fix" v-model="step.tr" class="in tr" rows="1" :aria-label="J.fields.tr.label" @keydown.stop @keydown.enter.exact.prevent="done" @keydown.esc.stop="cancel" />
      <ExText v-else-if="p.edit || p.st.done" v-model="step.tr" tag="span" ph="перевод" />
      <span v-else class="ghost" :data-tr="step.tr" aria-hidden="true" />          <!-- место под перевод ровно по его высоте (он может быть в несколько строк): при «Показать ответ» ничего не прыгает -->

      <!-- звук: место занято всегда, поэтому правка не сдвигает карточку -->
      <div v-if="can && !p.edit" class="dock" :class="{ on: fix }">
        <button type="button" class="ib" :disabled="!!busy || !step.word?.trim()" :title="step.audio ? 'Переозвучить' : 'Озвучить'" :aria-label="step.audio ? 'Переозвучить' : 'Озвучить'" @click="tts = true">
          <svg v-if="busy === 'tts'" class="spin" viewBox="0 0 24 24"><path :d="IC.load[0]" /></svg><svg v-else viewBox="0 0 24 24"><path v-for="d in IC.voice" :key="d" :d="d" /></svg>
        </button>
        <button type="button" class="ib" :disabled="!!busy" title="Загрузить звук" aria-label="Загрузить звук" @click="picker.click()">
          <svg v-if="busy === 'up'" class="spin" viewBox="0 0 24 24"><path :d="IC.load[0]" /></svg><svg v-else viewBox="0 0 24 24"><path v-for="d in IC.up" :key="d" :d="d" /></svg>
        </button>
        <button v-if="step.audio" type="button" class="ib" :disabled="!!busy" title="Убрать звук" aria-label="Убрать звук" @click="clear"><svg viewBox="0 0 24 24"><path v-for="d in IC.trash" :key="d" :d="d" /></svg></button>
        <input ref="picker" type="file" accept="audio/*" hidden @change="upload">
      </div>
    </div>
    <TtsDialog v-if="tts" :text="step.word" what="слово" :has="!!step.audio" @close="tts = false" @save="setAudio" />
  </template>
</template>

<style scoped>
.wcd { position: relative; width: 100%; max-width: 380px; align-self: center; display: grid; justify-items: center; gap: 14px; padding: 30px 20px 14px; border-radius: 24px; text-align: center; overflow-wrap: anywhere; box-shadow: 0 0 0 1.5px transparent; transition: background-color .2s, box-shadow .2s }
.wcd > b { font-size: 30px }
.wcd > span { font-size: 22px; color: var(--hint) }
.wcd.low { margin-bottom: auto; padding-top: 54px }          /* сверху своя строка для карандаша и ✕ ✓; она есть у всех карточек, чтобы звук не менял высоту */
.ghost::after { content: attr(data-tr); visibility: hidden }          /* невидимый перевод: занимает своё место, но в тексте страницы его нет */
/* не по центру, а на постоянном отступе сверху: при центровке звук прыгал от длины фразы. В уменьшенном экране на ветке (.embedded) отступа нет */
:global(.lp:not(.embedded) .wcd.low) { margin-top: min(9vh, 90px) }
/* правка: мягкая голубая подсветка */
.wcd.ed { background: color-mix(in srgb, var(--blue) 10%, transparent); box-shadow: 0 0 0 1.5px color-mix(in srgb, var(--blue) 32%, transparent) }

.slot { height: 44px }
.bar { position: absolute; top: 8px; right: 8px; display: flex; gap: 4px }
.ib { width: 36px; height: 36px; display: grid; place-items: center; padding: 0; border: 0; border-radius: 50%; background: transparent; color: var(--hint); cursor: pointer; transition: background-color .15s, color .15s }
.ib svg { width: 20px; height: 20px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round }
.ib:hover:not(:disabled) { background: color-mix(in srgb, var(--blue) 16%, transparent); color: var(--blue-d) }
.ib:disabled { opacity: .45; cursor: default }
.ib.ok { background: var(--blue); color: #fff }
.ib.ok:hover:not(:disabled) { background: var(--blue-d); color: #fff }

.dock { display: flex; justify-content: center; gap: 10px; min-height: 44px; visibility: hidden; opacity: 0; transition: opacity .2s }
.dock.on { visibility: visible; opacity: 1 }
.dock .ib { width: 44px; height: 44px; background: color-mix(in srgb, var(--blue) 14%, transparent); color: var(--blue-d) }
.dock .ib:hover:not(:disabled) { background: color-mix(in srgb, var(--blue) 26%, transparent) }
.spin { animation: spin .8s linear infinite }
@keyframes spin { to { transform: rotate(360deg) } }

.in { display: block; width: 100%; box-sizing: border-box; field-sizing: content; resize: none; overflow: hidden; margin: 0; padding: 0; border: 0; outline: 0; background: transparent; font: inherit; line-height: inherit; text-align: center; color: inherit; caret-color: var(--blue) }
.in.word { font-size: 30px; font-weight: 700 }
.in.tr { font-size: 22px; color: var(--hint) }
</style>
