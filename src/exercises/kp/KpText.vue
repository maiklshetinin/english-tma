<script setup>
// Эталон под размытием (бывшее «Live · текст под блюром · прямое совпадение»). Эталона ученик не видит: слова проявляются, только когда он их сказал.
// Слова эталона ищем прямо в двух расшифровках его речи — что «слышит» Live (kpNet[id].lh) и что расслышал Transcribe Live (kpNet[id].tr) — и открываем слово
// по совпадению (cover.js, directCover). Процент и «не прозвучало» считаются отсюда же и уходят в «Готово» (kpNet[id].res).
// Live-сессия экрана открывается здесь (session.js, openLive); голос в неё — микрофоном упражнения (Kp.vue → startDictate).
// Размытое слово можно нажать — покажется на 3 с (в процент не идёт). Весь текст эталона сворачивается кнопкой «Эталон» у вопроса.
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue'
import { kpCfg, kpReady, fill as fillT } from './defaults'
import { kpPlain } from '../../utils/ai'
import { reqOf } from '../../utils/overlay'
import { directCover } from './cover'
import { kpEn, kpNet, netOf, openLive, txShow as txOpen } from './session'
const props = defineProps({ step: { type: Object, required: true }, done: Boolean, edit: Boolean, idle: Boolean, warm: Boolean })          // warm — разминка: эталон открыт целиком, без размытия (Kp.vue, первый раз)

// что слышит Live и что расслышал Transcribe — две расшифровки, по ним открывается текст
const lhTxt = computed(() => (kpEn.live ? String(kpNet[props.step.id]?.lh?.text || '') : ''))
const trN = computed(() => kpNet[props.step.id]?.tr ?? null)          // читаем, не создавая запись (netOf создал бы её посреди отрисовки)
const trTxt = computed(() => { const t = kpEn.tr ? trN.value : null; return t ? ((t.text || '') + ' ' + (t.interim || '')).trim() : '' })
const tail = (t, n = 260) => { const x = String(t || '').replace(/\s+/g, ' ').trim(); return x.length > n ? '… ' + x.slice(-n) : x }
const lhTail = computed(() => tail(lhTxt.value)), trTail = computed(() => tail(trTxt.value))
// в чате подкрашиваем слова речи, по которым открыто слово эталона (cov.marks[0] — Live, [1] — Transcribe); показываем хвост ~260 символов
const marked = (k) => { const m = cov.value.marks?.[k] ?? []; let n = 0, i = m.length; while (i > 0 && n + m[i - 1].w.length + 1 <= 260) { i--; n += m[i].w.length + 1 } return { cut: i > 0, w: m.slice(i) } }
const lhM = computed(() => marked(0)), trM = computed(() => marked(1))
/** слово → [начало, размытые последние n букв, хвост со знаками препинания] */
function wSplit(w, n) { const L = [...w].map((c, i) => (/[\p{L}\p{N}]/u.test(c) ? i : -1)).filter((i) => i >= 0); if (!L.length) return [w, '', '']; const a = L[Math.max(0, L.length - n)], z = L.at(-1) + 1; const ch = [...w]; return [ch.slice(0, a).join(''), ch.slice(a, z).join(''), ch.slice(z).join('')] }
let dKeep = [], dKeepT = [], dKeepS = []          // открытое слово назад не закрывается — запоминаем открытые (сбрасывается в resetSay)
let dKeepFor = ''          // для какого упражнения (id + эталон) эти открытые слова: плеер не пересоздаёт экран при переходе дальше, и память прошлого упражнения ложилась по номерам слов на новый эталон
const cov = computed(() => {
  const kf = props.step.id + '\n' + (props.step.ideal || ''); if (kf !== dKeepFor) { dKeep = []; dKeepT = []; dKeepS = []; dKeepFor = kf }
  const r = directCover(props.step.ideal || '', [lhTxt.value, trTxt.value], dKeep, dKeepT, dKeepS, { uniq: [true, false] }); dKeep = r.hit.slice(); dKeepT = r.tail.slice(); dKeepS = r.src.slice(); return r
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

// ---------- Live-сессия: одна на экран — session.js (openLive). Голос — микрофоном упражнения (Kp.vue → startDictate) ----------
let lv = null
function resetSay() { dKeep = []; dKeepT = []; dKeepS = []; dPrev = new Set(); dNew.value = new Set() }
function startLive() {
  lv?.stop(); resetSay()
  const id = props.step.id, q = props.step.text || '', ideal = props.step.ideal || ''
  try {
    const c = kpReady(kpCfg(props.step))          // промпт и функция — из JSON экрана (ballPrompt, ballTool)
    lv = openLive({ id, system: fillT(c.ballPrompt, { question: q, reference: kpPlain(ideal) }), tool: c.ballTool, extra: reqOf(c, 'ballLive') })
  } catch (e) { netOf(id).cover = { st: 'err', txt: String(e.message || e) }; return }
  liveRes()
}
watch(() => props.idle, (v) => { if (!v && !props.edit && !lv) startLive() })          // экран выбрали на холсте — Live включается
watch(() => props.done, (d) => {
  if (d) return          // «Готово» нажато: Live дослушивает хвост, итог — в kpNet[id].res
  resetSay(); netOf(props.step.id).cover = { st: 'off', txt: 'ждёт речь' }; if (!props.idle && !props.edit) startLive()          // экран открыт заново (повтор вопроса) — новая сессия
})
onMounted(() => { if (!props.idle && !props.edit) { netOf(props.step.id); startLive() } })
onBeforeUnmount(() => { clearTimeout(dTm); lv?.stop() })
</script>

<template>
  <div class="kptx" :class="{ idle }" @pointerdown.stop>
    <!-- эталон под размытием: открыто — сказано, новое — только что открылось, размыто — не сказано; после «Готово» несказанное — красным -->
    <section v-if="txOpen || idle || edit || warm" class="kbtx" :class="{ warm }">
      <p class="kbtxq" data-pick @mousedown.stop @selectstart.stop @dragstart.stop><template v-for="(x, j) in cov.words" :key="j"><span :class="[warm ? 'wu' : cov.hit[j] ? (dNew.has(j) ? 'nw' : 'on') : done ? 'ms' : peek.has('t' + j) ? 'pk' : 'hd', cov.hit[j] && cov.src?.[j] ? 'sc' + cov.src[j] : '']" @click="!cov.hit[j] && !done && look('t' + j)" :data-word="cov.hit[j] || done ? '' : null"><template v-if="cov.hit[j] && cov.tail?.[j]">{{ wSplit(x.w, cov.tail[j])[0] }}<i class="bt" :class="{ pk: done || peek.has('e' + j) }" title="Нажмите — окончание покажется на 3 с (в процент не идёт). Скажите слово целиком — откроется насовсем" @click.stop="!done && look('e' + j)">{{ wSplit(x.w, cov.tail[j])[1] }}</i>{{ wSplit(x.w, cov.tail[j])[2] }}</template><template v-else>{{ x.w }}</template></span>{{ ' ' }}</template></p>
    </section>
    <!-- что слышит Live и что расслышал Transcribe — две расшифровки, по ним открывается текст выше; у каждой свой переключатель -->
    <section v-if="!edit && !idle" class="kbhr" aria-live="polite">
      <div class="kbhl" :class="{ off: !kpEn.live }" :title="lhTxt"><button type="button" class="ksb" :class="{ on: kpEn.live }" role="switch" :aria-checked="kpEn.live" title="Live: польская запись услышанного. Выключен — связь с Live закрыта совсем, слушает только Transcribe (со своего микрофона)" @click="kpEn.live = !kpEn.live"><i /><em>Live</em></button><span :class="{ em: !lhTail }"><template v-if="lhM.w.length"><template v-if="lhM.cut">… </template><template v-for="(m, k) in lhM.w" :key="k"><mark v-if="m.on" class="kbhm l">{{ m.w }}</mark><span v-else :class="{ kbhe: m.echo }">{{ m.w }}</span>{{ ' ' }}</template></template><template v-else>{{ kpEn.live ? 'Live слышит — пока тишина' : 'Live выключен' }}</template></span></div>
      <div class="kbhl" :class="{ off: !kpEn.tr }" :title="trTxt"><button type="button" class="ksb" :class="{ on: kpEn.tr }" role="switch" :aria-checked="kpEn.tr" title="Transcribe Live: вторая расшифровка. Выключен — не подключается, текст берётся только от Live" @click="kpEn.tr = !kpEn.tr"><i /><em>Transcribe</em></button><span :class="{ em: !trTail }"><template v-if="trM.w.length"><template v-if="trM.cut">… </template><template v-for="(m, k) in trM.w" :key="k"><mark v-if="m.on" class="kbhm t">{{ m.w }}</mark><span v-else :class="{ kbhe: m.echo }">{{ m.w }}</span>{{ ' ' }}</template></template><template v-else>{{ !kpEn.tr ? 'Transcribe выключен' : trN?.st === 'err' ? 'Transcribe не работает: ' + trN.err : 'Transcribe — пока тишина' }}</template></span></div>
    </section>
  </div>
</template>

<style scoped>
/* фон страницы домашки (#ffeccf), текст — тёмно-коричневый, акцент — оранжевый (tools/lib/kp-json.py → style.colors); невыбранный экран (idle) — подвал тоже коричневый */
:global(.lp:has(.kptx:not(.idle))), :global(.lp:has(.kptx:not(.idle)) .body), :global(.lp:has(.kptx:not(.idle)) .foot:not(.good):not(.bad)) { background: #ffeccf !important }
:global(.lp:has(.kptx.idle) .foot:not(.good):not(.bad)) { background: #ffeccf !important }
/* на компьютере экран шире, на телефоне — по окну */
:global(.lp:not(.embedded):not(.single) .body:has(.kptx:not(.idle))) { max-width: 960px }
/* нижняя панель (микрофон, «Готово», статус) — той же ширины, что окно и список, а не шире */
@media (min-width: 561px) { :global(.lp:has(.kptx) .kpt), :global(.lp:has(.kptx) .kcst) { max-width: 916px; margin-left: auto !important; margin-right: auto !important } }
:global(.lp:has(.kptx) .fb) { min-width: 0; grid-template-columns: minmax(0, 1fr) }          /* на телефоне подвал уезжал за правый край (auto-поля в сетке) — ширина подвала только на компьютере */
/* подвал компактнее — без линии сверху (сообщения обрываются прямо у белой карточки с микрофоном), меньше отступы и до края экрана */
:global(.lp:has(.kptx) .foot:not(.good):not(.bad)) { border-top: 0; padding-top: 0; padding-bottom: 2px }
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
/* цвета «кто угадал»: Live — розовый, Transcribe — жёлтый, оба — переход */
.kbtxq .sc1 { background: #f9c9de; border-radius: 3px } .kbtxq .sc2 { background: #fde68a; border-radius: 3px } .kbtxq .sc3 { background: linear-gradient(90deg, #f9c9de 50%, #fde68a 50%); border-radius: 3px } .kbtxq .bt { font-style: normal; color: #c9a77c; filter: blur(4px); cursor: pointer } .kbtxq .bt.pk { filter: none; color: #7b4224; background: #fff3dc; border-radius: 3px } .kbtxq .hd { color: #c9a77c; filter: blur(5px) } .kbtxq .nw { background: #fde3b4; box-shadow: 0 2px 0 #cd8a30; border-radius: 3px; transition: background 1s }
.kbtxq .ms { color: #b3261e; opacity: .8; text-decoration: underline dashed rgba(179, 38, 30, .45); text-underline-offset: 4px }
.kbtx.warm { border-color: #f5c46b; box-shadow: 0 0 0 3px rgba(245, 196, 107, .35) } .kbtxq .wu { color: #351a05 }          /* разминка: слова открыты, без размытия */
.kbtxq .pk { background: #fff3dc; border-radius: 4px; box-shadow: 0 0 0 1px #e9c99c; color: #7b4224 } .kbtxq .hd { cursor: pointer }
@media (max-width: 560px) { .kbtx { padding: 12px 14px } .kbtxq { font-size: 16px } }
/* то же в карточке редактора: ширина — по карточке (390), а не по окну браузера */
@container lpc (max-width: 560px) { .kbtx { padding: 12px 14px } .kbtxq { font-size: 16px } }
/* две расшифровки — у каждой свой переключатель */
.kbhr { display: flex; flex-direction: column; margin: 0 0 10px; padding: 4px 16px; border-radius: 16px; background: #fff6e8; border: 1px solid #f1dcbc }
.kbhr .kbhe { opacity: .45 }          /* эхо (повтор уже сказанного) — в банке не участвует */
.kbhr .kbhm { color: #351a05; border-radius: 3px; padding: 0 2px; font-weight: 700 } .kbhm.l { background: #f9c9de } .kbhm.t { background: #fde68a }
.kbhl { display: grid; grid-template-columns: 128px minmax(0, 1fr); gap: 0 14px; align-items: center; padding: 9px 0; font-size: 15px; font-weight: 600; color: #5c4632; line-height: 1.4; word-break: break-word }
.kbhl + .kbhl { border-top: 1px solid #f1dcbc }
.kbhl .em { color: #b9a58d; font-weight: 500 } .kbhl.off > span { opacity: .45 }
.ksb { display: inline-flex; align-items: center; gap: 10px; padding: 0; border: 0; background: none; color: #9a8268; font: inherit; font-size: 13.5px; font-weight: 800; cursor: pointer; white-space: nowrap }
.ksb em { font-style: normal }
.ksb i { position: relative; flex: none; width: 34px; height: 20px; border-radius: 10px; background: #e3d3ba; transition: background .2s } .ksb i::after { content: ''; position: absolute; top: 2px; left: 2px; width: 16px; height: 16px; border-radius: 50%; background: #fff; box-shadow: 0 1px 3px rgba(60, 30, 0, .3); transition: transform .2s }
.ksb.on { color: #7b4224 } .ksb.on i { background: #cd8a30 } .ksb.on i::after { transform: translateX(14px) }
@media (max-width: 560px) { .kbhl { grid-template-columns: 1fr; gap: 4px 0 } }
</style>
