<script setup>
// Review — как «Your vocabulary» в Busuu: слова и фразы из пройденных уроков, сила каждого (слабое / среднее / сильное).
// Нажал на строку — история: где встречалось, верно / ошибка, когда повторить. Пока — данные этого браузера (pages/review/store.ts).
import { ref, reactive, computed, watch } from 'vue'
import { review, resetReview, removeReview, toggleFav, answerWord } from '../store'
import { apiRequest, isDemo, API, fb } from '../../../firebase'
import { useAuthStore } from '../../../stores/auth'
import { askable } from '../../../utils/practice'
import LessonPlayer from '../../courses/components/LessonPlayer.vue'
import { ask } from '../../../composables/useDialog'
import { showToast } from '../../../composables/useToast'
import { stateOf, replay, LV_DAYS, screenKind, screenWord, itemKind, kindColor } from '../utils'
import { algo } from '../store'
import WordCurve from '../../../components/WordCurve.vue'
import ReviewChart from './ReviewChart.vue'
import MemoryChart from '../../../components/MemoryChart.vue'
import SkillsPanel from './SkillsPanel.vue'
import LessonLog from './LessonLog.vue'
import { wordsOnly, tagsOnly } from '../../../utils/skills'
import { nextTick } from 'vue'

const props = defineProps({
  resolve: { type: Function, required: true },
  items: { type: Object, default: null },            // словарь ученика (карточка ученика у преподавателя); нет — свой
  readonly: Boolean,                                  // только посмотреть: без «Очистить» и «Повторить сейчас»
  title: { type: String, default: 'Твой словарь' },
  studentId: { type: [String, Number], default: null },  // карточка ученика: «Аналитика прогресса» — его уроки и снимки
})
const emit = defineEmits(['remove'])
// Удалить слово из словаря — только преподаватель (и разработчик): в своём Review и в карточке ученика (там удаляет StudentReview)
const auth = useAuthStore()
const canDel = computed(() => auth.role === 'teacher')
// 24.11.2026: удалить слово, фразу или упражнение — корзиной в строке; «Удалить показанные» — всё, что сейчас в списке (по фильтру)
const kindW = (x) => (x.kind === 'phrase' ? 'Фраза' : x.kind === 'screen' ? 'Упражнение' : 'Слово')
async function dropKeys(keys) {
  if (props.items) { emit('remove', keys); return true }
  for (let i = 0; i < keys.length; i += 200) if (!(await removeReview(keys.slice(i, i + 200)))) return false          // сервер берёт до 200 за раз
  return true
}
async function delWord(x) {
  if (!(await ask(`Удалить «${x.text}» из словаря?`, { text: `${kindW(x)} пропадёт из словаря${props.items ? ' ученика' : ''} вместе с историей ответов и силой. Если снова встретится в уроке — появится заново, как новое.`, ok: 'Удалить', danger: true }))) return
  if (openKey.value === x.key) openKey.value = null
  if (await dropKeys([x.key])) { if (!props.items) showToast(x.kind === 'phrase' ? 'Фраза удалена' : `${kindW(x)} удалено`) }
  else showToast('Не удалось удалить на сервере — попробуйте ещё раз', null, 'bad')
}
async function delShown() {
  const keys = shown.value.map((x) => x.key), n = keys.length; if (!n) return
  const what = FILTERS.value.find((f) => f.k === filter.value)?.t.replace(/\s*\(\d+\)$/, '') ?? ''
  if (!(await ask(`Удалить из словаря ${n} ${n % 10 === 1 && n % 100 !== 11 ? 'запись' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? 'записи' : 'записей'}?`, { text: `${filter.value === 'all' ? 'Всё, что в списке' : `Всё, что в списке «${what}»`}, — вместе с историей ответов и силой. Встретятся в уроке снова — появятся заново, как новые.`, ok: 'Удалить', danger: true }))) return
  openKey.value = null
  if (await dropKeys(keys)) { if (!props.items) showToast(`Удалено: ${n}`) } else showToast('Не удалось удалить на сервере — попробуйте ещё раз', null, 'bad')
}
const LV = { weak: { t: 'Слабое', n: 1 }, medium: { t: 'Среднее', n: 2 }, strong: { t: 'Сильное', n: 3 } }
const filter = ref('all'), openKey = ref(null), how = ref(false)
const chartOn = ref((() => { try { return localStorage.getItem('tma.review.chart.v2') === '1' } catch { return false } })())          // 18.11.2026: как в Busuu — сверху баночки, графики свёрнуты (по нажатию «График»)
const view = ref((() => { try { return localStorage.getItem('tma.review.view') || 'piles' } catch { return 'mem' } })())      // «График запоминания» / «Где сейчас слова»
watch(view, (v) => { try { localStorage.setItem('tma.review.view', v) } catch { /* приватный режим */ } })
const VIEWS = [['piles', 'Слова', 'Где сейчас слова'], ['mem', 'Память', 'График запоминания']]      // короткая подпись — чтобы шапка графика была в одну строку; полная — в подсказке
const toggleChart = () => { chartOn.value = !chartOn.value; try { localStorage.setItem('tma.review.chart.v2', chartOn.value ? '1' : '0') } catch { /* приватный режим */ } }
const cfgNow = computed(() => ({ retention: algo.retention, maxDays: algo.maxDays }))
// нажали слово на графике — открыть его строку с кривой памяти
async function pick(key) { filter.value = 'all'; openKey.value = key; await nextTick(); document.querySelector(`[data-rk="${CSS.escape(key)}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }
// весь словарь: слова и фразы — вкладка «Словарь», навыки и темы — «Грамматика и навыки»
const all = computed(() => props.items ?? review.items)
// 24.11.2026: в «Словаре» две сущности — слова (и фразы) и упражнения: у каждого упражнения своя память и срок повторения (ключ screen:…)
const isScreen = (x) => x.kind === 'screen'
const dict = computed(() => { const o = wordsOnly(all.value); for (const [k, x] of Object.entries(all.value)) if (isScreen(x)) o[k] = x; return o }), tags = computed(() => tagsOnly(all.value))
// 30.11.2026: упражнения, которых больше нет в курсах — курс или урок удалены, либо экран пересоздан (у него другой id). Их память остаётся и висит на графике
// «сейчас», хотя повторить их нельзя. Ключ экрана — screen:<курс>:<урок>:<экран>; проверяем по курсам с сервера (только преподаватель, только когда сервер есть).
// Не знаем наверняка (нет сети, ошибка сервера) — не помечаем. Слова и фразы общие для курсов — их не трогаем.
const screenParts = (k) => { const p = k.split(':'); return p.length >= 4 && p[0] === 'screen' ? { c: p[1], l: p[2], s: p.slice(3).join(':') } : null }
const courseIdx = reactive({})              // id курса → 'gone' (404) | { id урока: Set id экранов }
const unitIdx = reactive({})                // id курса → { id урока: название Chapter } — для упражнений, записанных до того, как Chapter стал храниться в записи
let indexing = false
async function indexCourses() {
  if (!canDel.value || indexing || isDemo || !API || !fb) return
  const ids = [...new Set(Object.values(dict.value).filter(isScreen).map(x => screenParts(x.key)?.c).filter(Boolean))].filter(id => !(id in courseIdx))
  if (!ids.length) return
  indexing = true
  try {
    await Promise.all(ids.map(async (id) => {
      try {
        const r = await apiRequest(`/courses/${encodeURIComponent(id)}`)
        if (r.status === 404) courseIdx[id] = 'gone'
        else if (r.ok) {
          const d = await r.json(), un = {}; let cur = ''
          for (const t of d.items ?? []) if (t.type === 'unit') cur = `${t.title ?? ''} ${t.sub ?? ''}`.trim(); else un[t.id] = cur          // Chapter — как в журнале: «название подзаголовок»
          unitIdx[id] = un
          courseIdx[id] = Object.fromEntries((d.items ?? []).map(t => [t.id, new Set((t.steps ?? []).map(st => st.id))]))
        }
      } catch { /* сеть — не знаем, не помечаем */ }
    }))
  } finally { indexing = false }
}
watch(() => Object.keys(dict.value).length, indexCourses, { immediate: true })
const orphanOf = (x) => {
  const p = x.kind === 'screen' ? screenParts(x.key) : null, c = p ? courseIdx[p.c] : undefined
  if (c === undefined) return ''
  if (c === 'gone') return 'курс удалён'
  const l = c[p.l]
  return !l ? 'урок удалён' : l.has(p.s) ? '' : 'экран удалён или пересоздан'
}
const sec = ref((() => { try { return localStorage.getItem('tma.review.sec') || 'words' } catch { return 'words' } })())
watch(sec, (v) => { try { localStorage.setItem('tma.review.sec', v) } catch { /* приватный режим */ } })
const list = computed(() => { const now = Date.now(), cfg = { ...algo }; return Object.values(dict.value).map(x => { const st = stateOf(x, now, cfg); return { ...x, st, lv: st.level, orphan: orphanOf(x) } })
  .sort((a, b) => a.text.localeCompare(b.text, undefined, { sensitivity: 'base' })) })
// словарь для графиков: у упражнений без сохранённого Chapter (старые записи) — Chapter из курсов (преподаватель)
const dictCh = computed(() => Object.fromEntries(Object.entries(dict.value).map(([k, x]) => { if (x.kind !== 'screen' || x.unit) return [k, x]; const p = screenParts(x.key), u = p && unitIdx[p.c]?.[p.l]; return [k, u ? { ...x, unit: u } : x] })))
const count = (lv) => list.value.filter(x => x.lv === lv).length
const shown = computed(() => list.value.filter(x => filter.value === 'all' || (filter.value === 'fav' ? x.fav : filter.value === 'orphan' ? x.orphan : x.kind === filter.value || x.lv === filter.value)))
const orphans = computed(() => list.value.filter(x => x.orphan))
// баночки как в Busuu: высота заливки — доля слов этого уровня; нажал — список только их
const JARS = [['weak', 'слабых', '#e8413c'], ['medium', 'средних', '#ff9600'], ['strong', 'сильных', '#3aa63a']]
const favN = computed(() => list.value.filter(x => x.fav).length)
// «Повторить эти слова»: тренировка из слов, что сейчас в списке (фильтр), — сначала слабые
const toAsk = computed(() => shown.value.filter(askable).sort((a, b) => (a.st.isNew ? -1 : a.st.recall) - (b.st.isNew ? -1 : b.st.recall)))
const prSteps = ref(null)
function practice() { prSteps.value = toAsk.value.slice(0, 10).map((x, n) => ({ id: 'card-' + n, kind: 'card', key: x.key, word: x.text, tr: x.tr, image: x.image, audio: x.audio })) }
const mem = (step) => { const x = review.items[step.key]; return x && (x.f ?? replay(x, { ...algo })) }          // память слова — под четырьмя кнопками плеера
const onPrAnswer = (a) => answerWord(a.step.key, a.grade)
const FILTERS = computed(() => [['all', 'Все'], ['fav', '★ Избранное'], ['word', 'Слова'], ['phrase', 'Фразы'], ['screen', 'Упражнения'], ['weak', 'Слабые'], ['medium', 'Средние'], ['strong', 'Сильные'], ...(orphans.value.length ? [['orphan', 'Нет в курсах']] : [])]
  .map(([k, t]) => ({ k, t: `${t} (${k === 'all' ? list.value.length : k === 'fav' ? favN.value : k === 'orphan' ? orphans.value.length : list.value.filter(x => x.kind === k || x.lv === k).length})` })))
let au = null
const play = (x) => { if (!x.audio) return; au?.pause(); au = new Audio(props.resolve(x.audio, 'audio')); au.play().catch(() => {}) }
const when = (t) => new Date(t).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
// «Очистить удалённые» — убрать из памяти упражнения, которых больше нет в курсах (слова и остальные упражнения не трогаем)
async function cleanOrphans() {
  const keys = orphans.value.map(x => x.key), n = keys.length; if (!n) return
  if (!(await ask(`Очистить упражнения, которых нет в курсах (${n})?`, { text: 'Курс или урок этих упражнений удалён, либо экран пересоздан, поэтому повторить их уже нельзя, а в графике «сейчас» они остаются. Из словаря уйдёт только это; слова, фразы и остальные упражнения не тронем.', ok: 'Очистить', danger: true }))) return
  openKey.value = null; filter.value = 'all'
  if (await dropKeys(keys)) { if (!props.items) showToast(`Убрано: ${n}`) } else showToast('Не удалось убрать на сервере — попробуйте ещё раз', null, 'bad')
}
// «Очистить» — с подтверждением; удаляется весь словарь (и на сервере), прохождение курса не меняется
async function reset() {
  if (!(await ask('Очистить словарь?', { text: 'Все слова и фразы и их сила удалятся — и на сервере, на всех устройствах. Прохождение курса не меняется.', ok: 'Очистить', danger: true }))) return
  openKey.value = null
  if (await resetReview()) showToast('Словарь очищен')
  else showToast('Не удалось очистить на сервере — попробуйте ещё раз', null, 'bad')
}
</script>

<template>
  <div class="rv">
    <div class="secs" role="tablist"><button v-for="[k, t] in [['words', 'Словарь'], ['skills', 'Аналитика прогресса'], ['log', 'Журнал']]" :key="k" role="tab" :aria-selected="sec === k" :class="{ on: sec === k }" @click="sec = k">{{ t }}</button><span class="se"><slot name="end" /></span></div>
    <SkillsPanel v-if="sec === 'skills'" :items="tags" :cfg="cfgNow" :student-id="studentId" />
    <LessonLog v-else-if="sec === 'log'" :student-id="studentId" />
    <template v-else>
    <div class="rcard flat">
      <!-- баночки как в Busuu: сразу видно, сколько слабых / средних / сильных; нажал — список только их -->
      <div v-if="list.length" class="jars">
        <button v-for="[lv, t, c] in JARS" :key="lv" class="jar" :class="{ on: filter === lv }" :title="filter === lv ? 'Показать все' : 'Показать только эти в списке ниже'" @click="filter = filter === lv ? 'all' : lv">
          <span class="jb"><i :style="{ height: (count(lv) / list.length * 100) + '%', background: c }" /></span><span class="jt"><b>{{ count(lv) }}</b>{{ t }}</span>
        </button>
      </div>
      <!-- шапка как над колодой в «Словах»: одна тонкая строка внутри рамки графика — счётчики (нажал — фильтр списка) · фильтр · вкладки графиков · вид · масштаб.
           Счётчики и вкладки — слоты графиков (lead / tabs); графика нет (выключен или словарь пуст) — счётчики отдельной строкой -->
      <template v-if="chartOn && list.length">
        <MemoryChart v-if="view === 'mem'" :items="dictCh" :cfg="cfgNow" tall @pick="pick">
          <template #tabs><div class="vt sm" role="tablist"><button v-for="[k, t, f] in VIEWS" :key="k" role="tab" :aria-selected="view === k" :class="{ on: view === k }" :title="f" @click="view = k">{{ t }}</button></div></template>
        </MemoryChart>
        <ReviewChart v-else :items="dictCh" :cfg="cfgNow" tall @pick="pick">
          <template #lead><span class="cn"><button v-for="(lv, n) in ['weak', 'medium', 'strong']" :key="lv" :class="[lv, { on: filter === lv, z: !count(lv) }]" :title="filter === lv ? 'Показать все' : 'Показать только эти в списке ниже'" @click="filter = filter === lv ? 'all' : lv"><template v-if="n"> · </template><b>{{ count(lv) }}</b> {{ { weak: 'слабых', medium: 'средних', strong: 'сильных' }[lv] }}</button><small v-if="!items && review.sync !== 'local'" class="sy" :class="review.sync" :title="{ loading: 'Загрузка…', synced: 'Сохранено на сервере', error: 'Не сохранено — повторим' }[review.sync]">{{ { loading: '…', synced: '✓', error: 'не сохранено' }[review.sync] }}</small></span></template>
          <template #tabs><div class="vt sm" role="tablist"><button v-for="[k, t, f] in VIEWS" :key="k" role="tab" :aria-selected="view === k" :class="{ on: view === k }" :title="f" @click="view = k">{{ t }}</button></div></template>
        </ReviewChart>
      </template>
      <div v-else class="hdr"><span class="cn"><button v-for="(lv, n) in (list.length ? [] : ['weak', 'medium', 'strong'])" :key="lv" :class="[lv, { on: filter === lv, z: !count(lv) }]" @click="filter = filter === lv ? 'all' : lv"><template v-if="n"> · </template><b>{{ count(lv) }}</b> {{ { weak: 'слабых', medium: 'средних', strong: 'сильных' }[lv] }}</button><small v-if="!items && review.sync !== 'local'" class="sy" :class="review.sync">{{ { loading: 'загрузка…', synced: 'сохранено', error: 'не сохранено — повторим' }[review.sync] }}</small></span></div>
      <div class="hbs"><button class="howb" :aria-expanded="chartOn" @click="toggleChart">График <span>{{ chartOn ? '▴' : '▾' }}</span></button>
      <button class="howb" :aria-expanded="how" @click="how = !how">Как это работает <span>{{ how ? '▴' : '▾' }}</span></button></div>
      <div v-if="how" class="how">
        <p><b>1. Что сюда попадает.</b> Каждое слово и фраза из экранов уроков, которые ты прошёл: «Новое слово», «Подсказка», «Выбери ответ», «Пары», «Собери слово / фразу», «Заполни пропуск», «Повтори». Одно-два слова — это <i>слово</i>, длиннее — <i>фраза</i>. Одинаковые записи (без учёта регистра и точки в конце) — одна строка.</p>
        <p><b>2. Память по FSRS</b> — тот же алгоритм, что в Anki. У слова есть стабильность (за сколько дней вероятность вспомнить падает до 90 %) и сложность. Верный ответ — оценка «Хорошо», ошибка — «Снова». Экраны без проверки («Новое слово», «Подсказка», «Повтори») только знакомят — слово «новое». В «Парах» каждая пара считается отдельно. Повтор в тот же день память почти не растит — укрепляют повторы через паузу.</p>
        <p><b>3. Уровни.</b> Стабильность меньше {{ LV_DAYS.medium }} дней — слабое, {{ LV_DAYS.medium }}–{{ LV_DAYS.strong - 1 }} — среднее, от {{ LV_DAYS.strong }} — сильное. Банки сверху показывают, сколько слов в каждом; нажми банку — список отфильтруется.</p>
        <p><b>4. Когда повторить.</b> Когда вероятность вспомнить упадёт до {{ Math.round(algo.retention * 100) }} % (настройка преподавателя). После первого верного ответа это пара дней, дальше — недели и месяцы.</p>
        <p><b>5. Забывание.</b> Вероятность вспомнить тает каждый день по кривой забывания; ошибка снижает стабильность, и повтор приближается.</p>
        <p><b>6. Ошибка в уроке.</b> Экран повторяется в конце урока, пока не ответишь верно (каждая попытка записывается сюда), и попадает в чекпоинт своей Chapter — чекпоинт собирается сам, когда его открываешь.</p>
        <p><b>7. Чекпоинт.</b> Итог Chapter собирается сам, когда его открываешь: экраны её уроков, где ты ошибался; ошибок не было — до 8 проверяемых заданий из её уроков; в уроках нет проверяемых экранов — чекпоинт проходится кнопкой «Готово — дальше». Пока засчитывается при любом результате (порог 80 % — в планах). </p>
        <p><b>8. Нажми на строку</b> — увидишь историю: где встречалось, верно или ошибка, когда повторить.</p>
        <p><router-link :to="{ name: 'review-algo' }" class="al">Алгоритм повторений — настройки, описание и история ›</router-link></p>
        <p class="nt">Словарь хранится на сервере у каждого ученика (без сети ответы ждут в браузере и уходят потом); преподаватель видит его в карточке ученика → «Review». «Повторить сейчас» — короткая тренировка из слабых слов — следующим шагом.</p>
      </div>
    </div>

    <div class="rcard">
      <div class="rbar">
        <label for="rv-filter">Показать:</label>
        <select id="rv-filter" v-model="filter"><option v-for="f in FILTERS" :key="f.k" :value="f.k">{{ f.t }}</option></select>
        <span class="sp" />
        <slot name="actions" />          <!-- карточка ученика: «Сбросить прогресс» -->
        <button v-if="canDel && orphans.length" class="ghost dsh" title="Упражнения, чьих курсов или уроков уже нет: повторить их нельзя, а в графике «сейчас» они остаются" @click="cleanOrphans">Очистить удалённые ({{ orphans.length }})</button>
        <button v-if="canDel && filter !== 'all' && shown.length" class="ghost dsh" :title="'Удалить из словаря всё, что сейчас в списке'" @click="delShown">Удалить показанные ({{ shown.length }})</button>
        <template v-if="!readonly"><button class="ghost" title="Только для проверки алгоритма" @click="reset">Очистить</button>
        <button class="go" :disabled="!toAsk.length" :title="toAsk.length ? `Короткая тренировка: до 10 слов из списка, сначала слабые` : 'В списке нет слов с переводом или звуком'" @click="practice">Повторить эти слова</button></template>
      </div>
      <p v-if="!list.length && readonly" class="empty">Пока пусто — слова и упражнения появятся, когда ученик пройдёт уроки курса.</p>
      <p v-else-if="!list.length" class="empty">Пока пусто. Пройдите урок курса — слова, фразы и сами упражнения появятся здесь: новые — слабыми, верные ответы делают их сильнее, у каждого — когда повторить.</p>
      <div v-else class="tbl">
        <div class="th"><span /><span>Слово или упражнение</span><span>Перевод · урок</span><span>Сила</span><span /><span /></div>
        <template v-for="x in shown" :key="x.key">
          <div class="tr" :data-rk="x.key" :class="{ on: openKey === x.key }" role="button" tabindex="0" @click="openKey = openKey === x.key ? null : x.key">
            <span class="pic"><img v-if="x.image && resolve(x.image, 'image')" :src="resolve(x.image, 'image')" alt="" /><i v-else :class="{ ex: x.kind === 'screen' }">{{ x.kind === 'phrase' ? 'Фр' : x.kind === 'screen' ? 'Уп' : 'Сл' }}</i></span>
            <span class="w"><button v-if="x.audio" class="pl" title="Послушать" @click.stop="play(x)"><svg viewBox="0 0 24 24"><path d="M8 5.5v13l10.5-6.5z" /></svg></button><span class="wt"><span class="wl"><i v-if="itemKind(x)" class="kt" :style="{ background: kindColor(itemKind(x)) }">{{ itemKind(x) }}</i><span class="wx" :title="x.text">{{ x.kind === 'screen' && screenKind(x) ? screenWord(x) : x.text }}</span><small v-if="x.orphan" class="orp" :title="'Этого упражнения нет в курсах (' + x.orphan + ')' + (x.course || x.lesson ? ' · было: ' + [x.course, x.lesson].filter(Boolean).join(' → ') : '')">нет в курсах</small></span><small v-if="x.tr" class="mt">{{ x.tr }}</small></span></span>
            <span class="t">{{ x.tr }}</span>
            <span class="str" :class="x.lv"><i v-for="n in 3" :key="n" :class="{ f: !x.st.isNew && n <= LV[x.lv].n }" />{{ x.st.isNew ? 'Новое' : LV[x.lv].t }}</span>
            <button v-if="!readonly" class="star" :class="{ on: x.fav }" :aria-pressed="!!x.fav" :title="x.fav ? 'Убрать из избранного' : 'В избранное'" @click.stop="toggleFav(x.key)">★</button><span v-else class="star ro" :class="{ on: x.fav }" :title="x.fav ? 'В избранном у ученика' : ''">{{ x.fav ? '★' : '' }}</span>
            <button v-if="canDel" class="rdl" :title="'Удалить из словаря'" :aria-label="'Удалить «' + x.text + '»'" @click.stop="delWord(x)"><svg viewBox="0 0 24 24"><path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12" /></svg></button><span v-else />
          </div>
          <div v-if="openKey === x.key" class="det">
            <p v-if="x.st.isNew"><b>Новое</b> — только встречалось; первый ответ в уроке запустит отсчёт · {{ x.kind === 'phrase' ? 'фраза' : x.kind === 'screen' ? 'упражнение' : 'слово' }}</p>
            <WordCurve v-if="!x.st.isNew" :item="x" :cfg="cfgNow" />
            <!-- заголовок истории: счёт ответов (остальное — в показателях над графиком) -->
            <p v-if="!x.st.isNew" class="sm">верно {{ x.ok }} · ошибок {{ x.bad }}</p>
            <button v-if="canDel" class="del" @click="delWord(x)"><svg viewBox="0 0 24 24"><path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12" /></svg>Удалить из словаря</button>
            <ul><li v-for="(h, k) in x.hist" :key="k"><span :class="h.ok === null ? 'n' : h.ok ? 'y' : 'x'">{{ h.ok === null ? 'встретилось' : h.ok ? 'верно' : 'ошибка' }}</span>{{ h.ex }}<template v-if="h.lesson"> · {{ h.lesson }}</template><small>{{ when(h.t) }}</small></li></ul>
          </div>
        </template>
      </div>
    </div>
    </template>
    <Teleport to="body"><div v-if="prSteps" class="prc"><LessonPlayer :steps="prSteps" :resolve="resolve" closable close-text="К словарю" track :mem="mem" @answer="onPrAnswer" @close="prSteps = null" /></div></Teleport>
  </div>
</template>

<style scoped>
.del { justify-self: start; display: inline-flex; align-items: center; gap: 6px; border: 0; border-radius: 10px; padding: 6px 11px; background: none; font: inherit; font-size: 12.5px; font-weight: 800; color: #d92d20; cursor: pointer } .del:hover { background: #fdecea } .del svg { width: 15px; height: 15px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round }
.sy { margin-left: 10px; font-size: 12px; font-weight: 800; color: var(--hint); vertical-align: middle } .sy.synced { color: #1fbe78 } .sy.error { color: #ff9600 }
.al { color: #1cb0f6; font-weight: 800; text-decoration: none }
.secs { display: flex; gap: 22px; border-bottom: 1px solid var(--border); width: 100%; max-width: 760px; margin: 0 auto; box-sizing: border-box }
.secs button { all: unset; cursor: pointer; padding: 6px 0 9px; font-size: 16px; font-weight: 800; color: var(--hint); border-bottom: 2.5px solid transparent; margin-bottom: -1px } .secs button.on { color: #1278b0; border-color: #1cb0f6 } .se { margin-left: auto; align-self: center }
.vt { display: flex; border: 1px solid var(--border); border-radius: 6px; background: var(--card); overflow: hidden; width: max-content; max-width: 100%; overflow-x: auto }      /* строго, как переключатели графиков */
.vt button { font: inherit; font-size: 12.5px; font-weight: 600; border: 0; border-radius: 0; padding: 5px 12px; background: none; color: var(--hint); cursor: pointer; white-space: nowrap } .vt button + button { border-left: 1px solid var(--border) } .vt button:hover { color: var(--text) } .vt button.on { background: var(--surface); color: var(--text) }
.hbs { display: flex; gap: 18px; flex-wrap: wrap }
.howb { all: unset; cursor: pointer; margin-top: 4px; font-size: 13px; font-weight: 800; color: #1cb0f6 } .howb span { font-size: 11px }
.how { margin-top: 10px; display: grid; gap: 7px; padding: 12px 14px; border-radius: 12px; background: var(--surface) } .how p { margin: 0; font-size: 13px; line-height: 1.45; color: var(--hint) } .how b { color: #222 } .how .nt { color: #777; font-size: 12px }
.rv { width: 100%; max-width: 760px; margin: 0 auto; display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; min-width: 0 }          /* minmax(0) — на телефоне ничего не распирает за край */
.rcard { min-width: 0; background: var(--card); border-radius: 18px; padding: 18px; box-shadow: 0 1px 0 rgba(0, 0, 0, .04), 0 6px 22px rgba(0, 0, 0, .05); display: grid; gap: 14px }
h2 { margin: 0; font-size: 24px; font-weight: 900 }
/* шапка в одну строку: заголовок · три столбика (высота — доля слов) · вкладки справа */
.rcard.flat { background: none; box-shadow: none; padding: 8px 0 0; gap: 8px }
.hdr { display: flex; align-items: center; gap: 8px 12px; flex-wrap: wrap }
/* счётчики одной строкой: цифра цветом уровня, нажал — список ниже фильтруется */
.cn { display: inline-flex; align-items: baseline; font-size: 12px; font-weight: 700; color: var(--hint); white-space: nowrap }
.cn button { font: inherit; border: 0; padding: 0; background: none; color: inherit; cursor: pointer; white-space: pre } .cn button:hover, .cn button.on { color: var(--text) } .cn button.on { text-decoration: underline; text-underline-offset: 3px }
.cn b { font-weight: 900 } .cn .weak b { color: #d92d20 } .cn .medium b { color: #c2590a } .cn .strong b { color: #2e8b00 } .cn .z b { color: inherit }
.cn .sy { margin-left: 6px; font-size: 11px }
.vt.sm { flex: none } .vt.sm button { font-size: 11.5px; padding: 3px 6px }
.rbar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; font-size: 13px; font-weight: 700 }
.rbar select { width: auto; font: inherit; padding: 5px 8px; border-radius: 9px; border: 1.5px solid var(--border); background: var(--card) }
.sp { flex: 1 }
.go, .ghost { border: 0; border-radius: 12px; padding: 8px 14px; font: inherit; font-weight: 900; cursor: pointer }
.go { background: #1cb0f6; color: #fff } .go:disabled { opacity: .45; cursor: default } .ghost { background: var(--border); color: var(--hint) }
.empty { margin: 0; color: var(--hint); font-weight: 600; font-size: 14px; line-height: 1.45 }
.tbl { display: grid; font-size: 14px }
.th, .tr { display: grid; grid-template-columns: 52px minmax(0, 1.3fr) minmax(0, 1fr) 118px 28px 28px; gap: 10px; align-items: center; padding: 8px 4px; border-bottom: 1px solid var(--border) }
.th { font-size: 12px; font-weight: 700; color: var(--hint) }
.tr { cursor: pointer; border-radius: 10px } .tr:hover, .tr.on { background: var(--surface) }
.pic { width: 52px; height: 36px; border-radius: 7px; overflow: hidden; background: var(--border); display: grid; place-items: center }
.pic img { width: 100%; height: 100%; object-fit: cover } .pic i { font-style: normal; font-size: 11px; font-weight: 900; color: var(--hint) } .pic i.ex { color: #1278b0 }
.w { display: flex; align-items: center; gap: 8px; font-weight: 800; min-width: 0; overflow-wrap: anywhere }
.pl { flex: none; width: 26px; height: 26px; border-radius: 50%; border: 0; background: #1cb0f6; display: grid; place-items: center; cursor: pointer; padding: 0 }
.pl svg { width: 13px; height: 13px; fill: #fff }
.orp { justify-self: start; margin-top: 2px; padding: 1px 7px; border-radius: 6px; background: rgba(217, 45, 32, .12); color: #d92d20; font-size: 10.5px; font-weight: 800; line-height: 1.5 }
.wt { display: grid; min-width: 0 } .mt { display: none; font-size: 12px; font-weight: 600; color: var(--hint) }          /* перевод под словом — на телефоне, где колонки «Перевод» нет */
.wl { display: flex; align-items: center; gap: 6px; min-width: 0 }
.kt { flex: none; padding: 1px 8px; border-radius: 999px; color: #1f2937; font-style: normal; font-size: 12px; font-weight: 800 }          /* kind тегом — как во всплывающем списке графика */
.wl .orp { flex: none; margin: 0 }          /* «нет в курсах» — в той же строке */
.wx { min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis }          /* одна строка с «…» */
.tr.on .wx { white-space: normal }          /* раскрыли строку — текст целиком */
.t { color: var(--hint); font-weight: 600; min-width: 0; overflow-wrap: anywhere }
.str { display: flex; align-items: flex-end; gap: 2px; font-size: 13px; font-weight: 700 }
.str i { width: 4px; border-radius: 1px; background: var(--border) } .str i:nth-child(1) { height: 6px } .str i:nth-child(2) { height: 9px } .str i:nth-child(3) { height: 12px; margin-right: 6px }
.str.weak i.f { background: #ff4b4b } .str.medium i.f { background: #ff9600 } .str.strong i.f { background: #58cc02 }
.det { padding: 8px 12px 12px 66px; display: grid; gap: 6px; font-size: 13px; border-bottom: 1px solid var(--border) }
.det p { margin: 0 } .det p.sm { font-size: 12px; font-weight: 700; color: var(--hint) } .det ul { margin: 0; padding: 0; list-style: none; display: grid; gap: 3px }
.det li { display: flex; gap: 8px; align-items: center; font-weight: 600 } .det li small { margin-left: auto; color: var(--hint) }
.det li span { font-size: 11px; font-weight: 900; padding: 1px 7px; border-radius: 7px; color: #fff } .det .y { background: #58cc02 } .det .x { background: #ff4b4b } .det .n { background: #b5bac1 }
@media (max-width: 520px) {
  .secs { flex-wrap: wrap; column-gap: 16px } .secs button { font-size: 15px } .se { order: -1; flex-basis: 100%; text-align: right }          /* три вкладки — «Алгоритм» строкой над ними */
  .rcard { padding: 14px; gap: 12px } h2 { font-size: 21px }
  .hdr .vt { margin-left: 0 }          /* 21.11.2026: убраны старые мини-баночки (.jar 14×34) — они сплющивали новые баночки на телефоне */
  .rbar .sp { flex-basis: 100%; height: 0 } .rbar .go, .rbar .ghost { flex: 1; padding: 9px 10px }
  .mt { display: block }
  .th, .tr { grid-template-columns: 40px minmax(0, 1fr) 88px 26px 26px } .th span:nth-child(3), .tr .t { display: none } .pic { width: 40px } .det { padding-left: 8px } }
/* баночки (как «Your vocabulary» в Busuu) */
.jars { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; padding: 14px 16px; border-radius: 18px; background: var(--card); box-shadow: 0 1px 0 rgba(0, 0, 0, .04), 0 6px 22px rgba(0, 0, 0, .05) }
.jar { display: flex; align-items: center; gap: 12px; padding: 4px; border: 0; border-radius: 12px; background: none; font: inherit; color: var(--text); text-align: left; cursor: pointer } .jar:hover, .jar.on { background: var(--surface) }
.jb { position: relative; flex: none; width: 62px; height: 82px; border-radius: 8px; box-shadow: inset 0 0 0 1.5px var(--border); background: var(--card); overflow: hidden } .jb i { position: absolute; left: 0; right: 0; bottom: 0; min-height: 3px }
.jt { display: grid; font-size: 14px; font-weight: 700; color: var(--hint) } .jt b { font-size: 26px; font-weight: 800; color: var(--text); line-height: 1.1 }
.rdl { width: 26px; height: 26px; padding: 0; border: 0; border-radius: 7px; background: none; display: grid; place-items: center; color: #c4c8cd; cursor: pointer; opacity: 0; transition: opacity .12s }
.rdl svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round }
.tr:hover .rdl, .tr.on .rdl, .rdl:focus-visible { opacity: 1 } .rdl:hover { color: #d92d20; background: #fdecea }
@media (hover: none) { .rdl { opacity: 1 } }          /* телефон: наведения нет — корзина видна всегда */
.dsh { color: #d92d20 !important }
.star { width: 26px; height: 26px; padding: 0; border: 0; background: none; font-size: 19px; line-height: 1; color: #cfd3d8; cursor: pointer } .star.on { color: #ff9600 } .star:hover:not(.ro) { color: #ffb84d } .star.ro { cursor: default; display: grid; place-items: center }
/* тренировка «Повторить эти слова» — во весь экран, как урок */
.prc { position: fixed; inset: 0; z-index: 3000; display: grid; background: var(--card); overflow: auto }
@media (max-width: 600px) { .jars { gap: 4px; padding: 10px } .jar { gap: 8px; padding: 6px 4px } .jb { width: 30px; height: 42px; border-radius: 6px } .jt { font-size: 12px; line-height: 1.2 } .jt b { font-size: 20px } }      /* телефон: баночка слева, цифра и подпись справа — три в ряд */
@media (max-width: 340px) { .jar { flex-direction: column; align-items: flex-start; gap: 4px } }
</style>
