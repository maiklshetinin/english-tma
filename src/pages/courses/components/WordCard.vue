<script setup>
// Карточка добавления слова в словарь: слово уже подставлено, перевод вписывает ученик.
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { review } from '../../review/store'
import { keyOf, kindOf } from '../../review/utils'

const props = defineProps({ word: { type: Object, required: true } })          // { text }
const emit = defineEmits(['close', 'add'])

const old = review.items[keyOf(props.word.text)]          // уже в словаре — подставляем сохранённое
const text = ref(props.word.text), tr = ref(old?.tr ?? ''), kind = ref(old?.kind ?? kindOf(props.word.text))
const added = ref(false), trEl = ref(null)
const exists = computed(() => !!review.items[keyOf(text.value)])

let timer = 0
function add() {
  if (!text.value.trim() || added.value) return
  emit('add', { text: text.value.trim(), tr: tr.value.trim(), kind: kind.value })
  added.value = true; timer = setTimeout(() => emit('close'), 700)
}
const onKey = (e) => { if (e.key === 'Escape') emit('close') }
onMounted(() => { addEventListener('keydown', onKey); trEl.value?.focus() })
onUnmounted(() => { removeEventListener('keydown', onKey); clearTimeout(timer) })
</script>

<template>
  <div class="wcov" @click.self="emit('close')">
    <div class="wc" role="dialog" aria-label="Добавить в словарь">
      <button type="button" class="wcx" aria-label="Закрыть" @click="emit('close')">✕</button>
      <div class="wcr" role="group" aria-label="Куда добавить">
        <button type="button" class="wcs" :class="{ on: kind === 'word' }" :aria-pressed="kind === 'word'" @click="kind = 'word'">Слово</button>
        <button type="button" class="wcs" :class="{ on: kind === 'phrase' }" :aria-pressed="kind === 'phrase'" @click="kind = 'phrase'">Фраза</button>
      </div>
      <input v-model="text" maxlength="200" aria-label="Слово или фраза" />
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
