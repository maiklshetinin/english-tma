<script setup>
// «Ответ по смыслу» (kind: 'kp', Karta Polaka) — единственное упражнение этого типа. Ученик отвечает голосом на вопрос; эталон лежит под размытием
// (KpText.vue), слова проявляются по мере речи (kp/session.js — Live-стенографист, kp/cover.js — сверка слов). «Готово» подводит итог.
// Здесь — рамка экрана: вопрос (номер, звезда, озвучка, «Эталон»), спидометр процента, «рация» микрофона и «Готово» в подвале, журнал нейросети колонкой,
// кнопки правки. Вид — как домашка курса: кремовый фон, шрифты Alice / PT Serif.
import { ref, computed, onMounted, onBeforeUnmount, watch, nextTick } from 'vue'
import { sfxMicOn, sfxMicOff } from '../../composables/useSfx'          // «тр-тр-тр» микрофона
import ExHead from '../parts/ExHead.vue'
import ExText from '../parts/ExText.vue'
import ExTool from '../parts/ExTool.vue'
import { usePlay, useEdit } from '../ctx'
import { aiIcon, kpPlain } from '../../utils/ai'
import TtsDialog from '../../components/TtsDialog.vue'
import { modelName } from '../../utils/tts'
import { firstKey, liveName } from '../../utils/live'
import KpText from './KpText.vue'
import { kpEn, kpNet, startDictate, txShow } from './session'
import { kpCfg } from './defaults'
import J from './kp.json'
const props = defineProps({ step: { type: Object, required: true }, part: { type: String, default: 'body' } })
const p = usePlay(), ed = useEdit()
const pass = computed(() => kpCfg(props.step).pass)
// экран не выбран на холсте редактора (p.idle) — Live не включается, микрофон выключен
const idle = computed(() => !!p?.idle)
const net = computed(() => kpNet[props.step.id] ?? null)          // читаем, не создавая запись

// шрифты домашки — один раз на страницу
onMounted(() => {
  if (typeof document === 'undefined' || document.getElementById('kp-fonts')) return
  const l = document.createElement('link'); l.id = 'kp-fonts'; l.rel = 'stylesheet'
  l.href = 'https://fonts.googleapis.com/css2?family=Alice&family=PT+Serif:ital,wght@0,400;0,700;1,400&display=swap'
  document.head.appendChild(l)
})

// ---------- Микрофон ----------
// «рация»: нажал — микрофон включён (держать не надо), нажал ещё раз — выключен. Речь уходит в Live-сессию экрана (session.js, startDictate);
// продиктованное дописывается в p.st.text — по нему плеер понимает, что ответ есть («Готово» доступна)
const dic = ref('idle'), dicDraft = ref(''), dicErr = ref(''), dicLvl = ref(0), dicT0 = ref(0), dicNow = ref(0)
let dicS = null, dicTm = 0
const mmss = (s) => { s = Math.max(0, Math.round(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` }
const dicSec = computed(() => mmss((dicNow.value - dicT0.value) / 1000))
const spokeS = computed(() => (p.st.spoke || 0) + (dic.value === 'live' && dicT0.value ? (dicNow.value - dicT0.value) / 1000 : 0))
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
      if (s === 'live') { dicT0.value = dicNow.value = Date.now(); clearInterval(dicTm); dicTm = setInterval(() => { dicNow.value = Date.now() }, 500); waveRun(true) }
      if ((s === 'ended' || s === 'error') && dicT0.value) { p.st.spoke = (p.st.spoke || 0) + (Date.now() - dicT0.value) / 1000; dicT0.value = 0 }          // 🎙 — сколько говорил
      if (s === 'ended' || s === 'error') { clearInterval(dicTm); dicLvl.value = 0; dicS = null; addText(dicDraft.value); dicDraft.value = ''; waveRun(false); micOffSnd() }
    },
    interim: (t) => { dicDraft.value = t },
    final: (t) => { addText(t); dicDraft.value = '' },
    level: (v) => { dicLvl.value = dicLvl.value * 0.6 + v * 0.4 },
  } })
}
const pttTap = () => { if (dic.value === 'live' || dic.value === 'connecting') dicS?.stop(); else if (dic.value === 'idle' && !p.st.busy && !idle.value) dictate() }
watch(() => p.st.busy || p.st.done, (v) => { if (v) dicS?.stop() })
onBeforeUnmount(() => { dicS?.stop(); clearInterval(dicTm); clearInterval(thinkTm); clearInterval(lvTm); cancelAnimationFrame(waveRaf); clearInterval(waveTm); try { document.body.classList.remove('kjl-on') } catch { /* */ } })

// ---------- Вторая расшифровка (Transcribe Live): что она слышит, пока микрофон включён ----------
const trSt = computed(() => net.value?.tr ?? null)
const trTag = computed(() => { const t = trSt.value; const nm = t?.model ? liveName(t.model) : 'Transcribe Live'; return !t ? '' : t.st === 'err' ? nm + ': ' + t.err : t.st === 'on' ? nm + ' ✓' : nm + ': подключаюсь…' })
const trName = computed(() => { const m = trSt.value?.model; return m ? liveName(m) : 'Transcribe Live' })          // подпись над строкой Transcribe, напр. «Gemini 3.5 Transcribe Live»
const lvName = computed(() => String(net.value?.model || 'Gemini Live').replace(/ · Live$/, ''))          // подпись над строкой Live
const liveDraft = computed(() => (kpEn.live ? dicDraft.value : ''))          // Live выключен — в dicDraft идёт черновик Transcribe (session.js: hearH.interim), он уже показан в строке Transcribe
const trMark = ref(0)
watch(dic, (v) => { if (v === 'live') trMark.value = (trSt.value?.text || '').length })          // окно прячется сразу, как микрофон выключили
const trShow = computed(() => { const t = trSt.value; if (!t || dic.value !== 'live') return ''; const x = ((t.text || '').slice(trMark.value) + ' ' + (t.interim || '')).trim(); if (!x) return ''; return x.length > 140 ? '…' + x.slice(-140) : x })

// ---------- Строка состояния Live в подвале ----------
const lvNow = ref(Date.now()); let lvTm = 0
const sec1 = (ms) => (Math.max(0, ms) / 1000).toFixed(1).replace('.', ',')
watch(() => net.value?.lv?.ph || (dic.value === 'live' ? 'rec' : ''), (ph) => { clearInterval(lvTm); lvTm = 0; if (ph) lvTm = setInterval(() => { lvNow.value = Date.now() }, 100) }, { immediate: true })
const liveLine = computed(() => { const x = liveLine0(); return x && x.st !== 'error' && trTag.value ? { ...x, t: x.t + ' · ' + trTag.value } : x })
function liveLine0() {
  const n = net.value; if (!n) return null
  const name = String(n.model || 'Gemini Live').replace(/ · Live$/, '')
  if (!kpEn.live && n.cover.st !== 'err') return { st: dic.value === 'live' ? 'rec' : 'open', t: name + ' выключен · ' + (kpEn.tr ? 'слушает только Transcribe' : 'обе нейросети выключены') }
  if (n.cover.st === 'err') return { st: 'error', t: name + ' · ' + n.cover.txt }
  const L = n.lv, last = L?.last ? (L.last.n ? `засчитано ${L.last.n}` : 'нового нет') + ' за ' + sec1(L.last.ms) + ' с' : ''
  if (L?.ph === 'think') return { st: 'connecting', t: name + ' · Gemini ищет совпадения… ' + sec1(lvNow.value - L.at) + ' с' }
  if (dic.value === 'live') return { st: 'rec', t: name + ' · слушает · засчитывает по паузам — говорите подряд', s: last }
  if (last) return { st: 'open', t: name + ' · ' + last }
  return { st: n.cover.st === 'busy' ? 'connecting' : n.cover.st === 'on' ? 'open' : '', t: name + ' · ' + (n.cover.st === 'busy' ? 'сверяет речь' : n.cover.txt || 'ждёт речь') }
}

// ---------- Журнал нейросети колонкой: что ушло в модель, что она ответила; фильтры, «Копировать» ----------
const logOpen = ref(false), logEl = ref(null)
const liveLog = computed(() => net.value?.log ?? [])
const LOGK = { send: '→ модели', mic: '🎙', voice: '🎙 голос', pause: '⏸ пауза', heard: 'Live слышит', cover: '← засчитала', stt: 'Transcribe слышит', said: '← сказала', turn: '← ход окончен', app: '= приложение', err: '⚠ ошибка' }
watch(() => liveLog.value.length, () => nextTick(() => { const el = logEl.value; if (el) el.scrollTop = el.scrollHeight }))
const JF = [{ k: 'all', t: 'Всё' }, { k: 'out', t: '→ ушло' }, { k: 'in', t: '← пришло' }]
const JIN = ['cover', 'said', 'turn', 'heard', 'stt']
const jf = ref('all'), jOpen = ref(new Set()), jCopied = ref(false)
const jList = computed(() => liveLog.value.map((x, i) => ({ ...x, i })).filter((x) => jf.value === 'all' || (jf.value === 'out' ? x.k === 'send' : JIN.includes(x.k))))
const jStat = computed(() => {
  const c = liveLog.value.filter((x) => x.k === 'cover')
  const ms = c.map((x) => parseFloat((/· ([\d,]+) с$/.exec(x.x)?.[1] || '').replace(',', '.'))).filter((v) => v > 0)
  return `ответов модели ${c.length}` + (ms.length ? ` · средний ответ ${(ms.reduce((a, v) => a + v, 0) / ms.length).toFixed(1).replace('.', ',')} с` : '')
})
function jToggle(i) { const s = new Set(jOpen.value); s.has(i) ? s.delete(i) : s.add(i); jOpen.value = s }
async function jCopy() { const t = liveLog.value.map((x) => `${x.t.toFixed(1)} с\t${LOGK[x.k] || x.k}\t${x.full || x.x}`).join('\n'); try { await navigator.clipboard.writeText(t); jCopied.value = true; setTimeout(() => { jCopied.value = false }, 1500) } catch { /* */ } }
watch(logOpen, (v) => { try { document.body.classList.toggle('kjl-on', !!v) } catch { /* */ } })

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

// ---------- «Готово»: ожидание итога и результат ----------
const thinking = computed(() => p.st.busy && !p.st.done && !p.edit)
const thinkSec = ref(0)
let thinkTm = 0
watch(thinking, (on) => { clearInterval(thinkTm); thinkTm = 0; thinkSec.value = 0; if (on && props.part === 'body') { const t0 = Date.now(); thinkTm = setInterval(() => { thinkSec.value = Math.floor((Date.now() - t0) / 1000) }, 1000) } })
const r = computed(() => p.st.ai)                          // { score, missed, feedback } или { error }
const tier = computed(() => { const s = r.value?.score ?? 0; return s >= pass.value ? 'ok' : s >= 40 ? 'mid' : 'low' })
const tierT = { ok: 'Зачтено', mid: 'Почти', low: 'Не зачтено' }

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
      <div class="kqw" :class="{ kqtx: !p.edit }">
        <component :is="p.edit ? 'button' : 'span'" v-if="p.edit || step.star" :type="p.edit ? 'button' : undefined" class="kst" :class="{ off: p.edit && !step.star }" :title="p.edit ? (step.star ? 'Обязательный вопрос (звезда) — убрать' : 'Сделать обязательным (красная звезда)') : 'Ответ нужно знать обязательно'" @click="p.edit && toggleStar()"><svg viewBox="0 0 100 100" aria-hidden="true"><path d="M50 50L38.4 3.4L35.4 37.8Z" class="s1" /><path d="M50 50L38.4 3.4L57.1 32.4Z" class="s2" /><path d="M50 50L90.7 24.6L57.1 32.4Z" class="s1" /><path d="M50 50L90.7 24.6L69.0 51.3Z" class="s2" /><path d="M50 50L86.8 80.9L69.0 51.3Z" class="s1" /><path d="M50 50L86.8 80.9L54.6 68.4Z" class="s2" /><path d="M50 50L32.0 94.5L54.6 68.4Z" class="s1" /><path d="M50 50L32.0 94.5L33.9 60.1Z" class="s2" /><path d="M50 50L2.1 46.7L33.9 60.1Z" class="s1" /><path d="M50 50L2.1 46.7L35.4 37.8Z" class="s2" /></svg></component>
        <ExText v-model="step.text" tag="div" class="kqt" ph="Kiedy i jak obchodzimy Mikołajki?" multi>
          <template #before><span v-if="step.n" class="kqn">{{ step.n }}.</span></template>
          <span v-if="step.n" class="kqn">{{ step.n }}.</span>{{ step.text || '…' }}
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
      <div v-if="p.edit" class="ka ro" title="Тут ученик отвечает голосом по-польски">Mikołajki obchodzimy…</div>
      <div v-if="p.edit" class="kb ref pdf">
        <div class="kh"><span class="kht">Эталон</span></div>
        <ExText v-model="step.ideal" tag="p" class="kr raw" ph="Полный «идеальный» ответ. Слова из него проявляются, когда ученик их сказал" multi />
      </div>
    </div>
  </template>
  <template v-else-if="part === 'fb' && p.st.done && r">
    <small>{{ r.error ? 'Без проверки' : tierT[tier] }}</small><span class="fs">{{ r.error ? 'Сравните свой ответ с эталоном' : r.feedback }}</span>
  </template>
  <!-- строка ввода в подвале: «рация» (нажал — говоришь, нажал ещё раз — выключил) и «Готово»; под ней — тихо: состояние Live и расшифровки -->
  <template v-else-if="part === 'fb' && !p.st.done && !p.edit">
    <div class="kpt" :class="[dic, { off: idle }]" @pointerdown.stop>
      <div v-if="trShow" class="kcd kct" aria-live="polite"><small class="kcl">{{ trName }} слышит</small>{{ trShow }}</div>
      <div v-if="liveDraft || dicErr" class="kcd" :class="{ er: dicErr && !liveDraft }" aria-live="polite"><small v-if="liveDraft" class="kcl">{{ lvName }} слышит</small>{{ liveDraft || dicErr }}</div>
      <div class="kpr">
        <button type="button" class="kptt" :class="dic" :disabled="idle || p.st.busy" :title="dic === 'live' ? 'Нажмите ещё раз — микрофон выключится, Live сразу засчитает слова' : 'Нажмите и говорите — нажмите ещё раз, когда закончите'" :aria-label="dic === 'live' ? 'Выключить микрофон' : 'Включить микрофон'" :aria-pressed="dic === 'live'" @click="pttTap">
          <svg v-if="dic === 'live'" viewBox="0 0 24 24"><rect x="7" y="7" width="10" height="10" rx="2" /></svg>
          <svg v-else viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" /></svg>
          <span v-if="dic === 'live'" class="kcwv" aria-hidden="true"><span class="kcwvs" :style="{ transform: `translateX(${-waveOff}px)` }"><i v-for="(v, i) in wave" :key="i" :style="{ height: waveH(v) + 'px' }" /></span></span>
          <b v-if="dic === 'live'">Слушаю<span class="kptlong"> · нажмите, чтобы сверить</span> · {{ dicSec }}</b>
          <b v-else>{{ dic === 'connecting' ? 'Подключаюсь…' : 'Нажмите и говорите' }}</b>
        </button>
        <button type="button" class="kpdone" :class="{ busy: p.st.busy }" :disabled="!p.canCheck || idle || dic !== 'idle'" title="Закончить ответ — подвести итог" @click="p.checkAny()"><span v-if="!p.st.busy">Готово</span><i v-else class="kspin" /></button>
      </div>
    </div>
    <div class="kcst">
      <button v-if="liveLine" type="button" class="knt kntbtn" :class="[liveLine.st, { on: logOpen }]" title="Журнал Live: что ушло в модель и что она ответила" @pointerdown.stop @click="logOpen = !logOpen"><i />{{ liveLine.t }}<em v-if="liveLine.st === 'connecting' && !/с$/.test(liveLine.t)" class="kdd"><b>.</b><b>.</b><b>.</b></em><small v-if="liveLine.s" class="knts">{{ liveLine.s }}</small><b class="kntlg">журнал {{ logOpen ? '▴' : '▾' }}</b></button>
      <button v-if="!idle" type="button" class="kjlb" :class="{ on: logOpen }" title="Журнал нейросети колонкой: что ушло в модель, что она ответила" @pointerdown.stop @click="logOpen = !logOpen"><svg viewBox="0 0 24 24"><path d="M4 6h16M4 12h16M4 18h10" /></svg>Журнал</button>
      <span class="ksp" />
    </div>
  </template>
  <template v-else-if="part === 'tools'">
    <span class="kjw">
      <ExTool :on="!!step.autoplay" title="Звук вопроса сам играет, когда ученик открывает экран (если вопрос озвучен)" @click="toggleAuto">Автозвук{{ step.autoplay ? ' ✓' : ' выкл' }}</ExTool>
      <ExTool title="JSON экрана — то же большое окно, что «{ }»: всё, что можно поменять у этого экрана, и справа — «Что принимает»" @click="ed.json(step)">JSON</ExTool>
    </span>
  </template>
  <!-- журнал-колонка не зависит от ветки подвала: после «Готово» ветка заменяется итогом, а журнал остаётся (данные в kpNet[id].log целы) -->
  <button v-if="part === 'fb' && p.st.done && !p.edit && !idle" type="button" class="kjlb kjlb-done" :class="{ on: logOpen }" title="Журнал нейросети колонкой — остаётся и после «Готово»" @pointerdown.stop @click="logOpen = !logOpen"><svg viewBox="0 0 24 24"><path d="M4 6h16M4 12h16M4 18h10" /></svg>Журнал</button>
  <Teleport to="body"><aside v-if="part === 'fb' && !p.edit && !idle && logOpen" class="kjl" @pointerdown.stop @wheel.stop>
    <div class="kjlh"><b>Журнал Live</b><small :class="liveLine?.st">● {{ net?.model || 'Live' }}</small><button type="button" class="kjlc" @click="jCopy">{{ jCopied ? 'Скопировано' : 'Копировать' }}</button><button type="button" class="kjlx" aria-label="Закрыть журнал" @click="logOpen = false">✕</button></div>
    <div class="kjlf"><button v-for="f in JF" :key="f.k" type="button" :class="{ on: jf === f.k }" @click="jf = f.k">{{ f.t }}</button></div>
    <ol ref="logEl" class="kjll"><li v-if="!jList.length" class="kjl0">пока пусто</li>
      <li v-for="x in jList" :key="x.i" :class="'k-' + x.k"><time>{{ x.t.toFixed(1) }} с</time><b>{{ LOGK[x.k] || x.k }}</b>
        <span :class="{ mono: x.k === 'cover' }">{{ jOpen.has(x.i) && x.full ? x.full : x.x }}<button v-if="x.full" type="button" class="kjlm" @click="jToggle(x.i)">{{ jOpen.has(x.i) ? 'свернуть' : 'целиком' }}</button></span></li></ol>
    <div class="kjls">{{ jStat }}</div>
  </aside></Teleport>
</template>

<style scoped>
.kq { display: flex; align-items: center; gap: 14px; min-height: 84px; flex-shrink: 0 }          /* 29.11.2026: .kq лежит в прокручиваемой flex-колонке .body; при min-height: 0 (ниже) её сжимало, когда контента много, — карточка эталона наезжала на вопрос, а прокрутки не было */
/* вопрос — как заголовок вопроса в ответах домашки: номер и текст на подложке, звезда наползает слева */
.kqw { position: relative; flex: 1; min-width: 0; display: flex; align-items: center }
.kq:has(.kqtx) { min-height: 0 }          /* 26.11.2026: без пустоты под вопросом — ниже сразу эталон / список */
.kqw.kqtx { align-items: stretch; border-radius: 10px; background: #f2dab5 } .kqw.kqtx .kqt { background: transparent }
.kqw.kqtx .krb.kx { align-self: center; margin: 0 0 0 2px; border-radius: 10px }          /* 29.11.2026: вопрос в 2 строки — «Эталон» по центру плашки по высоте, вплотную к правому краю (без полоски фона справа), скругление как у плашки (10px) */
.kqg { flex: none; display: flex; align-items: center; gap: 6px; margin: 6px 0; padding: 0 12px; border-left: 1px solid rgba(123, 66, 36, .18) }
.kqg svg { width: 34px; height: 19px; overflow: visible } .kqg .tr { fill: none; stroke: rgba(0, 0, 0, .1); stroke-width: 13; stroke-linecap: round }
.kqg .fl { fill: none; stroke: #ff9600; stroke-width: 13; stroke-linecap: round } .kqg.ok .fl { stroke: #58cc02 } .kqg.low .fl { stroke: #ff4b4b }
.kqg .tk { stroke: #8a6a48; stroke-width: 3 } .kqg .nd { stroke: #4b4b4b; fill: #4b4b4b; stroke-width: 6; stroke-linecap: round }
.kqg b { font-family: var(--font); font-size: 15px; font-weight: 900; color: #7b4224; font-variant-numeric: tabular-nums } .kqg.ok b { color: #2e8b00 } .kqg.low b { color: #b3261e }
.kqh { display: none }
@media (max-width: 560px) { .kq:has(.kqtx) { min-height: 0; margin-top: -6px }          /* вопрос — сразу под шапкой (было 84px высоты, текст по центру) */
  .kjlb.kjlb, .kntlg.kntlg { display: none } :global(.kjl), :global(.klog) { display: none !important } .kntbtn { pointer-events: none } }
/* то же в карточке редактора: ширина — по карточке (390), а не по окну браузера */
@container lpc (max-width: 560px) { .kq:has(.kqtx) { min-height: 0; margin-top: -6px }          /* вопрос — сразу под шапкой (было 84px высоты, текст по центру) */
  .kjlb.kjlb, .kntlg.kntlg { display: none } :global(.kjl), :global(.klog) { display: none !important } .kntbtn { pointer-events: none } }          /* журнал на телефоне не нужен совсем — смотрим на компьютере (25.11.2026) */          /* .kjlb ниже по файлу снова ставил inline-flex — двойной класс сильнее */          /* журнал колонкой — на телефоне не нужен (25.11.2026) */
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
.kqt { flex: 1; min-width: 0; padding: 5px 12px; border-radius: 10px; background: #f2dab5; font-family: 'PT Serif', Georgia, serif; font-size: 18px; font-weight: 400; line-height: 1.35; color: #351a05 }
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
  .knt { white-space: normal; flex-wrap: wrap; row-gap: 2px } .kntbtn { text-align: left; white-space: normal }
  .krb.kx { width: 40px; height: 40px; padding: 0; justify-content: center } .krb.kx .kxl { display: none }
}
/* то же в карточке редактора: ширина — по карточке (390), а не по окну браузера */
@container lpc (max-width: 560px) {
  .kpt { padding: 8px } .kpr { min-width: 0 } .kptt { min-width: 0; padding: 0 12px; gap: 8px; overflow: hidden } .kptt .kcwv { min-width: 0; overflow: hidden } .kptt b { min-width: 0; overflow: hidden; text-overflow: ellipsis }
  .knt { white-space: normal; flex-wrap: wrap; row-gap: 2px } .kntbtn { text-align: left; white-space: normal }
  .krb.kx { width: 40px; height: 40px; padding: 0; justify-content: center } .krb.kx .kxl { display: none }
}
.kpdone { flex: none; min-height: 46px; padding: 0 18px; border: 0; border-radius: 14px; background: #58cc02; color: #fff; font: inherit; font-size: 15px; font-weight: 800; cursor: pointer } .kpdone:hover:not(:disabled) { background: #4fb802 } .kpdone:disabled { background: #e8e8e8; color: #b0b0b0; cursor: default } .kpdone.busy:disabled { background: #58cc02; color: #fff }
.kspin { width: 16px; height: 16px; border: 2px solid rgba(255, 255, 255, .45); border-top-color: #fff; border-radius: 50%; animation: kspin .8s linear infinite } @keyframes kspin { to { transform: rotate(360deg) } }
.kcwv { flex: none; width: 157px; height: 34px; margin-right: 6px; overflow: hidden; -webkit-mask-image: linear-gradient(90deg, transparent, #000 28px); mask-image: linear-gradient(90deg, transparent, #000 28px) }          /* слева лента тает */
.kcwvs { display: flex; align-items: center; gap: 4px; height: 100%; will-change: transform } .kcwv i { flex: none; width: 3px; min-height: 3px; border-radius: 2px; background: #6f6f6f }
.kcwv i:nth-last-child(-n + 3) { background: #3a3a3a }          /* свежие полоски — темнее */
.kcm, .kcst { width: 100%; box-sizing: border-box }
.kcst { position: relative; display: flex; align-items: center; flex-wrap: wrap; gap: 2px 10px; margin-top: 4px; padding: 0 10px; font-size: 12px; line-height: 1.2 }
/* журнал Live — окошко над подвалом, ничего не сдвигает */
.kntbtn { padding: 2px 6px; margin-left: -6px; border: 0; border-radius: 8px; background: transparent; font: inherit; font-size: 12px; font-weight: 600; cursor: pointer } .kntbtn:hover, .kntbtn.on { background: rgba(0, 0, 0, .05) }
.kntlg { margin-left: 4px; font-weight: 700; color: #9a9a9a }
/* журнал колонкой («· текст», 25.11.2026) */
.kjlb { display: inline-flex; align-items: center; gap: 5px; padding: 3px 9px; border: 0; border-radius: 8px; background: #12151a; color: #fff; font: inherit; font-size: 12px; font-weight: 800; cursor: pointer } .kjlb.on { background: #2f3540 }
.kjlb svg { width: 13px; height: 13px; fill: none; stroke: currentColor; stroke-width: 2.4; stroke-linecap: round }
:global(body.kjl-on .lp:not(.embedded)) { padding-right: 460px; box-sizing: border-box }          /* экран ответа сдвигается влево */
@media (max-width: 899px) { :global(body.kjl-on .lp:not(.embedded)) { padding-right: 0 } }
.kjl { position: fixed; z-index: 1000; top: 0; right: 0; bottom: 0; width: 460px; box-sizing: border-box; display: flex; flex-direction: column; background: #12151a; color: #d6dbe3; border-left: 1px solid #2a2f37; font-family: inherit; box-shadow: -10px 0 40px rgba(0, 0, 0, .18) }
@media (max-width: 899px) { .kjl { top: 72px; width: auto; left: 0; border-left: 0; border-radius: 20px 20px 0 0 } }
.kjlh { display: flex; align-items: center; gap: 10px; padding: 14px 16px 8px } .kjlh b { font-size: 15px; font-weight: 900; color: #fff } .kjlh small { flex: 1; min-width: 0; font-size: 12px; font-weight: 700; color: #58cc02; overflow: hidden; text-overflow: ellipsis; white-space: nowrap } .kjlh small.error { color: #ff6b6b } .kjlh small.connecting { color: #f5b14c }
.kjlc, .kjlx { flex: none; border: 0; border-radius: 8px; background: #232831; color: #d6dbe3; font: inherit; font-size: 12px; font-weight: 800; padding: 5px 9px; cursor: pointer } .kjlc:hover, .kjlx:hover { background: #2f3540 }
.kjlf { display: flex; gap: 4px; padding: 0 12px 8px } .kjlf button { border: 0; border-radius: 8px; background: none; color: #8b94a3; font: inherit; font-size: 12px; font-weight: 800; padding: 4px 9px; cursor: pointer } .kjlf button.on { background: #2f3540; color: #fff }
.kjll { flex: 1; min-height: 0; margin: 0; padding: 0 16px; list-style: none; overflow-y: auto; scrollbar-width: thin; scrollbar-color: #39404b transparent }
.kjll li { display: grid; grid-template-columns: 50px minmax(0, 1fr); gap: 2px 10px; padding: 8px 0; border-top: 1px solid #232831 }
.kjll time { font-size: 11.5px; color: #6b7380; font-variant-numeric: tabular-nums; padding-top: 1px } .kjll b { font-size: 12px; font-weight: 800; color: #9fb3c8 }
.kjll span { grid-column: 2; font-size: 13px; line-height: 1.45; color: #d6dbe3; overflow-wrap: anywhere; white-space: pre-wrap }
.kjll span.mono { font-family: ui-monospace, Menlo, Consolas, monospace; font-size: 12px; background: #1b1f26; border-radius: 6px; padding: 6px 8px }
.kjll .k-send b { color: #7fb8ff } .kjll .k-cover b { color: #7ee08a } .kjll .k-cut b, .kjll .k-err b, .kjll .k-said b { color: #ff7b72 } .kjll .k-app b { color: #f5b14c } .kjll .k-heard span { font-style: italic }
.kjlm { margin-left: 6px; border: 0; background: none; color: #7fb8ff; font: inherit; font-size: 12px; text-decoration: underline; cursor: pointer; padding: 0 }
.kjl0 { color: #6b7380; padding: 10px 0 } .kjls { padding: 10px 16px 14px; border-top: 1px solid #232831; font-size: 12px; color: #8b94a3 }
.kcst > * { flex: none } .kcst .kbr { white-space: nowrap }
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
</style>
