<script setup>
// Мини-редактор эталона: текст виден сразу оформленным; сверху постоянная панель оформления. Наружу (v-model) — та же разметка, что и раньше.
import { ref, onMounted } from 'vue'
import { COLORS, parse, serialize, runs } from './rich'
const props = defineProps({ modelValue: { type: String, default: '' } })
const emit = defineEmits(['update:modelValue'])
const box = ref(null), wrap = ref(null)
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
const keep = () => { const s = window.getSelection(); kept = s.rangeCount && box.value.contains(s.anchorNode) ? s.getRangeAt(0).cloneRange() : null }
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

function cmd(name, val) { box.value.focus(); document.execCommand(name, false, val); sync() }
const color = (c) => cmd('foreColor', c ? COLORS[c] || c : BASE)
/** «• » в начале выделенных строк (или строки с курсором); уже стоит у всех — убрать */
function bullet() {
  box.value.focus()
  const sel = window.getSelection()
  if (!sel.rangeCount) return
  if (!box.value.querySelector(':scope > div')) document.execCommand('formatBlock', false, 'div')
  const r = sel.getRangeAt(0), lines = [...box.value.children].filter((d) => d.tagName === 'DIV' && r.intersectsNode(d))
  const has = lines.length && lines.every((d) => d.textContent.startsWith('• '))
  for (const d of lines) {
    const first = document.createTreeWalker(d, NodeFilter.SHOW_TEXT).nextNode()
    if (has) first?.deleteData(0, 2)
    else if (!d.textContent.startsWith('• ')) {
      if (first) first.insertData(0, '• ')
      else d.prepend('• ')
    }
  }
  sync()
}
function paste(e) { document.execCommand('insertText', false, e.clipboardData.getData('text/plain')) }

onMounted(() => {
  box.value.innerHTML = toHtml(props.modelValue)          // один раз: дальше поле живёт само, чтобы курсор не прыгал
  document.execCommand('styleWithCSS', false, false)
  box.value.focus()
})
</script>

<template>
  <div ref="wrap" class="re">
    <div class="rem" role="toolbar" aria-label="Оформление" @mousedown.prevent @pointerdown.prevent>
      <button type="button" title="Жирный (Ctrl+B)" @click="cmd('bold')"><b>Ж</b></button>
      <button type="button" title="Курсив (Ctrl+I)" @click="cmd('italic')"><i>К</i></button>
      <button type="button" title="Подчеркнуть (Ctrl+U)" @click="cmd('underline')"><u>Ч</u></button>
      <i class="sep" />
      <button v-for="(name, c) in MENU" :key="c" type="button" :title="name" :aria-label="name" @click="color(c)"><span :style="{ background: COLORS[c] || c }" /></button>
      <button v-if="canDrop" type="button" title="Пипетка: взять цвет с экрана" aria-label="Пипетка" @click="drop"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l1-4 9-9 3 3-9 9zM13 6l5 5M15 8l3-4 2 2-4 3" /></svg></button>
      <button type="button" title="Свой цвет из палитры" aria-label="Свой цвет из палитры" @click="palette"><span class="any" /></button>
      <button type="button" title="Обычный цвет" @click="color('')"><span class="def" /></button>
      <i class="sep" />
      <button type="button" class="txt" title="Сделать строки списком или убрать список" @click="bullet">• Список</button>
      <button type="button" class="txt" title="Убрать оформление у выделенного" @click="cmd('removeFormat'); color('')">Очистить</button>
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
.rem { position: absolute; left: 0; bottom: calc(100% + 6px); z-index: 20; width: max-content; max-width: 100%; box-sizing: border-box; box-shadow: 0 4px 14px rgba(53, 26, 5, .14); display: flex; flex-wrap: wrap; align-items: center; gap: 2px; padding: 5px 8px; border: 1px solid #e3c79c; border-radius: 10px; background: #fff6e8 }
.rem button { display: grid; place-items: center; min-width: 36px; height: 36px; padding: 0; border: 0; border-radius: 8px; background: transparent; color: #351a05; font: 17px 'PT Serif', Georgia, serif; cursor: pointer }
.rem button.txt { padding: 0 10px; font: 700 13px var(--font, system-ui), sans-serif }
.rem button:hover { background: #f2dab5 }
.rem .sep { width: 1px; height: 22px; margin: 0 6px; background: #e3c79c }
.rem span { width: 18px; height: 18px; border-radius: 50%; box-shadow: 0 0 0 1px rgba(53, 26, 5, .2) }
.rem span.def { background: #351a05 }
.rem span.any { background: conic-gradient(#e53935, #fdd835, #43a047, #1e88e5, #8e24aa, #e53935) }
.rem svg { width: 19px; height: 19px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linejoin: round }
.pick { position: absolute; left: 0; top: 0; width: 1px; height: 1px; opacity: 0; pointer-events: none }
</style>
