<script setup>
// «Ответ по смыслу» (kind: 'kp', Karta Polaka) — единственное упражнение этого типа. Ученик отвечает голосом на вопрос; эталон лежит под размытием
// (KpText.vue), слова проявляются по мере речи (kp/session.js — расшифровка Transcribe Live, kp/cover.js — сверка слов). «Готово» подводит итог.
// Здесь — рамка экрана: вопрос (номер, звезда, озвучка, «Эталон»), спидометр процента, «рация» микрофона и «Готово» в подвале, журнал нейросети колонкой,
// кнопки правки. Вид — как домашка курса: кремовый фон, шрифт PT Serif.
import { ref, computed, onMounted, onBeforeUnmount, watch, nextTick, inject } from 'vue'
import { apiRequest } from '../../firebase'
import { sfxMicOn, sfxMicOff } from '../../composables/useSfx'          // «тр-тр-тр» микрофона
import ExHead from '../parts/ExHead.vue'
import ExText from '../parts/ExText.vue'
import ExTool from '../parts/ExTool.vue'
import { usePlay, useEdit } from '../ctx'
import { aiIcon, kpPlain } from '../../utils/ai'
import TtsDialog from '../../components/TtsDialog.vue'
import { modelName } from '../../utils/tts'
import { firstKey, liveName } from './live'
import KpText from './KpText.vue'
import EvalBar from './EvalBar.vue'
import { evalOn } from './speechEval'
import '../../assets/fonts/pt-serif.css'          // шрифт домашки
import { kpNet, startDictate, txShow, sttPick, STT_CHOICES } from './session'
import { kpCfg } from './defaults'
import J from './kp.json'
const props = defineProps({ step: { type: Object, required: true }, part: { type: String, default: 'body' } })
const p = usePlay(), ed = useEdit()
const pass = computed(() => kpCfg(props.step).pass)
// экран не выбран на холсте редактора (p.idle) — сессия не открывается, микрофон выключен
const idle = computed(() => !!p?.idle)
const net = computed(() => kpNet[props.step.id] ?? null)          // читаем, не создавая запись

// ---------- Микрофон ----------
// «рация»: нажал — микрофон включён (держать не надо), нажал ещё раз — выключен. Речь уходит в сессию экрана (session.js, startDictate; состояние 'live' — микрофон включён);
// продиктованное дописывается в p.st.text — по нему плеер понимает, что ответ есть («Готово» доступна)
const dic = ref('idle'), dicDraft = ref(''), dicErr = ref(''), dicLvl = ref(0), dicT0 = ref(0), dicNow = ref(0)
let dicS = null, dicTm = 0
const mmss = (s) => { s = Math.max(0, Math.round(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` }
const spokeS = computed(() => (p.st.spoke || 0) + (dic.value === 'live' && dicT0.value ? (dicNow.value - dicT0.value) / 1000 : 0))
const dicSec = computed(() => mmss(spokeS.value))          // на кнопке — всё наговоренное за этот ответ, а не с последнего включения
const addText = (t) => { const x = String(t || '').trim(); if (x && !p.st.done) p.st.text = ((p.st.text || '').trim() + ' ' + x).trim() }
// бегущие линии, как в Claude: каждые 70 мс громкость — новой полоской справа, старые уезжают влево
const WAVE_N = 24, WAVE_STEP = 7
const wave = ref(Array(WAVE_N).fill(0)), waveOff = ref(0)
let waveTm = 0, waveRaf = 0, waveAt = 0, micOn = false
function waveRun(on) {
  clearInterval(waveTm); cancelAnimationFrame(waveRaf); waveTm = waveRaf = 0; waveOff.value = 0
  if (!on) { wave.value = Array(WAVE_N).fill(0); return }
  waveAt = performance.now()
  waveTm = setInterval(() => { wave.value = [...wave.value.slice(1), dicLvl.value]; waveAt = performance.now() }, 70)
  const f = (t) => { waveOff.value = Math.min(1, Math.max(0, (t - waveAt) / 70)) * WAVE_STEP; waveRaf = requestAnimationFrame(f) }
  waveRaf = requestAnimationFrame(f)
}
const waveH = (v) => 3 + Math.min(1, Math.sqrt(Math.max(0, v)) * 1.5) * 21
const micOffSnd = () => { if (micOn) { micOn = false; sfxMicOff() } }
function dictate() {
  if (dic.value === 'live' || dic.value === 'connecting') { dicS?.stop(); return }
  if (!firstKey()) { dicErr.value = 'Нужен ключ Gemini в профиле'; return }
  dicErr.value = ''; dic.value = 'connecting'; sfxMicOn(); micOn = true
  dicS = startDictate({ id: props.step.id, on: {
    state: (s, info) => {
      if (s === 'live' && info) return
      dic.value = s === 'error' || s === 'ended' ? 'idle' : s
      if (s === 'error') dicErr.value = info
      if (s === 'live') { p.clock?.(true, props.step); dicT0.value = dicNow.value = Date.now(); clearInterval(dicTm); dicTm = setInterval(() => { dicNow.value = Date.now() }, 500); waveRun(true) }
      if ((s === 'ended' || s === 'error') && dicT0.value) { p.st.spoke = (p.st.spoke || 0) + (Date.now() - dicT0.value) / 1000; dicT0.value = 0 }          // 🎙 — сколько говорил
      if (s === 'ended' || s === 'error') { p.clock?.(false, props.step); clearInterval(dicTm); dicLvl.value = 0; dicS = null; addText(dicDraft.value); dicDraft.value = ''; waveRun(false); micOffSnd() }
    },
    interim: (t) => { dicDraft.value = t },
    final: (t) => { addText(t); dicDraft.value = '' },
    level: (v) => { dicLvl.value = dicLvl.value * 0.6 + v * 0.4 },
  } })
}
const pttTap = () => { if (dic.value === 'live' || dic.value === 'connecting') dicS?.stop(); else if (dic.value === 'idle' && !idle.value) dictate() }
watch(() => p.st.done, (v) => { if (v) dicS?.stop() })
onBeforeUnmount(() => { dicS?.stop(); clearInterval(dicTm); cancelAnimationFrame(waveRaf); clearInterval(waveTm) })

// ---------- Расшифровка (Transcribe Live): что она слышит, пока микрофон включён ----------
const trSt = computed(() => net.value?.tr ?? null)
const trName = computed(() => { const m = trSt.value?.model; return m ? liveName(m) : 'Transcribe Live' })          // подпись над строкой, напр. «Gemini 3.5 Transcribe Live»
const trMark = ref(0)
watch(dic, (v) => { if (v === 'live') trMark.value = (trSt.value?.text || '').length })          // окно прячется сразу, как микрофон выключили
const trShow = computed(() => { const t = trSt.value; if (!t || dic.value !== 'live') return ''; const x = ((t.text || '').slice(trMark.value) + ' ' + (t.interim || '')).trim(); if (!x) return ''; return x.length > 140 ? '…' + x.slice(-140) : x })

// ---------- Строка состояния в подвале ----------
const liveLine = computed(() => {
  const n = net.value; if (!n) return null
  if (n.cover.st === 'err') return { st: 'error', t: n.cover.txt }
  const T = n.tr
  if (T?.st === 'err') return { st: 'error', t: T.err }
  if (dic.value === 'live') return { st: 'rec', t: 'слушает — говорите подряд' }
  if (T?.st === 'busy') return { st: 'connecting', t: 'подключаюсь' }
  return { st: T?.st === 'on' ? 'open' : '', t: T?.st === 'on' ? 'на связи' : 'ждёт речь' }
})

// ---------- Вопрос: «Эталон» и спидометр (в шапке урока — на телефоне) ----------
const txToggle = () => { txShow.value = !txShow.value }
const kqEl = ref(null), topEl = ref(null)
onMounted(() => nextTick(() => { topEl.value = kqEl.value?.closest('.lp')?.querySelector(':scope > .top') || null }))
const pt = (f, rad) => { const a = Math.PI * (1 - f); return [(60 + rad * Math.cos(a)).toFixed(1), (60 - rad * Math.sin(a)).toFixed(1)] }
const txPct = computed(() => net.value?.res?.pct ?? 0)          // процент раскрытого эталона — растёт по ходу ответа (KpText → kpNet[id].res)
const txTier = computed(() => (txPct.value >= pass.value ? 'ok' : !p.st.done ? '' : txPct.value >= 40 ? 'mid' : 'low'))
const txArc = computed(() => { const [x, y] = pt(txPct.value / 100, 48); return `M12 60 A48 48 0 0 1 ${x} ${y}` })
const txNeedle = computed(() => pt(txPct.value / 100, 38))
const tick = computed(() => [pt(pass.value / 100, 40), pt(pass.value / 100, 56)])

// ---------- «Готово»: результат ----------
const r = computed(() => p.st.kp)                          // { score, ok, missed, feedback } — плеер кладёт при «Готово» (kp/check.js)
const tier = computed(() => { const s = r.value?.score ?? 0; return s >= pass.value ? 'ok' : s >= 40 ? 'mid' : 'low' })
const tierT = { ok: 'Зачтено', mid: 'Почти', low: 'Не зачтено' }

// ---------- Вопрос: правка карандашом прямо в уроке ----------
const cr = inject('exCourse', null)
const canFixQ = computed(() => !!(cr?.canWrite && cr.item && !p.edit && !p.idle))
const qDraft = ref(false), qBox = ref(null), qSaving = ref(false), qErr = ref('')
const qFix = () => { qDraft.value = true; qErr.value = ''; nextTick(() => { qBox.value.textContent = props.step.text ?? ''; qBox.value.focus(); window.getSelection().selectAllChildren(qBox.value); window.getSelection().collapseToEnd() }) }
const qCancel = () => { qDraft.value = false }
watch(() => props.step.id, qCancel)
async function qSave() {
  const step = props.step, text = qBox.value?.innerText.trim()
  if (!text || qSaving.value) return
  qSaving.value = true; qErr.value = ''
  try {
    const url = `/courses/${encodeURIComponent(cr.id)}/items/${encodeURIComponent(cr.item)}/steps/${encodeURIComponent(step.id)}/text`
    const r = await apiRequest(url, { method: 'POST', body: JSON.stringify({ text }) })
    if (!r.ok) throw new Error(String(r.status))
    step.text = (await r.json()).text
    if (step === props.step) qDraft.value = false
  } catch (e) { qErr.value = `Не сохранилось (${e.message})` } finally { qSaving.value = false }
}

// ---------- Вопрос: звезда, озвучка, автозвук ----------
const tts = ref(false), gIcon = aiIcon('Gemini')
const ttsText = computed(() => kpPlain(props.step.text ?? '').trim())
function ttsSave(f, by) { ed.put(props.step, 'audio', f); props.step.audioBy = by; ed.changed() }
function ttsClear() { delete props.step.audioBy; ed.clear(props.step, 'audio') }
const byT = computed(() => { const [m, v] = String(props.step.audioBy || '').split('|'); return m && v ? `${modelName(m)} · ${v}` : '' })
let qAu = null
const playing = ref(false)
function playQ() {
  if (!props.step.audio) return
  if (qAu && !qAu.paused) { qAu.pause(); return }
  qAu?.pause(); qAu = new Audio(p.src(props.step.audio, 'audio'))
  qAu.onplay = () => { playing.value = true }; qAu.onpause = qAu.onended = () => { playing.value = false }
  qAu.play().catch(() => {})
}
onBeforeUnmount(() => qAu?.pause())
function toggleAuto() { if (props.step.autoplay) delete props.step.autoplay; else props.step.autoplay = true; ed.changed() }
function toggleStar() { if (props.step.star) delete props.step.star; else props.step.star = true; ed.changed() }
</script>

<template>
  <template v-if="part === 'body'">
    <ExHead v-if="p.edit" :step="step" :def="J.head" />          <!-- у ученика без «Ответьте устно на вопрос» — вопрос сразу наверху; в правке — чтобы поменять -->
    <div ref="kqEl" class="kq">
      <!-- на телефоне «Эталон» и спидометр переезжают в шапку урока, рядом с полосой прогресса -->
      <Teleport v-if="topEl && !p.edit" :to="topEl">
        <span class="kqh">
          <span class="kqg" :class="txTier" :title="`Раскрыто ${txPct}% эталона · зачёт от ${pass}%`"><svg viewBox="0 0 120 66" role="img" :aria-label="`Раскрыто ${txPct} %`"><path d="M12 60 A48 48 0 0 1 108 60" class="tr" /><path v-if="txPct > 0" :d="txArc" class="fl" /><path :d="`M${tick[0][0]} ${tick[0][1]} L${tick[1][0]} ${tick[1][1]}`" class="tk" /><line x1="60" y1="60" :x2="txNeedle[0]" :y2="txNeedle[1]" class="nd" /><circle cx="60" cy="60" r="6" class="nd" /></svg><b>{{ txPct }}%</b></span>
          <button type="button" class="krb kx kxh" :class="{ on: txShow }" :disabled="idle" :title="txShow ? 'Скрыть текст эталона' : 'Показать текст эталона'" @pointerdown.stop @click="txToggle"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></svg></button>
        </span>
      </Teleport>
      <div class="kqw" :class="{ kqtx: !p.edit }" :data-pick="p.edit ? null : ''" @pointerdown="!p.edit && $event.stopPropagation()" @mousedown="!p.edit && $event.stopPropagation()" @selectstart="!p.edit && $event.stopPropagation()" :style="{ '--kqi': step.n ? `${String(step.n).length * 0.5 + 0.55}em` : '0em' }">
        <component :is="p.edit ? 'button' : 'span'" v-if="p.edit || step.star" :type="p.edit ? 'button' : undefined" class="kst" :class="{ off: p.edit && !step.star }" :title="p.edit ? (step.star ? 'Обязательный вопрос (звезда) — убрать' : 'Сделать обязательным (красная звезда)') : 'Ответ нужно знать обязательно'" @click="p.edit && toggleStar()"><svg viewBox="0 0 100 100" aria-hidden="true"><path d="M50 50L38.4 3.4L35.4 37.8Z" class="s1" /><path d="M50 50L38.4 3.4L57.1 32.4Z" class="s2" /><path d="M50 50L90.7 24.6L57.1 32.4Z" class="s1" /><path d="M50 50L90.7 24.6L69.0 51.3Z" class="s2" /><path d="M50 50L86.8 80.9L69.0 51.3Z" class="s1" /><path d="M50 50L86.8 80.9L54.6 68.4Z" class="s2" /><path d="M50 50L32.0 94.5L54.6 68.4Z" class="s1" /><path d="M50 50L32.0 94.5L33.9 60.1Z" class="s2" /><path d="M50 50L2.1 46.7L33.9 60.1Z" class="s1" /><path d="M50 50L2.1 46.7L35.4 37.8Z" class="s2" /></svg></component>
        <div v-if="qDraft" class="kqt kqed" @keydown.stop @pointerdown.stop>
          <span v-if="step.n" class="kqn">{{ step.n }}.</span><span ref="qBox" class="kqin" contenteditable="plaintext-only" role="textbox" aria-label="Текст вопроса" @keydown.enter.exact.prevent="qSave" @keydown.esc="qCancel" />
          <span class="kqqb">
            <em v-if="qErr" role="alert">{{ qErr }}</em>
            <button type="button" @click="qCancel">Отмена</button>
            <button type="button" class="ok" :disabled="qSaving" @click="qSave">{{ qSaving ? 'Сохраняю…' : 'Сохранить' }}</button>
          </span>
        </div>
        <ExText v-else v-model="step.text" tag="div" class="kqt" :ph="step.lang === 'en-US' ? 'What did you do yesterday?' : 'Kiedy i jak obchodzimy Mikołajki?'" multi>
          <template #before><span v-if="step.n" class="kqn">{{ step.n }}.</span></template>
          <span v-if="step.n" class="kqn">{{ step.n }}.</span>{{ step.text || '…' }}<button v-if="canFixQ" type="button" class="kqpen" title="Исправить вопрос" aria-label="Исправить вопрос" @pointerdown.stop @click.stop="qFix"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l1-4L16 5l3 3L8 19zM14 7l3 3" /></svg></button>
        </ExText>
        <span v-if="!p.edit" class="kqg" :class="txTier" :title="`Раскрыто ${txPct}% эталона · зачёт от ${pass}%`">          <!-- спидометр — в правом краю плашки вопроса, за тонкой чертой -->
          <svg viewBox="0 0 120 66" role="img" :aria-label="`Раскрыто ${txPct} %`"><path d="M12 60 A48 48 0 0 1 108 60" class="tr" /><path v-if="txPct > 0" :d="txArc" class="fl" /><path :d="`M${tick[0][0]} ${tick[0][1]} L${tick[1][0]} ${tick[1][1]}`" class="tk" /><line x1="60" y1="60" :x2="txNeedle[0]" :y2="txNeedle[1]" class="nd" /><circle cx="60" cy="60" r="6" class="nd" /></svg>
          <b>{{ txPct }}%</b>
        </span>
        <button v-if="step.audio" type="button" class="kau" :class="{ on: playing }" :title="playing ? 'Пауза' : 'Послушать вопрос' + (byT ? ' — озвучено ' + byT : '')" @pointerdown.stop @click.stop="playQ"><svg viewBox="0 0 24 24"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" /><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" /></svg></button>
        <template v-if="p.edit">
          <button type="button" class="ktts" :title="step.audio ? 'Озвучить вопрос заново (Gemini)' + (byT ? ' — сейчас: ' + byT : '') : 'Озвучить вопрос (Gemini)'" :disabled="!ttsText" @pointerdown.stop @click.stop="tts = true"><img v-if="gIcon" :src="gIcon" alt="Gemini" /><span v-else>AI</span><i v-if="ed.pct(step, 'audio') != null">{{ ed.pct(step, 'audio') }}%</i></button>
          <button v-if="step.audio" type="button" class="kax" title="Убрать озвучку" @pointerdown.stop @click.stop="ttsClear">✕</button>
        </template>
        <TtsDialog v-if="tts" :text="ttsText" what="вопрос" :by="step.audioBy || ''" :has="!!step.audio" @close="tts = false" @save="ttsSave" />
        <button v-if="!p.edit" type="button" class="krb kx" :class="{ on: txShow }" :title="txShow ? 'Скрыть текст эталона' : 'Показать текст эталона — размытый, проявляются сказанные слова'" @pointerdown.stop @click="txToggle"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></svg><span class="kxl">Эталон</span></button>
      </div>
    </div>

    <KpText :step="step" :edit="!!p.edit" :done="!!p.st.done" :idle="idle" />
    <div class="kth">
      <div v-if="p.edit" class="kl pdf"><label>Ваш ответ</label><span>{{ p.edit ? `зачёт от ${pass}%` : '' }}</span></div>
      <div v-if="p.edit" class="ka ro" :title="`Тут ученик отвечает голосом ${step.lang === 'en-US' ? 'по-английски' : 'по-польски'}`">{{ step.lang === 'en-US' ? 'Yesterday I…' : 'Mikołajki obchodzimy…' }}</div>
      <div v-if="p.edit" class="kb ref pdf">
        <div class="kh"><span class="kht">Эталон</span></div>
        <ExText v-model="step.ideal" tag="p" class="kr raw" ph="Полный «идеальный» ответ. Слова из него проявляются, когда ученик их сказал" multi />
      </div>
    </div>
  </template>
  <template v-else-if="part === 'fb' && p.st.done && r">
    <small>{{ tierT[tier] }} ({{ r.score }}%)</small><span v-if="!r.feedback.startsWith('Покрыто')" class="fs">{{ r.feedback }}</span>
    <EvalBar v-if="evalOn" :id="step.id" no-feed />
  </template>
  <!-- строка ввода в подвале: «рация» (нажал — говоришь, нажал ещё раз — выключил) и «Готово»; под ней — тихо: состояние и расшифровка -->
  <template v-else-if="part === 'fb' && !p.st.done && !p.edit">
    <div class="kpt" :class="[dic, { off: idle }]" @pointerdown.stop>
      <EvalBar v-if="evalOn" :id="step.id" />
      <div v-if="trShow" class="kcd kct" aria-live="polite"><small class="kcl">{{ trName }} слышит</small>{{ trShow }}</div>
      <div v-if="dicErr" class="kcd er" aria-live="polite">{{ dicErr }}</div>
      <div class="kpr">
        <button type="button" class="kptt" :class="dic" :disabled="idle" :title="dic === 'live' ? 'Нажмите ещё раз — микрофон выключится, слова сразу засчитаются' : 'Нажмите и говорите — нажмите ещё раз, когда закончите'" :aria-label="dic === 'live' ? 'Выключить микрофон' : 'Включить микрофон'" :aria-pressed="dic === 'live'" @click="pttTap">
          <svg v-if="dic === 'live'" viewBox="0 0 24 24"><rect x="7" y="7" width="10" height="10" rx="2" /></svg>
          <svg v-else viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" /></svg>
          <span v-if="dic === 'live'" class="kcwv" aria-hidden="true"><span class="kcwvs" :style="{ transform: `translateX(${-waveOff}px)` }"><i v-for="(v, i) in wave" :key="i" :style="{ height: waveH(v) + 'px' }" /></span></span>
          <b v-if="dic === 'live'">Слушаю<span class="kptlong"> · нажмите, чтобы сверить</span> · {{ dicSec }}</b>
          <b v-else>{{ dic === 'connecting' ? 'Подключаюсь…' : 'Нажмите и говорите' }}</b>
        </button>
        <button type="button" class="kpdone" :disabled="!p.canCheck || idle || dic !== 'idle'" title="Закончить ответ — подвести итог" @click="p.checkAny()">Готово</button>
      </div>
    </div>
    <div class="kcst">
      <!-- точка, сеть и состояние — одна кнопка: прозрачный список лежит поверх, нажатие в любом месте его открывает -->
      <span class="kpick" :class="{ off: dic !== 'idle' }" :title="liveLine?.st === 'error' ? liveLine.t : 'Выбрать модель расшифровки речи'">
        <span class="knt kdot" :class="liveLine?.st"><i /></span>
        <span class="kpn">{{ STT_CHOICES.find((c) => c[0] === sttPick)?.[1] }}</span>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
        <span v-if="liveLine" class="knt ktx" :class="liveLine.st">· {{ liveLine.t }}<em v-if="liveLine.st === 'connecting'" class="kdd"><b>.</b><b>.</b><b>.</b></em></span>
        <select v-model="sttPick" class="kstt" :disabled="dic !== 'idle'" aria-label="Модель расшифровки" @pointerdown.stop><option v-for="c in STT_CHOICES" :key="c[0]" :value="c[0]">{{ c[1] }}</option></select>
      </span>
      <span class="ksp" />
      <label class="kevsw" @pointerdown.stop><span>Оценивать речь</span><input v-model="evalOn" type="checkbox" class="sw" /></label>
    </div>
  </template>
  <template v-else-if="part === 'tools'">
    <span class="kjw">
      <ExTool :on="!!step.autoplay" title="Звук вопроса сам играет, когда ученик открывает экран (если вопрос озвучен)" @click="toggleAuto">Автозвук{{ step.autoplay ? ' ✓' : ' выкл' }}</ExTool>
      <ExTool title="JSON экрана — то же большое окно, что «{ }»: всё, что можно поменять у этого экрана, и справа — «Что принимает»" @click="ed.json(step)">JSON</ExTool>
    </span>
  </template>
</template>

<style scoped>
/* карандаш вопроса — в плашке сразу после текста (место под него есть всегда, на слова не налезает), виден при наведении; кнопки правки всплывают под плашкой и ничего не сдвигают */
.kqt { position: relative }
.kqpen { display: inline-block; vertical-align: -3px; margin-left: 8px; width: 24px; height: 24px; padding: 3px; text-indent: 0; border: 0; border-radius: 8px; background: #f5ddb8; color: #6b3f1d; cursor: pointer; opacity: 0; transition: opacity .15s }
.kqpen svg { display: block; width: 100%; height: 100%; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linejoin: round }
.kqw:hover .kqpen, .kqpen:focus-visible { opacity: 1 }
@media (hover: none) { .kqpen { opacity: .7 } }          /* на телефоне наводить нечем — виден всегда */
.kqin { outline: none; white-space: pre-wrap; cursor: text }
.kqqb { position: absolute; top: calc(100% + 6px); right: 0; z-index: 25; display: flex; align-items: center; gap: 8px; text-indent: 0; font: 800 13px var(--font, system-ui), sans-serif; -webkit-text-stroke: 0 }
.kqqb button { min-height: 32px; padding: 0 14px; border: 0; border-radius: 9px; background: #f5ddb8; color: #351a05; font: inherit; cursor: pointer }
.kqqb button.ok { background: #7a4424; color: #fff }
.kqqb em { color: #b3261e; font-style: normal; background: #fff6e8; padding: 4px 8px; border-radius: 8px }
/* вопрос можно выделить и скопировать, даже если плеер запретил выделение на всём окне */
.kqw.kqtx .kqt, .kqw.kqtx .kqt :deep(*) { user-select: text !important; -webkit-user-select: text !important; cursor: text }
.kqw.kqtx .kqt :deep(.kqpen), .kqw.kqtx .kqt :deep(.kqpen *) { cursor: pointer !important }          /* иначе правило выше даёт карандашу текстовый курсор */
.kq { display: flex; align-items: center; gap: 14px; min-height: 84px; flex-shrink: 0 }          /* 29.11.2026: .kq лежит в прокручиваемой flex-колонке .body; при min-height: 0 (ниже) её сжимало, когда контента много, — карточка эталона наезжала на вопрос, а прокрутки не было */
/* вопрос — как заголовок вопроса в ответах домашки: номер и текст на подложке, звезда наползает слева */
.kqw { position: relative; flex: 1; min-width: 0; display: flex; align-items: center }
.kq:has(.kqtx) { min-height: 0 }          /* 26.11.2026: без пустоты под вопросом — ниже сразу эталон / список */
.kqw.kqtx { align-items: stretch; border-radius: 10px; background: #fdf2e4 } .kqw.kqtx .kqt { background: transparent }
.kqw.kqtx .krb.kx { align-self: center; margin: 0 0 0 2px; border-radius: 10px }          /* 29.11.2026: вопрос в 2 строки — «Эталон» по центру плашки по высоте, вплотную к правому краю (без полоски фона справа), скругление как у плашки (10px) */
.kqg { flex: none; display: flex; align-items: center; gap: 6px; margin: 6px 0; padding: 0 12px; border-left: 1px solid rgba(123, 66, 36, .18) }
.kqg svg { width: 34px; height: 19px; overflow: visible } .kqg .tr { fill: none; stroke: rgba(0, 0, 0, .1); stroke-width: 13; stroke-linecap: round }
.kqg .fl { fill: none; stroke: #ff9600; stroke-width: 13; stroke-linecap: round } .kqg.ok .fl { stroke: #58cc02 } .kqg.low .fl { stroke: #ff4b4b }
.kqg .tk { stroke: #8a6a48; stroke-width: 3 } .kqg .nd { stroke: #4b4b4b; fill: #4b4b4b; stroke-width: 6; stroke-linecap: round }
.kqg b { font-family: var(--font); font-size: 15px; font-weight: 900; color: #7b4224; font-variant-numeric: tabular-nums } .kqg.ok b { color: #2e8b00 } .kqg.low b { color: #b3261e }
.kqh { display: none }
@media (max-width: 560px) { .kq:has(.kqtx) { min-height: 0; margin-top: -6px }          /* вопрос — сразу под шапкой (было 84px высоты, текст по центру) */
}
/* то же в карточке редактора: ширина — по карточке (390), а не по окну браузера */
@container lpc (max-width: 560px) { .kq:has(.kqtx) { min-height: 0; margin-top: -6px }          /* вопрос — сразу под шапкой (было 84px высоты, текст по центру) */
}
@media (max-width: 560px) {
  .kqh { display: flex; flex: none; align-items: center; gap: 8px; margin-left: -4px }
  .kqh .kqg { margin: 0; padding: 0; border: 0; gap: 4px } .kqh .kqg svg { width: 28px; height: 16px } .kqh .kqg b { font-size: 13px }
  .kqh .krb.kx { flex: none; display: grid; place-items: center; width: 36px; height: 36px; margin: 0 2px 0 0; padding: 0; border-radius: 12px } .kqh .krb.kx svg { display: block; width: 20px; height: 20px; min-width: 20px }          /* глаз был крошечный и прижат к углу (25.11.2026) */
  .kqw.kqtx .kqg, .kqw.kqtx ~ .krb.kx:not(.kxh), .kq .krb.kx:not(.kxh) { display: none }
}
/* то же в карточке редактора: ширина — по карточке (390), а не по окну браузера */
@container lpc (max-width: 560px) {
  .kqh { display: flex; flex: none; align-items: center; gap: 8px; margin-left: -4px }
  .kqh .kqg { margin: 0; padding: 0; border: 0; gap: 4px } .kqh .kqg svg { width: 28px; height: 16px } .kqh .kqg b { font-size: 13px }
  .kqh .krb.kx { flex: none; display: grid; place-items: center; width: 36px; height: 36px; margin: 0 2px 0 0; padding: 0; border-radius: 12px } .kqh .krb.kx svg { display: block; width: 20px; height: 20px; min-width: 20px }          /* глаз был крошечный и прижат к углу (25.11.2026) */
  .kqw.kqtx .kqg, .kqw.kqtx ~ .krb.kx:not(.kxh), .kq .krb.kx:not(.kxh) { display: none }
}
.kqt { flex: 1; min-width: 0; padding: 7px 18px; border-radius: 10px; background: #fdf2e4; font-family: 'Times New Roman', 'PT Serif', Georgia, serif; font-size: 22px; font-style: italic; font-weight: 700; line-height: 1.3; color: #7b4224 }
.kqt :deep(.exf) { background: transparent } .kqn { margin-right: .3em }
.kst { flex: none; width: 30px; height: 30px; margin: 0 -9px 0 -6px; padding: 0; border: 0; background: none; position: relative; z-index: 1 } button.kst { cursor: pointer }
.kst svg { display: block; width: 100%; height: 100% } .kst .s1 { fill: #ff3b3b } .kst .s2 { fill: #d10f0f }
.kau, .ktts, .kax { flex: none; display: grid; place-items: center; margin-left: 6px; padding: 0; border: 0; cursor: pointer; position: relative }
.kau { width: 34px; height: 34px; border-radius: 50%; background: #f2dab5; color: #8a4b1c }
.kau svg { width: 19px; height: 19px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round } .kau svg path:first-child { fill: currentColor }
.kau:hover, .kau.on { background: #e9c99a }
.ktts { width: 34px; height: 34px; border-radius: 10px; background: #fff; box-shadow: 0 1px 4px rgba(0, 0, 0, .14) }
.ktts img { width: 20px; height: 20px } .ktts:hover:not(:disabled) { box-shadow: 0 2px 8px rgba(75, 141, 248, .45) } .ktts:disabled { opacity: .4; cursor: not-allowed }
.ktts i { position: absolute; bottom: -14px; font-size: 10px; font-style: normal; color: #8a4b1c }
.kax { width: 22px; height: 22px; border-radius: 50%; background: none; color: #a07a55; font-size: 12px } .kax:hover { background: rgba(0, 0, 0, .06) }
.kst.off { opacity: .28; filter: grayscale(1) } .kst.off:hover { opacity: .6 }
.kl { display: flex; justify-content: space-between; margin-bottom: -8px; font-family: var(--font); font-size: 12px; font-weight: 800; color: #6b5a48; text-transform: uppercase; letter-spacing: .3px } .kl span { font-weight: 600; text-transform: none; letter-spacing: 0 }
/* поле ответа и тот же ответ после проверки — одной высоты: ниже ничего не съезжает */
.ka { display: block; width: 100%; height: 132px; box-sizing: border-box; margin: 0; padding: 11px 13px; border: 1px solid #e3c79c; border-radius: 12px; background: transparent;
  font-family: 'PT Serif', Georgia, serif; font-size: 17px; line-height: 1.5; color: #351a05; resize: none; outline: none; overflow: auto; user-select: text }
.ka:focus { border-color: #1cb0f6 } .ka::placeholder { color: #a08766 } .ka[readonly] { opacity: .7 }
.ka.done { height: auto; min-height: 0; padding: 2px 0; border-color: transparent; white-space: pre-wrap; overflow: visible }          /* после проверки — целиком, без прокрутки */ .ka.ro { color: #a08766; font-style: italic }
.kb { display: flex; flex-direction: column; gap: 6px; box-sizing: border-box; padding: 10px 13px; border: 1px dashed #e3c79c; border-radius: 12px; overflow: auto }
.kb { padding: 0; border: 0; border-radius: 0; overflow: visible }          /* 19.11.2026: без пунктирных рамок и прокрутки — блок высотой с текст */
/* А · PDF: подписи — на подложке, как «Ответы» в домашке */
.kl.pdf { margin-bottom: -4px; align-items: center }
.kdd { position: absolute; left: 8px; right: 8px; bottom: 8px; z-index: 2; max-height: 58px; overflow: hidden; padding: 6px 12px 7px; border-radius: 14px; background: #fff; box-shadow: 0 4px 14px rgba(53, 26, 5, .14), 0 0 0 1px #ecd9b8; font-family: 'PT Serif', Georgia, serif; font-size: 14.5px; font-style: italic; line-height: 1.3; color: #6b4a26; pointer-events: none; animation: kdd .18s ease-out }
.kdd small { display: block; margin-bottom: 1px; font-family: var(--font); font-size: 10.5px; font-style: normal; font-weight: 800; letter-spacing: .3px; text-transform: uppercase; color: #4b8df8 }
.kdd.er { color: #b3261e; font-family: var(--font); font-size: 12.5px; font-style: normal; font-weight: 700 } .kdd.er small { color: #b3261e }
@keyframes kdd { from { opacity: 0; transform: translateY(4px) } }
@media (prefers-reduced-motion: reduce) { .kdd { animation: none } }
.kl.pdf label, .pdf .kht { padding: 2px 10px; border-radius: 7px; background: #f2dab5; font-family: 'PT Serif', Georgia, serif; font-size: 14px; font-style: italic; font-weight: 700; color: #7b4224; text-transform: none; letter-spacing: 0 }
.kh { display: flex; align-items: center; gap: 4px; font-family: var(--font); font-size: 12px; font-weight: 800; color: #6b5a48; text-transform: uppercase; letter-spacing: .3px }
.kstt { border: 0; background: transparent; color: var(--hint); font: inherit; font-size: 12px; text-align: left; cursor: pointer }
.kct { color: #351a05; font-style: normal; font-weight: 600 } .kct small, .kcl { display: block; font-size: 12px; font-style: normal; font-weight: 700; margin-bottom: 1px; color: #9a8268 }          /* «· + Transcribe»: окно слышит */
.kcd { color: #6f6f6f; font-family: var(--font); font-size: 15px; font-style: italic; font-weight: 500; line-height: 1.55 } .kcd.er { color: #b3261e; font-size: 12.5px; font-style: normal; font-weight: 700 }
.kpt { display: flex; flex-direction: column; gap: 6px; width: 100%; box-sizing: border-box; padding: 10px 12px; border: 1px solid rgba(0, 0, 0, .1); border-radius: 20px; background: #fff; box-shadow: 0 2px 10px rgba(0, 0, 0, .04) } .kpt.off { opacity: .55; pointer-events: none }
.kpr { display: flex; align-items: center; gap: 8px }
.kptt { flex: 1; display: flex; align-items: center; justify-content: center; gap: 10px; min-height: 46px; padding: 0 16px; border: 0; border-radius: 14px; background: #f0f0f0; color: #3a3a3a; font: inherit; font-size: 15px; font-weight: 700; cursor: pointer; user-select: none; touch-action: none; transition: background .12s }
.kptt svg { flex: none; width: 22px; height: 22px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round } .kptt:hover:not(:disabled) { background: #e6e6e6 }
.kptt.live, .kptt.connecting { background: #1cb0f6; color: #fff } .kptt:disabled { opacity: .5; cursor: default }
.kptt .kcwv { flex: none; width: 120px }
/* шар Live (25.11.2026, макет «Шар Live — экран ответа»): микрофон включён — кнопка красная, белая волна, стоп-квадрат, «Слушаю · … · 0:12» */
.kptt.live { background: #e5484d } .kptt.live:hover:not(:disabled) { background: #d93d42 } .kptt.live svg { fill: #fff; stroke: none }
.kptt.live .kcwv i { background: rgba(255, 255, 255, .65) } .kptt.live .kcwv i:nth-last-child(-n + 3) { background: #fff }
.kptt.live b { font-variant-numeric: tabular-nums; white-space: nowrap }
/* телефон (25.11.2026, макет): пока слушает — «Готово» прячется, красная кнопка на всю ширину, подпись короткая «Слушаю · 0:12» */
@media (max-width: 560px) { .kpt.live .kpdone { display: none } .kptlong { display: none } .kptt .kcwv { width: auto; flex: 1 } }
/* то же в карточке редактора: ширина — по карточке (390), а не по окну браузера */
@container lpc (max-width: 560px) { .kpt.live .kpdone { display: none } .kptlong { display: none } .kptt .kcwv { width: auto; flex: 1 } }
/* телефон (25.11.2026): кнопка микрофона не вылезает за экран, строка статуса переносится, «Эталон» — одним глазом, вопросу больше места */
@media (max-width: 560px) {
  .kpt { padding: 8px } .kpr { min-width: 0 } .kptt { min-width: 0; padding: 0 12px; gap: 8px; overflow: hidden } .kptt .kcwv { min-width: 0; overflow: hidden } .kptt b { min-width: 0; overflow: hidden; text-overflow: ellipsis }
  .knt { white-space: normal; flex-wrap: wrap; row-gap: 2px }
  .krb.kx { width: 40px; height: 40px; padding: 0; justify-content: center } .krb.kx .kxl { display: none }
}
/* то же в карточке редактора: ширина — по карточке (390), а не по окну браузера */
@container lpc (max-width: 560px) {
  .kpt { padding: 8px } .kpr { min-width: 0 } .kptt { min-width: 0; padding: 0 12px; gap: 8px; overflow: hidden } .kptt .kcwv { min-width: 0; overflow: hidden } .kptt b { min-width: 0; overflow: hidden; text-overflow: ellipsis }
  .knt { white-space: normal; flex-wrap: wrap; row-gap: 2px }
  .krb.kx { width: 40px; height: 40px; padding: 0; justify-content: center } .krb.kx .kxl { display: none }
}
.kpdone { flex: none; min-height: 46px; padding: 0 18px; border: 0; border-radius: 14px; background: #58cc02; color: #fff; font: inherit; font-size: 15px; font-weight: 800; cursor: pointer } .kpdone:hover:not(:disabled) { background: #4fb802 } .kpdone:disabled { background: #e8e8e8; color: #b0b0b0; cursor: default }
.kcwv { flex: none; width: 157px; height: 34px; margin-right: 6px; overflow: hidden; -webkit-mask-image: linear-gradient(90deg, transparent, #000 28px); mask-image: linear-gradient(90deg, transparent, #000 28px) }          /* слева лента тает */
.kcwvs { display: flex; align-items: center; gap: 4px; height: 100%; will-change: transform } .kcwv i { flex: none; width: 3px; min-height: 3px; border-radius: 2px; background: #6f6f6f }
.kcwv i:nth-last-child(-n + 3) { background: #3a3a3a }          /* свежие полоски — темнее */
.kcm, .kcst { width: 100%; box-sizing: border-box }
.kcst { position: relative; display: flex; align-items: center; flex-wrap: wrap; gap: 2px 10px; margin-top: 4px; padding: 0 10px; font-size: 12px; line-height: 1.2 }
.kcst > * { flex: none } .kcst .kbr { white-space: nowrap }
/* «Оценивать речь»: переключатель как в Профиле, чуть меньше; строка подвала не переносится — сжимается подпись состояния и список моделей */
.kcst { flex-wrap: nowrap; column-gap: 6px }
.kcst > .kpick { position: relative; display: flex; align-items: center; gap: 5px; flex: 0 1 auto; min-width: 0; margin-left: -8px; padding: 6px 10px 6px 8px; border-radius: 10px; transition: background .15s }
.kpick:not(.off):hover, .kpick:not(.off):active, .kpick:focus-within { background: #ececec }
.kpick > * { flex: none } .kpick .kpn { font-weight: 700; white-space: nowrap }
.kpick svg { width: 14px; height: 14px; fill: none; stroke: currentColor; stroke-width: 2.4; stroke-linecap: round; stroke-linejoin: round } .kpick.off svg { opacity: .35 }
.kpick > .ktx { display: block; flex: 0 1 auto; min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis }
.kpick > .ktx.error { white-space: normal }          /* текст ошибки виден целиком */
.kcst .kpick > .kstt { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: pointer } .kcst .kpick > .kstt:disabled { cursor: default }
.kcst > .ksp { flex: 1 1 0 }
.kevsw { display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; cursor: pointer }
.kevsw .sw { appearance: none; -webkit-appearance: none; flex: none; width: 36px; height: 22px; min-height: 0; margin: 0; padding: 0; border: 0; border-radius: 11px; background: var(--border); position: relative; cursor: pointer; transition: background .15s }
.kevsw .sw::after { content: ''; position: absolute; left: 2px; top: 2px; width: 18px; height: 18px; border-radius: 50%; background: #fff; box-shadow: 0 1px 3px rgba(0, 0, 0, .25); transition: transform .15s }
.kevsw .sw:checked { background: var(--green) } .kevsw .sw:checked::after { transform: translateX(14px) }
.kcst .kstt { width: auto; height: 18px; min-height: 0; margin: 0; padding: 0 2px }          /* в одну строку со статусом, высота строки не растёт */
.ksp { flex: 1 1 0 !important } .kcn { color: #8f8f8f; font-size: 12.5px; font-weight: 500 }
.kcst .kdm { height: 28px; max-width: 165px; margin-left: 0; padding: 0 6px; border: 0; border-radius: 8px; background: transparent; color: #3a3a3a; font-size: 12.5px; font-weight: 600; cursor: pointer } .kcst .kdm:hover:not(:disabled) { background: #f0f0f0 } .kcst .kdm:disabled { color: #b0b0b0; background: transparent }
.kcst .kbr { font-size: 12.5px; font-weight: 600 }
.kmeta { float: right; margin: 6px -4px -4px 12px; font-family: var(--font, inherit); font-size: 12px; font-weight: 700; line-height: 1; color: #5a8a3c; font-variant-numeric: tabular-nums; white-space: nowrap }          /* 🎙 0:14 — в углу пузыря */
.ktook { font-variant-numeric: tabular-nums; white-space: nowrap }
/* соединение с нейросетью (24.11.2026): серая точка — закрыто, синяя мигает — подключаюсь / запрос ушёл, зелёная — открыто, красная — оборвалось */
.knt { display: inline-flex; align-items: center; gap: 5px; color: #8f8f8f; font-size: 12px; font-weight: 600; white-space: nowrap }
.knt i { width: 7px; height: 7px; border-radius: 50%; background: #c4c4c4; flex: none }
.knt.open { color: #1f7a3a } .knt.open i { background: #2bb34a; box-shadow: 0 0 0 3px rgba(43, 179, 74, .16) }
.knt.connecting { color: #1a73e8 } .knt.connecting i { background: #1a73e8; animation: kntp 1s ease-in-out infinite }
.knt.error { color: #b3261e } .knt.error i { background: #d93025 }
.knt.rec { color: #c4262e } .knt.rec i { background: #e5484d; animation: kntp 1.2s ease-in-out infinite }          /* шар Live: слушает — красная мигающая точка */
.knts { color: #8f8f8f; font-size: 12px; font-weight: 600 } .knts::before { content: '· ' }
.kdd b { font-weight: inherit; animation: kddb 1.2s infinite } .kdd b:nth-child(2) { animation-delay: .2s } .kdd b:nth-child(3) { animation-delay: .4s }
@keyframes kntp { 50% { opacity: .35 } } @keyframes kddb { 0%, 100% { opacity: .2 } 40% { opacity: 1 } }
@media (prefers-reduced-motion: reduce) { .knt.connecting i, .kdd b { animation: none } }
/* экран на ветке (embedded): у .body отступы были 40px по бокам (под карточку 460) — на 390 съедали ширину. Теперь 14px, как у подвала */
:global(.lp.embedded > .body.x-kp) { padding: 8px 14px 14px }
/* 04.12.2026: у «· текст» в шапке (.top) — прогресс, спидометр и «глаз»; боковые 110px под центрированную полоску оставляли от неё огрызок — как на телефоне, полоса во всю ширину */
:global(.lp.embedded > .top:has(.kqh)) { padding: 16px 14px 4px }
.kr { margin: 0; font-family: 'PT Serif', Georgia, serif; font-size: 18px; font-weight: 400; line-height: 1.5;          /* как в домашке: эталон тем же кеглем, что вопрос */ color: #351a05 }
.kr.raw { white-space: pre-wrap }
.kr p { margin: 0; text-indent: 1em } .kr ul { margin: 2px 0; padding-left: 22px; display: grid; gap: 2px } .kr li::marker { color: #cd8a30 }
.kr b { font-weight: 700 } .kr b.acc { color: #cd8a30 } .kr i { font-style: italic }
/* «JSON» в подвале правки — окошко поверх (окно экрана не растёт) */
.kjw { position: relative; display: inline-flex }
@media (min-width: 900px) {
  .lp:not(.embedded):not(.single) .kqt, .lp:not(.embedded):not(.single) .kr { font-size: 20px }
  .lp:not(.embedded):not(.single) .kqt { font-size: 23px }
  .lp:not(.embedded):not(.single) .ka { height: 150px; font-size: 18px }
  .lp:not(.embedded):not(.single) .ka.done { height: auto }          /* 20.11.2026: высота 150 перебивала «после проверки — по тексту», длинный ответ наезжал на «Не прозвучало» */
}
/* 22.11.2026: экран как чат — всё одним столбцом, части идут друг за другом и не наезжают.
   Ответ ученика — справа (зелёный), результат проверки — слева (белые «пузыри») */
.kth { display: flex; flex-direction: column; gap: 10px; min-width: 0 }
.kth .kl, .kth .kl.pdf { margin-bottom: 0 }          /* без отрицательных отступов — из-за них подписи заезжали на соседей */
.kth .ka.done { align-self: flex-end; width: auto; max-width: 88%; padding: 9px 13px; border: 0; border-radius: 16px 16px 4px 16px; background: #d7ffb8; overflow: visible }
.kthink { align-self: flex-start; display: flex; align-items: center; gap: 9px; padding: 4px 2px; font-family: var(--font); font-size: 15px }
.kthi { display: grid; place-items: center; width: 22px; height: 22px; animation: kthSpin 2.4s cubic-bezier(.6, 0, .4, 1) infinite } .kthi img { width: 20px; height: 20px }
@keyframes kthSpin { 0% { transform: rotate(0) scale(1) } 50% { transform: rotate(180deg) scale(.82) } 100% { transform: rotate(360deg) scale(1) } }
.kthx { font-weight: 600; color: transparent; background: linear-gradient(90deg, #8a7a66 0%, #8a7a66 35%, #e8d9c2 50%, #8a7a66 65%, #8a7a66 100%) 0 0 / 250% 100%; -webkit-background-clip: text; background-clip: text; animation: kthShine 1.8s linear infinite }
@keyframes kthShine { from { background-position: 100% 0 } to { background-position: -150% 0 } }
.kths { font-size: 12px; color: #a8957c; font-variant-numeric: tabular-nums }
/* 22.11.2026: эталон — всплывающая подсказка поверх экрана, места в потоке не занимает */
.krb { flex: none; margin-left: 6px; height: 34px; padding: 0 12px; border: 0; border-radius: 17px; background: #f2dab5; color: #7b4224; font-family: var(--font); font-size: 13px; font-weight: 800; cursor: pointer }
.krb:disabled { opacity: .45; cursor: default } .krb.on { background: #e9c99a }
.krb.kx { display: inline-flex; align-items: center; gap: 7px; height: 40px; padding: 0 14px; border-radius: 12px; background: #f2dab5; color: #7b4224 } .krb.kx:hover { background: #ebcd9f }          /* 26.11.2026: скрыт — цвет плашки вопроса */
.kxp { flex: none; margin-left: 6px; padding: 3px 9px; border-radius: 999px; background: #fff6e8; box-shadow: inset 0 0 0 1px #f1dcbc; color: #cd8a30; font-size: 13px; font-weight: 900; font-variant-numeric: tabular-nums } .kxp.bad { color: #d92d20 }          /* «· текст»: процент — в строке вопроса */
.krb.kx.on { background: #7b4224; color: #fff } .krb.kx svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round }
/* без общей подложки: плашка только у вопроса, спидометр и кнопка «Эталон» стоят сами; кнопка всегда коричневая */
.kqw.kqtx { background: transparent; align-items: center; gap: 8px }
.kqw.kqtx .kqt { background: #f3dbb4; font-size: 23px; font-style: normal; font-weight: 400; color: #351a05; -webkit-text-stroke: .2px }          /* вопрос — как в PDF: прямой Times на бежевой плашке */
@media (max-width: 560px) { .kqw.kqtx .kqt { font-size: 20px } }          /* на телефоне эталон 20px — вопрос такой же */
@container lpc (max-width: 560px) { .kqw.kqtx .kqt { font-size: 20px } }
.kqw.kqtx .kqg { border-left: 0 }
.krb.kx, .krb.kx:hover, .krb.kx.on { background: #7b4224; color: #fff }
/* подложка вопроса — по длине текста, спидометр и «Эталон» остаются справа */
.kqw.kqtx .kqt { flex: 0 1 auto }
.kqw.kqtx .kqt { padding-left: 9px; padding-right: 9px }          /* вопрос — боковые поля 9px, как у эталона */
.kqw.kqtx .kqt { padding-top: 2px; padding-bottom: 2px; padding-left: calc(9px + var(--kqi, 0em)); text-indent: calc(-1 * var(--kqi, 0em)) }          /* перенос вопроса — под текстом, а не под номером (как в PDF) */
.kqw.kqtx .kqg { margin-left: auto }
/* звезда — на левом верхнем углу подложки, как в PDF */
.kq:has(.kst) { padding-top: 8px }
.kqw.kqtx .kst { position: absolute; left: -21px; top: 3px; width: 28px; height: 28px; margin: 0; transform: rotate(-12deg) }          /* звезда — слева от плашки, напротив первой строки */
@media (max-width: 560px) { .kqw.kqtx .kst { left: -12px; top: 5px; width: 22px; height: 22px } }
@container lpc (max-width: 560px) { .kqw.kqtx .kst { left: -12px; top: 5px; width: 22px; height: 22px } }
</style>
