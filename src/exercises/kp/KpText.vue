<script setup>
// Эталон под размытием (бывшее «Live · текст под блюром · прямое совпадение»). Эталона ученик не видит: слова проявляются, только когда он их сказал.
// Слова эталона ищем прямо в расшифровке его речи (Transcribe Live, kpNet[id].tr) и открываем слово по совпадению (cover.js, directCover).
// Процент и «не прозвучало» считаются отсюда же и уходят в «Готово» (kpNet[id].res). Сессия экрана открывается здесь (session.js, openSession);
// голос в неё — микрофоном упражнения (Kp.vue → startDictate).
// Размытое слово можно нажать — покажется на 3 с (в процент не идёт). Весь текст эталона сворачивается кнопкой «Эталон» у вопроса.
import { ref, computed, watch, onMounted, onBeforeUnmount, inject, nextTick } from 'vue'
import { apiRequest } from '../../firebase'
import { usePlay } from '../ctx'
import { kpResult } from './check'
import { directCover } from './cover'
import { kpNet, netOf, openSession, txShow as txOpen } from './session'
const props = defineProps({ step: { type: Object, required: true }, done: Boolean, edit: Boolean, idle: Boolean })

// что расслышал Transcribe — по этому тексту открывается эталон
const trN = computed(() => kpNet[props.step.id]?.tr ?? null)          // читаем, не создавая запись (netOf создал бы её посреди отрисовки)
const trTxt = computed(() => { const t = trN.value; return t ? ((t.text || '') + ' ' + (t.interim || '')).trim() : '' })
const tail = (t, n = 260) => { const x = String(t || '').replace(/\s+/g, ' ').trim(); return x.length > n ? '… ' + x.slice(-n) : x }
const trTail = computed(() => tail(trTxt.value))
// в чате подкрашиваем слова речи, по которым открыто слово эталона; показываем хвост ~260 символов
const trM = computed(() => { const m = cov.value.marks ?? []; let n = 0, i = m.length; while (i > 0 && n + m[i - 1].w.length + 1 <= 260) { i--; n += m[i].w.length + 1 } return { cut: i > 0, w: m.slice(i) } })
/** слово → [начало, размытые последние n букв, хвост со знаками препинания] */
function wSplit(w, n) { const L = [...w].map((c, i) => (/[\p{L}\p{N}]/u.test(c) ? i : -1)).filter((i) => i >= 0); if (!L.length) return [w, '', '']; const a = L[Math.max(0, L.length - n)], z = L.at(-1) + 1; const ch = [...w]; return [ch.slice(0, a).join(''), ch.slice(a, z).join(''), ch.slice(z).join('')] }
let dKeep = [], dKeepT = []          // открытое слово назад не закрывается — запоминаем открытые (сбрасывается в resetSay)
let dKeepFor = ''          // для какого упражнения (id + эталон) эти открытые слова: плеер не пересоздаёт экран при переходе дальше, и память прошлого упражнения ложилась по номерам слов на новый эталон
const cov = computed(() => {
  const kf = props.step.id + '\n' + (props.step.ideal || ''); if (kf !== dKeepFor) { dKeep = []; dKeepT = []; dKeepFor = kf }
  const r = directCover(props.step.ideal || '', trTxt.value, dKeep, dKeepT, props.step.lang); dKeep = r.hit.slice(); dKeepT = r.tail.slice(); return r
})
// подсмотреть размытое слово: нажали — видно 3 с, в процент не идёт
const peek = ref(new Set())
function look(k) { if (!window.getSelection()?.isCollapsed) return; const s = new Set(peek.value);          // тянули выделение — это не клик, слово не открываем
   s.add(k); peek.value = s; setTimeout(() => { const t = new Set(peek.value); t.delete(k); peek.value = t }, 3000) }
// итог для «Готово» (LessonPlayer.kpDone): процент и «не прозвучало»
const liveRes = () => { const nn = cov.value.matched ?? 0, pct = cov.value.pct; netOf(props.step.id).res = { pct, missed: [...cov.value.missed], total: nn, ok: nn, note: `Открыто слов эталона: ${nn} из ${cov.value.words.length} · покрыто ${pct}% текста эталона` } }

// свежеоткрытые слова подсвечиваем на ~2 с; итог для «Готово» обновляем по ходу речи
const dNew = ref(new Set()); let dPrev = new Set(), dTm = 0
watch(() => cov.value.hit, (h) => {
  const cur = new Set(h.map((v, i) => (v ? i : -1)).filter((i) => i >= 0)), fresh = [...cur].filter((i) => !dPrev.has(i)); dPrev = cur
  if (fresh.length) { dNew.value = new Set(fresh); clearTimeout(dTm); dTm = setTimeout(() => { dNew.value = new Set() }, 2000) }
  liveRes()
})

// ---------- Карандаш: преподаватель правит эталон прямо в плеере ----------
const p = usePlay(), cr = inject('exCourse', null)
const canFix = computed(() => !!(cr?.canWrite && cr.item && !props.edit && !props.idle && props.done))
const draft = ref(null), saving = ref(false), saveErr = ref('')          // draft === null — не правим
const fix = () => { draft.value = props.step.ideal || ''; saveErr.value = '' }
const cancel = () => { draft.value = null }
watch([() => props.step.id, () => props.done], cancel)          // карандаш только после «Готово»
async function save() {
  const step = props.step, text = draft.value?.trim()
  if (!text || saving.value) return
  saving.value = true; saveErr.value = ''
  try {
    const url = `/courses/${encodeURIComponent(cr.id)}/items/${encodeURIComponent(cr.item)}/steps/${encodeURIComponent(step.id)}/ideal`
    const r = await apiRequest(url, { method: 'POST', body: JSON.stringify({ ideal: text }) })
    if (!r.ok) throw new Error(String(r.status))
    step.ideal = (await r.json()).ideal
    if (step !== props.step) return
    draft.value = null
    await nextTick()
    if (trTxt.value) { liveRes(); if (props.done && p?.st.kp) { p.st.kp = kpResult(step); p.st.res = p.st.kp.ok } }          // итог после «Готово» — по новому эталону
  } catch (e) { saveErr.value = `Не сохранилось (${e.message}). Попробуйте ещё раз` } finally { saving.value = false }
}

// ---------- Копировать всё надиктованное: в чате виден только хвост, в буфер идёт весь текст; получилось — на 1,5 с галочка ----------
const copied = ref(false); let copyTm = 0
async function copySaid() {
  const t = trTxt.value; if (!t) return
  try { await navigator.clipboard.writeText(t) } catch {          // нет доступа к буферу (http, встроенное окно) — по-старому, через скрытое поле
    const a = document.createElement('textarea'); a.value = t; a.readOnly = true; a.style.cssText = 'position:fixed;top:0;opacity:0'
    document.body.appendChild(a); a.select(); const ok = document.execCommand('copy'); a.remove(); if (!ok) return
  }
  copied.value = true; clearTimeout(copyTm); copyTm = setTimeout(() => { copied.value = false }, 1500)
}

// ---------- Сессия: одна на экран — session.js (openSession). Голос — микрофоном упражнения (Kp.vue → startDictate) ----------
let lv = null
function resetSay() { dKeep = []; dKeepT = []; dPrev = new Set(); dNew.value = new Set() }
function startSession() {
  lv?.stop(); resetSay()
  const id = props.step.id
  try { lv = openSession({ id, lang: props.step.lang || 'pl-PL' }) } catch (e) { netOf(id).cover = { st: 'err', txt: String(e.message || e) }; return }
  liveRes()
}
watch(() => props.idle, (v) => { if (!v && !props.edit && !lv) startSession() })          // экран выбрали на холсте — сессия открывается
watch(() => props.done, (d) => {
  if (d) return          // «Готово» нажато: итог — в kpNet[id].res
  resetSay(); netOf(props.step.id).cover = { st: 'off', txt: 'ждёт речь' }; if (!props.idle && !props.edit) startSession()          // экран открыт заново (повтор вопроса) — новая сессия
})
onMounted(() => { if (!props.idle && !props.edit) { netOf(props.step.id); startSession() } })
onBeforeUnmount(() => { clearTimeout(dTm); clearTimeout(copyTm); lv?.stop() })
</script>

<template>
  <div class="kptx" :class="{ idle }" @pointerdown.stop>
    <!-- эталон под размытием: открыто — сказано, новое — только что открылось, размыто — не сказано; после «Готово» несказанное — красным -->
    <section v-if="draft !== null" class="kbtx kbfx" @keydown.stop @keydown.esc="cancel">
      <textarea v-model="draft" rows="6" aria-label="Эталон" @keydown.ctrl.enter="save" @keydown.meta.enter="save" />
      <p v-if="saveErr" role="alert">{{ saveErr }}</p>
      <div><button type="button" :disabled="saving" @click="cancel">Отмена</button><button type="button" class="ok" :disabled="saving || !draft.trim()" @click="save">{{ saving ? 'Сохраняю…' : 'Сохранить' }}</button></div>
    </section>
    <section v-else-if="txOpen || idle || edit" class="kbtx" :class="{ fx: canFix }">
      <button v-if="canFix" type="button" class="kbpen" title="Исправить эталон" aria-label="Исправить эталон" @click="fix"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l1-4L16 5l3 3L8 19zM14 7l3 3" /></svg></button>
      <p class="kbtxq" data-pick @mousedown.stop @selectstart.stop @dragstart.stop><template v-for="(x, j) in cov.words" :key="j"><span :class="[cov.hit[j] ? (dNew.has(j) ? 'nw' : 'on') : done ? 'ms' : peek.has('t' + j) ? 'pk' : 'hd']" @click="!cov.hit[j] && !done && look('t' + j)" :data-word="cov.hit[j] || done ? '' : null"><template v-if="cov.hit[j] && cov.tail?.[j]">{{ wSplit(x.w, cov.tail[j])[0] }}<i class="bt" :class="{ pk: done || peek.has('e' + j) }" title="Нажмите — окончание покажется на 3 с (в процент не идёт). Скажите слово целиком — откроется насовсем" @click.stop="!done && look('e' + j)">{{ wSplit(x.w, cov.tail[j])[1] }}</i>{{ wSplit(x.w, cov.tail[j])[2] }}</template><template v-else>{{ x.w }}</template></span>{{ x.g ? '' : ' ' }}</template></p>
    </section>
    <!-- что расслышал Transcribe — по этому тексту открывается текст выше -->
    <section v-if="!edit && !idle" class="kbhr" :class="{ cp: trTxt }" aria-live="polite">
      <button v-if="trTxt" type="button" class="kbcp" :class="{ ok: copied }" :title="copied ? 'Скопировано' : 'Скопировать всё надиктованное'" :aria-label="copied ? 'Скопировано' : 'Скопировать всё надиктованное'" @click="copySaid"><svg viewBox="0 0 24 24" aria-hidden="true"><path v-if="copied" d="M5 12.5l4.5 4.5L19 7.5" /><template v-else><rect x="9" y="9" width="11" height="11" rx="2.5" /><path d="M15 5.5V5a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h.5" /></template></svg></button>
      <div class="kbhl" :title="trTxt"><span :class="{ em: !trTail }"><template v-if="trM.w.length"><template v-if="trM.cut">… </template><template v-for="(m, k) in trM.w" :key="k"><mark v-if="m.on" class="kbhm t">{{ m.w }}</mark><span v-else :class="{ kbhe: m.echo }">{{ m.w }}</span>{{ m.g ? '' : ' ' }}</template></template><template v-else>{{ trN?.st === 'err' ? 'Transcribe не работает: ' + trN.err : 'Пока тишина' }}</template></span></div>
    </section>
  </div>
</template>

<style scoped>
.kbtx.fx { position: relative; padding-right: 48px }
.kbpen { position: absolute; top: 8px; right: 8px; width: 32px; height: 32px; padding: 7px; border: 0; border-radius: 8px; background: #f5ddb8; color: #6b3f1d; cursor: pointer }
.kbpen svg { width: 100%; height: 100%; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linejoin: round }
.kbfx textarea { box-sizing: border-box; width: 100%; resize: vertical; font: 18px/1.5 'PT Serif', Georgia, serif; color: #351a05; background: #fff; border: 1px solid #d9b98a; border-radius: 8px; padding: 10px }
.kbfx div { display: flex; justify-content: flex-end; gap: 8px; margin-top: 8px }
.kbfx div button { font: inherit; padding: 8px 14px; border: 0; border-radius: 8px; background: #f5ddb8; color: #351a05; cursor: pointer }
.kbfx div button.ok { background: #7a4424; color: #fff }
.kbfx button:disabled { opacity: .5 }
.kbfx p { color: #b3261e; margin: 6px 0 0 }
/* фон страницы домашки (#ffeccf), текст — тёмно-коричневый, акцент — оранжевый (tools/lib/kp-json.py → style.colors); невыбранный экран (idle) — подвал тоже коричневый */
:global(.lp:has(.kptx:not(.idle))), :global(.lp:has(.kptx:not(.idle)) .body), :global(.lp:has(.kptx:not(.idle)) .foot:not(.good):not(.bad)) { background: #ffeccf !important }
:global(.lp:has(.kptx.idle) .foot:not(.good):not(.bad)) { background: #ffeccf !important }
/* на компьютере экран шире, на телефоне — по окну */
:global(.lp:not(.embedded):not(.single) .body:has(.kptx:not(.idle))) { max-width: 960px }
/* нижняя панель (микрофон, «Готово», статус) — той же ширины, что окно и список, а не шире */
@media (min-width: 561px) { :global(.lp:has(.kptx) .kpt), :global(.lp:has(.kptx) .kcst) { max-width: 916px; margin-left: auto !important; margin-right: auto !important } }
:global(.lp:has(.kptx) .fb) { min-width: 0; grid-template-columns: minmax(0, 1fr) }          /* на телефоне подвал уезжал за правый край (auto-поля в сетке) — ширина подвала только на компьютере */
/* подвал компактнее — без линии сверху (сообщения обрываются прямо у белой карточки с микрофоном), меньше отступы и до края экрана */
:global(.lp:has(.kptx) .foot:not(.good):not(.bad)) { border-top: 0; padding-top: 0 }
:global(.lp:has(.kptx) .foot) { padding-bottom: 0 !important }          /* 13.12.2026: снизу подвала отступа нет совсем, в любом состоянии (!important — на общий .foot плеера, где 18px) */
:global(.lp:has(.kptx) .kpt) { padding: 8px 10px }
:global(.lp:has(.kptx) .kptt), :global(.lp:has(.kptx) .kpdone) { min-height: 42px }
:global(.lp:has(.kptx) .kcst) { margin-top: 0; min-height: 24px; gap: 0 14px }
/* строка статуса — как строка состояния VS Code: тонкая (24px), текст 13px */
:global(.lp:has(.kptx) .kcst :is(.knt, .kntbtn, .knts, .kntlg)) { font-size: 13px }
/* зазор вопрос → эталон = 10px, как эталон → ответ: между детьми .body уже gap 14px (на компьютере 18px, ниже), поэтому отступ отрицательный */
.kptx { position: relative; margin: -4px 0 10px }
@media (min-width: 900px) { :global(.lp:not(.embedded):not(.single)) .kptx { margin-top: -8px } }
.kbtx { margin: 0 0 10px; padding: 16px 20px 18px; border-radius: 20px; background: #fff6e8; border: 1px solid #f1dcbc; display: flex; flex-direction: column; gap: 12px }
.kbtxq { margin: 0; font-family: 'PT Serif', Georgia, serif; font-size: 19px; line-height: 1.75; color: #351a05; user-select: text; -webkit-user-select: text; cursor: text }
/* выделение должно работать, даже если внешняя оболочка (плеер, холст редактора) запретила его на всём окне */
.kptx .kbtxq, .kptx .kbtxq * { user-select: text !important; -webkit-user-select: text !important }
.kbtxq ::selection { background: #f5c46b; color: #351a05 }          /* выделение слов эталона */
/* слова эталона: размыто — не сказано, открыто — сказано */
.kbtxq .kbtxq .bt { font-style: normal; color: #c9a77c; filter: blur(4px); cursor: pointer } .kbtxq .bt.pk { filter: none; color: #7b4224; background: #fff3dc; border-radius: 3px } .kbtxq .hd { color: #c9a77c; filter: blur(5px) } .kbtxq .nw { background: #fde3b4; box-shadow: 0 2px 0 #cd8a30; border-radius: 3px; transition: background 1s }
.kbtxq .ms { color: #b3261e; opacity: .8; text-decoration: underline dashed rgba(179, 38, 30, .45); text-underline-offset: 4px }
.kbtxq .pk { background: #fff3dc; border-radius: 4px; box-shadow: 0 0 0 1px #e9c99c; color: #7b4224 } .kbtxq .hd { cursor: pointer }
@media (max-width: 560px) { .kbtx { padding: 12px 14px } .kbtxq { font-size: 16px } }
/* то же в карточке редактора: ширина — по карточке (390), а не по окну браузера */
@container lpc (max-width: 560px) { .kbtx { padding: 12px 14px } .kbtxq { font-size: 16px } }
/* расшифровка Transcribe */
.kbhr { display: flex; flex-direction: column; margin: 0 0 10px; padding: 4px 16px; border-radius: 16px; background: #fff6e8; border: 1px solid #f1dcbc }
.kbhr { position: relative } .kbhr.cp .kbhl { padding-right: 28px }          /* место под кнопку — текст под неё не заезжает */
.kbcp { position: absolute; top: 6px; right: 6px; display: grid; place-items: center; width: 32px; height: 32px; padding: 0; border: 0; border-radius: 10px; background: #f2dab5; color: #7b4224; cursor: pointer }
.kbcp:hover { background: #ebcd9f } .kbcp.ok, .kbcp.ok:hover { background: #d7ffb8; color: #2e8b00 }
.kbcp svg { width: 17px; height: 17px; fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round }
.kbhr .kbhe { opacity: .45 }          /* эхо (повтор уже сказанного) — в банке не участвует */
.kbhr .kbhm { color: #351a05; border-radius: 3px; padding: 0 2px; font-weight: 700 } .kbhm.t { background: #fde68a }
.kbhl { display: grid; grid-template-columns: minmax(0, 1fr); align-items: center; padding: 9px 0; font-size: 15px; font-weight: 600; color: #5c4632; line-height: 1.4; word-break: break-word }
.kbhl + .kbhl { border-top: 1px solid #f1dcbc }
.kbhl .em { color: #b9a58d; font-weight: 500 }
</style>
