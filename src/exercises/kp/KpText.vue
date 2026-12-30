<script setup>
// Эталон под размытием (бывшее «Live · текст под блюром · прямое совпадение»). Эталона ученик не видит: слова проявляются, только когда он их сказал.
// Слова эталона ищем прямо в расшифровке его речи (Transcribe Live, kpNet[id].tr) и открываем слово по совпадению (cover.js, directCover).
// Процент и «не прозвучало» считаются отсюда же и уходят в «Готово» (kpNet[id].res). Сессия экрана открывается здесь (session.js, openSession);
// голос в неё — микрофоном упражнения (Kp.vue → startDictate).
// Размытое слово можно нажать — покажется на 3 с (в процент не идёт). Весь текст эталона сворачивается кнопкой «Эталон» у вопроса.
import { ref, computed, watch, onMounted, onBeforeUnmount, inject, nextTick } from 'vue'
import { apiRequest } from '../../firebase'
import { directCover } from './cover'
import { styledWords, runs, unwrap, kept, KEEP } from './rich'
import RichEdit from './RichEdit.vue'
import { kpNet, netOf, openSession, txShow as txOpen } from './session'
const props = defineProps({ step: { type: Object, required: true }, done: Boolean, edit: Boolean, idle: Boolean })

// что расслышал Transcribe — по этому тексту открывается эталон
const trN = computed(() => kpNet[props.step.id]?.tr ?? null)          // читаем, не создавая запись (netOf создал бы её посреди отрисовки)
const trTxt = computed(() => { const t = trN.value; return t ? ((t.text || '') + ' ' + (t.interim || '')).trim() : '' })
const tail = (t, n = 260) => { const x = String(t || '').replace(/\s+/g, ' ').trim(); return x.length > n ? '… ' + x.slice(-n) : x }
const trTail = computed(() => tail(trTxt.value))
// в чате подкрашиваем слова речи, по которым открыто слово эталона; показываем хвост ~260 символов
const trM = computed(() => { const m = cov.value.marks ?? []; let n = 0, i = m.length; while (i > 0 && n + m[i - 1].w.length + 1 <= 260) { i--; n += m[i].w.length + 1 } return { cut: i > 0, w: m.slice(i) } })
let dKeep = [], dKeepT = []          // открытое слово назад не закрывается — запоминаем открытые (сбрасывается в resetSay)
let dKeepFor = ''          // для какого упражнения (id + эталон) эти открытые слова: плеер не пересоздаёт экран при переходе дальше, и память прошлого упражнения ложилась по номерам слов на новый эталон
const cov = computed(() => {
  const kf = props.step.id + '\n' + (props.step.ideal || ''); if (kf !== dKeepFor) { dKeep = []; dKeepT = []; dKeepFor = kf }
  const r = directCover(props.step.ideal || '', trTxt.value, dKeep, dKeepT, props.step.lang); dKeep = r.hit.slice(); dKeepT = r.tail.slice(); return r
})
// оформление по словам; открытый хвост слова (cov.tail) режем прямо по буквам
const styled = computed(() => styledWords(unwrap(props.step.ideal)))
function parts(j) {
  const chars = styled.value[j]?.chars ?? [...cov.value.words[j].w].map((ch) => ({ ch })), n = cov.value.hit[j] ? cov.value.tail?.[j] || 0 : 0
  const L = chars.map((x, k) => (/[\p{L}\p{N}]/u.test(x.ch) ? k : -1)).filter((k) => k >= 0), a = n ? L[Math.max(0, L.length - n)] : -1, z = n ? L.at(-1) : -1
  return runs(chars, (k) => (k >= a && k <= z && a >= 0 ? 'bt' : ''))
}
// подсмотреть размытое слово: нажали — видно 3 с, в процент не идёт
const peek = ref(new Set())
function look(k) { if (!window.getSelection()?.isCollapsed) return; const s = new Set(peek.value);          // тянули выделение — это не клик, слово не открываем
   s.add(k); peek.value = s; setTimeout(() => { const t = new Set(peek.value); t.delete(k); peek.value = t }, 3000) }
// итог для «Готово» (LessonPlayer.kpDone): процент и «не прозвучало». После «Готово» он заморожен — правка эталона его не меняет
const liveRes = () => { if (props.done) return; const nn = cov.value.matched ?? 0, pct = cov.value.pct; netOf(props.step.id).res = { pct, missed: [...cov.value.missed], total: nn, ok: nn, note: `Покрыто ${pct}% текста` } }

// свежеоткрытые слова подсвечиваем на ~2 с; итог для «Готово» обновляем по ходу речи
const dNew = ref(new Set()); let dPrev = new Set(), dTm = 0
watch(() => cov.value.hit, (h) => {
  const cur = new Set(h.map((v, i) => (v ? i : -1)).filter((i) => i >= 0)), fresh = [...cur].filter((i) => !dPrev.has(i)); dPrev = cur
  if (fresh.length) { dNew.value = new Set(fresh); clearTimeout(dTm); dTm = setTimeout(() => { dNew.value = new Set() }, 2000) }
  liveRes()
})

// ---------- Карандаш: преподаватель правит эталон прямо в плеере ----------
const cr = inject('exCourse', null)
const canFix = computed(() => !!(cr?.canWrite && cr.item && !props.edit && !props.idle))
const draft = ref(null), saving = ref(false), saveErr = ref('')          // draft === null — не правим
const fix = () => { draft.value = unwrap(props.step.ideal); saveErr.value = '' }
const cancel = () => { draft.value = null }
watch(() => props.step.id, cancel)          // карандаш доступен всегда; «Готово» посреди правки её не сбрасывает
watch(() => props.step.ideal, () => nextTick(liveRes))          // поправили эталон до «Готово» — процент и «не прозвучало» по новому тексту
async function save() {
  const step = props.step, body = draft.value?.replace(/^\n+/, '').trimEnd()
  if (!body?.trim() || saving.value) return
  const text = KEEP + body
  saving.value = true; saveErr.value = ''
  try {
    const url = `/courses/${encodeURIComponent(cr.id)}/items/${encodeURIComponent(cr.item)}/steps/${encodeURIComponent(step.id)}/ideal`
    const r = await apiRequest(url, { method: 'POST', body: JSON.stringify({ ideal: text }) })
    if (!r.ok) throw new Error(String(r.status))
    step.ideal = (await r.json()).ideal
    if (step !== props.step) return
    draft.value = null          // итог «Готово» не пересчитываем: процент остаётся тем, что набран по прежнему эталону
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
    <!-- правка карандашом — на том же месте, без белого окна: тот же шрифт и переносы, кнопки справа в последней строке, высота не меняется -->
    <section v-if="draft !== null" class="kbtx fx" @keydown.stop @keydown.esc="cancel">
      <div class="kbfx">
        <RichEdit v-model="draft" @keydown.ctrl.enter.prevent="save" @keydown.meta.enter.prevent="save" />
        <div class="kbfb"><button type="button" :disabled="saving" @click="cancel">Отмена</button><button type="button" class="ok" :disabled="saving || !draft.trim()" @click="save">{{ saving ? 'Сохраняю…' : 'Сохранить' }}</button></div>
      </div>
      <p v-if="saveErr" class="kbfe" role="alert">{{ saveErr }}</p>
    </section>
    <section v-else-if="txOpen || idle || edit" class="kbtx" :class="{ fx: canFix }">
      <p class="kbtxq" data-pick @mousedown.stop @selectstart.stop @dragstart.stop><template v-for="(x, j) in cov.words" :key="j"><br v-for="b in styled[j]?.br || 0" :key="'br' + b"><span v-if="kept(step.ideal) && styled[j]?.sp" class="ksps">{{ ' '.repeat(styled[j].sp) }}</span><span v-for="(r, k) in runs(styled[j]?.pre ?? [])" :key="'p' + k" :class="[r.cls, { hd: !cov.hit[j] && !done && !peek.has('t' + j) }]" :style="r.st">{{ r.t }}</span><span :class="[cov.hit[j] ? (dNew.has(j) ? 'nw' : 'on') : done ? 'ms' : peek.has('t' + j) ? 'pk' : 'hd']" @click="!cov.hit[j] && !done && look('t' + j)" :data-word="cov.hit[j] || done ? '' : null"><template v-for="(r, k) in parts(j)" :key="k"><i v-if="r.cls.includes('bt')" :style="r.st" :class="[r.cls, { pk: done || peek.has('e' + j) }]" title="Нажмите — окончание покажется на 3 с (в процент не идёт). Скажите слово целиком — откроется насовсем" @click.stop="!done && look('e' + j)">{{ r.t }}</i><span v-else :class="r.cls" :style="r.st">{{ r.t }}</span></template></span>{{ x.g ? '' : ' ' }}</template><span v-if="canFix" class="kbslot" /></p>
      <button type="button" v-if="canFix" class="kbpen" title="Исправить эталон" aria-label="Исправить эталон" @click="fix"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l1-4L16 5l3 3L8 19zM14 7l3 3" /></svg></button>
    </section>
    <!-- что расслышал Transcribe — по этому тексту открывается текст выше -->
    <section v-if="!edit && !idle" class="kbhr" :class="{ cp: trTxt }" aria-live="polite">
      <button v-if="trTxt" type="button" class="kbcp" :class="{ ok: copied }" :title="copied ? 'Скопировано' : 'Скопировать всё надиктованное'" :aria-label="copied ? 'Скопировано' : 'Скопировать всё надиктованное'" @click="copySaid"><svg viewBox="0 0 24 24" aria-hidden="true"><path v-if="copied" d="M5 12.5l4.5 4.5L19 7.5" /><template v-else><rect x="9" y="9" width="11" height="11" rx="2.5" /><path d="M15 5.5V5a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h.5" /></template></svg></button>
      <div class="kbhl" :title="trTxt"><span :class="{ em: !trTail }"><template v-if="trM.w.length"><template v-if="trM.cut">… </template><template v-for="(m, k) in trM.w" :key="k"><mark v-if="m.on" class="kbhm t">{{ m.w }}</mark><span v-else :class="{ kbhe: m.echo }">{{ m.w }}</span>{{ m.g ? '' : ' ' }}</template></template><template v-else>{{ trN?.st === 'err' ? 'Transcribe не работает: ' + trN.err : 'Пока тишина' }}</template></span></div>
    </section>
  </div>
</template>

<style scoped>
.ksps { white-space: pre-wrap }          /* двойные пробелы и отступы, набранные руками */
.kbslot { display: inline-block; width: 200px; height: 0; vertical-align: middle; white-space: nowrap; line-height: 0 }          /* место под «Отмена» и «Сохранить» — чтобы при правке текст не переезжал */
.kbtx { position: relative }
/* карандаш — в правом верхнем углу эталона; место под него одинаково при показе и правке, чтобы строки не переезжали */
.fx .kbtxq::before, .fx .kbfx :deep(.reb)::before { content: ''; float: right; width: 34px; height: 30px }
.kbpen { position: absolute; top: 0; right: 0; width: 30px; height: 30px; padding: 6px; border: 0; border-radius: 8px; background: #f5ddb8; color: #6b3f1d; cursor: pointer; opacity: 0; transition: opacity .15s }
.kbtx:hover .kbpen, .kbpen:focus-visible { opacity: 1 }          /* виден только при наведении на эталон */
@media (hover: none) { .kbpen { opacity: .7 } }          /* на телефоне наводить нечем — виден всегда */
.kbpen svg { display: block; width: 100%; height: 100%; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linejoin: round }
.kbfx { position: relative }
.kbfx :deep(.reb) { min-height: 0; margin: 0; padding: 0 9px; border: 0; border-radius: 8px; background: #fff4e0; outline: none; line-height: 1.35 }
.kbfx :deep(.reb > div:last-child)::after { content: ''; display: inline-block; width: 200px; margin-left: 6px }
.kbfb { position: absolute; right: 0; bottom: 1px; display: flex; gap: 8px }
.kbfb button { height: 30px; padding: 0 14px; border: 0; border-radius: 8px; background: #f5ddb8; color: #351a05; font: inherit; font-size: 13px; font-weight: 800; cursor: pointer }
.kbfb button.ok { background: #7a4424; color: #fff }
.kbfb button:disabled { opacity: .5 }
.kbfe { margin: 0; padding: 0 9px; color: #b3261e }
@media (max-width: 560px) { .kbfx :deep(.reb) { font-size: 20px } .kbfb { bottom: 0 } .kbfb button { height: 27px } }
@container lpc (max-width: 560px) { .kbfx :deep(.reb) { font-size: 20px } .kbfb { bottom: 0 } .kbfb button { height: 27px } }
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
:global(.lp:has(.kptx) .foot:not(.good):not(.bad)) { padding-bottom: 0 !important }          /* пока отвечают, снизу подвала отступа нет (!important — на общий .foot плеера, где 18px) */
:global(.lp:has(.kptx) .foot:is(.good, .bad)) { padding-top: 16px !important; padding-bottom: 16px !important }          /* итог: сверху и снизу поровну — «Продолжить» не лежит на краю */
:global(.lp:has(.kptx) .kpt) { padding: 8px 10px }
:global(.lp:has(.kptx) .kptt), :global(.lp:has(.kptx) .kpdone) { min-height: 42px }
:global(.lp:has(.kptx) .kcst) { margin-top: 0; min-height: 24px; gap: 0 14px }
/* строка статуса — как строка состояния VS Code: тонкая (24px), текст 13px */
:global(.lp:has(.kptx) .kcst :is(.knt, .kntbtn, .knts, .kntlg)) { font-size: 13px }
/* зазор вопрос → эталон = 10px, как эталон → ответ: между детьми .body уже gap 14px (на компьютере 18px, ниже), поэтому отступ отрицательный */
.kptx { position: relative; margin: -4px 0 10px }
@media (min-width: 900px) { :global(.lp:not(.embedded):not(.single)) .kptx { margin-top: -8px } }
.kbtx { margin: 0 0 10px; padding: 16px 20px 18px; border-radius: 20px; background: #fff6e8; border: 1px solid #f1dcbc; display: flex; flex-direction: column; gap: 12px }
.kbtxq { margin: 0; font-family: 'Times New Roman', 'PT Serif', Georgia, serif; font-size: 23px; font-weight: 400; -webkit-text-stroke: .2px; line-height: 1.35; color: #1c0f05; user-select: text; -webkit-user-select: text; cursor: text }
/* выделение должно работать, даже если внешняя оболочка (плеер, холст редактора) запретила его на всём окне */
.kptx .kbtxq, .kptx .kbtxq * { user-select: text !important; -webkit-user-select: text !important }
.kbtxq ::selection { background: #f5c46b; color: #351a05 }          /* выделение слов эталона */
/* слова эталона: размыто — не сказано, открыто — сказано */
.kbtxq .bt { font-style: normal; color: #c9a77c; filter: blur(4px); cursor: pointer } .kbtxq .bt.pk { filter: none; color: #1c0f05 } .kbtxq .hd { color: #c9a77c; filter: blur(5px) } .kbtxq .nw { background: #fde3b4; box-shadow: 0 2px 0 #cd8a30; border-radius: 3px; transition: background 1s }
.kbtxq .ms { color: #b3261e; opacity: .8; text-decoration: underline dashed rgba(179, 38, 30, .45); text-underline-offset: 4px }
.kbtxq .pk { color: #1c0f05 } .kbtxq .hd { cursor: pointer }
@media (max-width: 560px) { .kbtx { padding: 12px 14px } .kbtxq { font-size: 20px } }
/* то же в карточке редактора: ширина — по карточке (390), а не по окну браузера */
@container lpc (max-width: 560px) { .kbtx { padding: 12px 14px } .kbtxq { font-size: 20px } }
/* оформление эталона; цвет — только у открытых слов: размытые и «не прозвучало» красятся по состоянию */
.kbtxq .fb { font-weight: 700 } .kbtxq .fi { font-style: italic } .kbtxq .fu { text-decoration: underline; text-underline-offset: 3px }
.kbtxq :is(.on, .nw, .ms, .pk) .c-own, .kbtxq > .c-own { color: var(--c) }
.kbtxq :is(.on, .nw, .ms, .pk) .c-orange, .kbtxq > .c-orange { color: #cd8a30 } .kbtxq :is(.on, .nw, .ms, .pk) .c-red, .kbtxq > .c-red { color: #db153b }
.kbtxq :is(.on, .nw, .ms, .pk) .c-green, .kbtxq > .c-green { color: #2e7d32 } .kbtxq :is(.on, .nw, .ms, .pk) .c-blue, .kbtxq > .c-blue { color: #1fadff }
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
/* эталон без карточки — прямо на фоне (и при правке карандашом) */
.kbtx { background: transparent; border-color: transparent }
.kbtx { margin-top: -14px; padding-top: 0; padding-bottom: 8px }          /* эталон — вплотную под вопросом, как в PDF: гасим gap плеера (18px) вместе с -4px у .kptx */
@media (max-width: 899px) { .kbtx { margin-top: -10px } }          /* на узком экране gap 14px */
/* эталон без боковых полей — текст от края до края подложек; по ширине — только на широком экране */
.kbtx { padding-left: 0; padding-right: 0; border-left: 0; border-right: 0 }
.kbtx .kbtxq { padding: 0 9px }
@media (min-width: 561px) { .kbtx .kbtxq { text-align: left } }
</style>
