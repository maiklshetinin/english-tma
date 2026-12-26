<script setup>
// Мини-редактор эталона: текст виден сразу оформленным; выделили — над выделением меню. Наружу (v-model) — та же разметка, что и раньше.
import { ref, onMounted, onBeforeUnmount } from 'vue'
import { COLORS, parse, serialize, runs } from './rich'
const props = defineProps({ modelValue: { type: String, default: '' } })
const emit = defineEmits(['update:modelValue'])
const box = ref(null), wrap = ref(null), menu = ref(null)          // menu — где показать: { x, y }
// цвета меню: имя из набора или свой #rrggbb; «green» в меню нет, но старый зелёный текст читается
const MENU = { orange: 'Оранжевый', '#7b4224': 'Коричневый', red: 'Красный', blue: 'Голубой', '#5e17eb': 'Фиолетовый', '#cb6ce6': 'Сиреневый' }
const BYCOLOR = Object.fromEntries(Object.entries(COLORS).map(([n, h]) => [h, n]))
const BASE = '#351a05'
/** любой цвет из поля → '' (обычный), имя из набора или свой #rrggbb */
function colorName(v) {
  const m = /^rgba?\((\d+), *(\d+), *(\d+)/.exec(v), h = m ? '#' + m.slice(1, 4).map((n) => (+n).toString(16).padStart(2, '0')).join('') : v
  return h === BASE || !/^#[0-9a-f]{6}$/.test(h) ? '' : BYCOLOR[h] || h
}
const picker = ref(null), canDrop = 'EyeDropper' in window
let kept = null          // выделение: пипетка и палитра его сбивают
const keep = () => { kept = window.getSelection().getRangeAt(0).cloneRange() }
function paint(hex) { if (!kept) return; box.value.focus(); const s = window.getSelection(); s.removeAllRanges(); s.addRange(kept); cmd('foreColor', hex) }
async function drop() { keep(); try { paint((await new window.EyeDropper().open()).sRGBHex) } catch { /* отменили клавишей Esc */ } }
function palette() { keep(); picker.value.click() }
const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

function toHtml(src) {
  const lines = [[]]
  for (const x of parse(src)) x.ch === '\n' ? lines.push([]) : lines.at(-1).push(x)
  return lines.map((L) => '<div>' + (runs(L).map((r) => {
    const f = L.length ? r.cls.split(' ') : []
    let h = esc(r.t)
    if (f.includes('fi')) h = `<i>${h}</i>`
    if (f.includes('fu')) h = `<u>${h}</u>`
    if (f.includes('fb')) h = `<b>${h}</b>`
    const c = r.x.c
    return c ? `<font color="${COLORS[c] || c}">${h}</font>` : h
  }).join('') || '<br>') + '</div>').join('')
}

function read() {
  const out = []
  const nl = () => out.push({ ch: '\n' })
  let started = false
  const walk = (node, st) => {
    if (node.nodeType === 3) {
      // Shift+Enter в поле с pre-wrap — это «\n» в тексте; последний «\n» в блоке браузер ставит только для курсора
      const t = node.nextSibling ? node.data : node.data.replace(/\n$/, '')
      for (const ch of t.replace(/\u00a0/g, ' ')) out.push(ch === '\n' ? { ch } : { ch, ...st }); if (node.data) started = true; return }
    if (node.nodeType !== 1) return
    const tag = node.tagName, s = { ...st }, css = node.style
    if (tag === 'BR') { if (node.nextSibling) { nl(); started = true } return }
    if (tag === 'DIV' || tag === 'P') { if (started) nl(); started = true }
    if (tag === 'B' || tag === 'STRONG') s.b = true
    if (tag === 'I' || tag === 'EM') s.i = true
    if (tag === 'U' || /underline/.test(css.textDecoration + css.textDecorationLine)) s.u = true
    if (css.fontWeight) s.b = css.fontWeight === 'bold' || +css.fontWeight >= 600
    if (css.fontStyle) s.i = css.fontStyle === 'italic'
    const color = (css.color || node.getAttribute('color') || '').toLowerCase()
    if (color) s.c = colorName(color)
    node.childNodes.forEach((n) => walk(n, s))
  }
  box.value.childNodes.forEach((n) => walk(n, { b: false, i: false, u: false, c: '' }))
  return serialize(out)
}
const sync = () => emit('update:modelValue', read())

function place() {
  const s = window.getSelection()
  if (!box.value || !s?.rangeCount || s.isCollapsed || !box.value.contains(s.anchorNode) || !box.value.contains(s.focusNode)) { menu.value = null; return }
  const r = s.getRangeAt(0).getBoundingClientRect(), w = wrap.value.getBoundingClientRect()
  const half = Math.min(235, w.width / 2)
  menu.value = { x: Math.max(half, Math.min(w.width - half, r.left + r.width / 2 - w.left)), y: r.top - w.top }
}
function cmd(name, val) { box.value.focus(); document.execCommand(name, false, val); sync(); place() }
const color = (c) => cmd('foreColor', c ? COLORS[c] || c : BASE)
function paste(e) { document.execCommand('insertText', false, e.clipboardData.getData('text/plain')) }

onMounted(() => {
  box.value.innerHTML = toHtml(props.modelValue)          // один раз: дальше поле живёт само, чтобы курсор не прыгал
  document.execCommand('styleWithCSS', false, false)
  document.addEventListener('selectionchange', place)
  box.value.focus()
})
onBeforeUnmount(() => document.removeEventListener('selectionchange', place))
</script>

<template>
  <div ref="wrap" class="re">
    <div v-if="menu" class="rem" role="toolbar" aria-label="Оформление" :style="{ left: menu.x + 'px', top: menu.y + 'px' }" @mousedown.prevent @pointerdown.prevent>
      <button type="button" title="Жирный (Ctrl+B)" @click="cmd('bold')"><b>Ж</b></button>
      <button type="button" title="Курсив (Ctrl+I)" @click="cmd('italic')"><i>К</i></button>
      <button type="button" title="Подчеркнуть (Ctrl+U)" @click="cmd('underline')"><u>Ч</u></button>
      <button v-for="(name, c) in MENU" :key="c" type="button" :title="name" :aria-label="name" @click="color(c)"><span :style="{ background: COLORS[c] || c }" /></button>
      <button v-if="canDrop" type="button" title="Пипетка: взять цвет с экрана" aria-label="Пипетка" @click="drop"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l1-4 9-9 3 3-9 9zM13 6l5 5M15 8l3-4 2 2-4 3" /></svg></button>
      <button type="button" title="Свой цвет из палитры" aria-label="Свой цвет из палитры" @click="palette"><span class="any" /></button>
      <button type="button" title="Обычный цвет" @click="color('')"><span class="def" /></button>
      <button type="button" title="Убрать всё оформление" @click="cmd('removeFormat'); color('')">✕</button>
    </div>
    <input ref="picker" type="color" class="pick" tabindex="-1" aria-hidden="true" @change="paint($event.target.value)" />
    <div ref="box" class="reb" contenteditable="true" role="textbox" aria-multiline="true" aria-label="Эталон" @input="sync" @paste.prevent="paste" />
  </div>
</template>

<style scoped>
.re { position: relative }
.reb { min-height: 120px; padding: 10px 12px; background: #fff; border: 1px solid #d9b98a; border-radius: 8px; font: 400 23px/1.6 'Times New Roman', 'PT Serif', Georgia, serif; -webkit-text-stroke: .2px; color: #1c0f05; white-space: pre-wrap; word-break: break-word; cursor: text; user-select: text !important; -webkit-user-select: text !important }
.reb :deep(*) { user-select: text !important; -webkit-user-select: text !important }
.reb :deep(b) { font-weight: 700 }
.rem { position: absolute; z-index: 20; transform: translate(-50%, calc(-100% - 8px)); display: flex; gap: 2px; padding: 4px; border-radius: 10px; background: #351a05; box-shadow: 0 4px 14px rgba(53, 26, 5, .3); width: max-content; max-width: 100%; flex-wrap: wrap; justify-content: center }
.rem button { display: grid; place-items: center; width: 34px; height: 34px; padding: 0; border: 0; border-radius: 6px; background: transparent; color: #fff6e8; font: 17px 'PT Serif', Georgia, serif; cursor: pointer }
.rem button:hover { background: #6b3f1d }
.rem span { width: 18px; height: 18px; border-radius: 50%; border: 2px solid #fff6e8 }
.rem span.def { background: #351a05 }
.rem span.any { background: conic-gradient(#e53935, #fdd835, #43a047, #1e88e5, #8e24aa, #e53935) }
.rem svg { width: 19px; height: 19px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linejoin: round }
.pick { position: absolute; left: 0; top: 0; width: 1px; height: 1px; opacity: 0; pointer-events: none }
/* на телефоне своё меню «копировать» всплывает над выделением — наше показываем под ним */
@media (pointer: coarse) { .rem { transform: translate(-50%, 40px) } }
</style>
