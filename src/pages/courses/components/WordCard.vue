<script setup>
// Карточка добавления слова в словарь: из урока слово уже подставлено, перевод вписывает ученик; из Review (word.text пустой) — вписывает и слово.
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { review } from '../../review/store'
import { keyOf, kindOf } from '../../review/utils'

const props = defineProps({ word: { type: Object, required: true } })          // { text }
const emit = defineEmits(['close', 'add'])

const old = review.items[keyOf(props.word.text)]          // уже в словаре — подставляем сохранённое
const text = ref(props.word.text), tr = ref(old?.tr ?? ''), kind = ref(old?.kind ?? kindOf(props.word.text))
const added = ref(false), trEl = ref(null), textEl = ref(null)
const fresh = !props.word.text          // новая запись из Review
let picked = false          // «Слово / Фраза» нажали сами — больше не угадываем
function setKind(k) { kind.value = k; picked = true }
watch(text, (t) => { if (fresh && !picked) kind.value = review.items[keyOf(t)]?.kind ?? kindOf(t) })
const exists = computed(() => !!review.items[keyOf(text.value)])

let timer = 0
function add() {
  if (!text.value.trim() || added.value) return
  emit('add', { text: text.value.trim(), tr: tr.value.trim(), kind: kind.value })
  added.value = true; timer = setTimeout(() => emit('close'), 700)
}
const onKey = (e) => { if (e.key === 'Escape') emit('close') }
// Пустой перевод — из буфера обмена (скопировали перевод в переводчике → открыли карточку → он уже на месте, выделен: Enter — добавить, печать — заменить).
// Браузер может не дать читать буфер (нет разрешения) — тогда поле просто пустое. Если успели напечатать — не трогаем.
async function paste() {
  if (tr.value) return
  try {
    const t = (await navigator.clipboard.readText())?.trim().slice(0, 200)
    if (t && !tr.value && t.toLowerCase() !== text.value.trim().toLowerCase()) { tr.value = t; nextTick(() => trEl.value?.select()) }
  } catch { /* буфер недоступен */ }
}
// у новой записи буфер не читаем: в нём скорее само слово, а не перевод
onMounted(() => { addEventListener('keydown', onKey); if (fresh) textEl.value?.focus(); else { trEl.value?.focus(); paste() } })
onUnmounted(() => { removeEventListener('keydown', onKey); clearTimeout(timer) })
</script>

<template>
  <div class="wcov" @click.self="emit('close')">
    <div class="wc" role="dialog" aria-label="Добавить в словарь">
      <button type="button" class="wcx" aria-label="Закрыть" @click="emit('close')">✕</button>
      <div class="wcr" role="group" aria-label="Куда добавить">
        <button type="button" class="wcs" :class="{ on: kind === 'word' }" :aria-pressed="kind === 'word'" @click="setKind('word')">Слово</button>
        <button type="button" class="wcs" :class="{ on: kind === 'phrase' }" :aria-pressed="kind === 'phrase'" @click="setKind('phrase')">Фраза</button>
      </div>
      <input ref="textEl" v-model="text" maxlength="200" placeholder="Слово или фраза" aria-label="Слово или фраза" @keydown.enter="trEl.focus()" />
      <input ref="trEl" v-model="tr" maxlength="200" placeholder="Перевод" aria-label="Перевод" @keydown.enter="add" />
      <button type="button" class="wcb" :disabled="added || !text.trim()" @click="add">{{ added ? '✓ В словаре' : exists ? 'Сохранить' : 'Добавить' }}</button>
    </div>
  </div>
</template>

<style scoped>
/* сверху экрана: снизу карточку закрыла бы клавиатура телефона */
.wcov { position: fixed; inset: 0; z-index: 1000; display: flex; align-items: flex-start; justify-content: center; padding: calc(48px + env(safe-area-inset-top, 0px)) 12px 12px; background: rgba(0, 0, 0, .3) }
.wc { width: 100%; max-width: 380px; max-height: 100%; overflow-y: auto; display: flex; flex-direction: column; gap: 10px; padding: 14px 18px 18px; border-radius: 18px; background: var(--surface); color: var(--text) }
.wcx { align-self: flex-end; width: 32px; height: 32px; border: 0; background: none; color: var(--hint); cursor: pointer }
.wc input { padding: 11px 12px; border: 1px solid var(--border); border-radius: 10px; background: none; color: inherit; font: inherit; font-size: 16px }
.wcr { display: flex; gap: 8px } .wcr > * { flex: 1 }
.wcb, .wcs { padding: 12px; border-radius: 12px; border: 1px solid var(--border); font-weight: 700; font-size: 15px; cursor: pointer }
.wcb { background: var(--text); border-color: var(--text); color: var(--surface) }
.wcs { background: none; color: inherit }
.wcs.on { border: 2px solid var(--text) }
.wcb:disabled { opacity: .55; cursor: default }
</style>
