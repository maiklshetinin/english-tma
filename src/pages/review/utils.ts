// Review (как в Busuu): слова и фразы, которые ученик встретил в уроках курса, и как хорошо он их помнит.
// Память считает FSRS (Free Spaced Repetition Scheduler, библиотека ts-fsrs — тот же алгоритм, что в Anki с 23.10):
//  • у слова две величины — стабильность S (за сколько дней вероятность вспомнить падает до 90 %) и сложность D (1–10);
//  • верный ответ — оценка «Хорошо», ошибка — «Снова»; экраны без проверки («Новое слово», «Подсказка», «Повтори») только
//    знакомят со словом (оценки нет); в «Парах» каждая пара — отдельный ответ;
//  • вероятность вспомнить сейчас — по кривой забывания R(t, S); следующий повтор — когда R упадёт до «желаемого
//    запоминания» (настройка преподавателя, по умолчанию 90 %), но не дальше «максимального интервала».
// Уровни по стабильности: < 3 дн — слабое, 3–20 дн — среднее, от 21 дн — сильное (как «зрелые» карточки в Anki).
// Здесь только расчёт (без хранения) — чтобы было легко проверить тестами.
import { fsrs, generatorParameters, createEmptyCard, forgetting_curve, Rating, State, type Card, type FSRS } from 'ts-fsrs'
import { KINDS, type Step } from '../../utils/lesson'
import { defOf } from '../../exercises/defs'          // перенесённые упражнения сами говорят, какие слова они кладут в Review (words)

const DAY = 86_400_000

/** Настройки алгоритма (меняет преподаватель: «Алгоритм повторений»; хранятся на сервере) */
export interface AlgoCfg { retention: number; maxDays: number; deckRetention: number; deckMaxDays: number }      // deck… — для колод (карточек)
export const ALGO_DEFAULT: AlgoCfg = { retention: 0.9, maxDays: 36500, deckRetention: 0.9, deckMaxDays: 36500 }
export const ALGO_LIMITS = { retention: [0.7, 0.97] as const, maxDays: [7, 36500] as const }
/** Пороги уровней по стабильности памяти (дни) */
export const LV_DAYS = { medium: 3, strong: 21 }

const cache = new Map<string, FSRS>()
/** steps — шаги изучения как в Anki и «Словах» (1 мин → 10 мин, после ошибки 10 мин): у экранов упражнений; у слов, навыков и тем — как раньше, только дни */
export function schedulerOf(cfg: Pick<AlgoCfg, 'retention' | 'maxDays'> = ALGO_DEFAULT, steps = false): FSRS {
  const k = cfg.retention + '/' + cfg.maxDays + (steps ? '/s' : '')
  let f = cache.get(k)
  if (!f) cache.set(k, f = fsrs(generatorParameters({ request_retention: cfg.retention, maximum_interval: cfg.maxDays, enable_fuzz: false,
    ...(steps ? { enable_short_term: true, learning_steps: ['1m', '10m'], relearning_steps: ['10m'] } : { enable_short_term: false }) })))
  return f
}
const W = schedulerOf().parameters.w                                       // веса FSRS-6 (их 21; последний — форма кривой забывания)

export type RKind = 'word' | 'phrase' | 'skill' | 'topic' | 'screen'      // skill / topic — навык и тема грамматики (utils/skills.ts)
export type RLevel = 'weak' | 'medium' | 'strong'
/** Оценка FSRS, как на кнопках в «Словах»: 1 Снова, 2 Трудно, 3 Хорошо, 4 Легко */
export type RGrade = 1 | 2 | 3 | 4
export interface RHist { t: number; ok: boolean | null; ex: string; lesson?: string; g?: RGrade; sec?: number }      // sec — время выполнения, с (только у упражнений); g — оценка 1–4, если ответ оценивал сам ученик (нет — Хорошо / Снова по ok)
/** Память слова по FSRS: стабильность (дни), сложность 1–10, последний ответ (мс), ответов, провалов, состояние (1 изучение, 2 повторение, 3 переучивание) */
export interface RMem { s: number; d: number; last: number; n: number; l: number; st: number; step?: number; due?: number }          // step, due — только у экранов (kind 'screen'): шаг изучения и когда карточка подойдёт, мс — как в «Словах»
export interface RItem {
  key: string; kind: RKind; text: string; tr: string; image?: string; audio?: string
  s: number; due: number; seen: number; ok: number; bad: number; hist: RHist[]
  course?: string; lesson?: string
  ek?: string; unit?: string      // только у упражнений (kind 'screen'): kind упражнения (kp, talk…) и название Chapter — для тега и пути «курс › Chapter › kind», как в журнале
  courseId?: string          // слово выбрано учеником в этом курсе
  f?: RMem                       // нет — слово только встречалось (без проверки) или запись старая (тогда память пересчитаем из истории)
  fav?: true                     // «Избранное»: закладка на экране «Новое слово» или звёздочка в словаре
}
/** Что проверял экран: слово / фраза + как ответили (true / false; null — только показали, без оценки) */
export interface RHit { text: string; tr?: string; image?: string; audio?: string; kind?: RKind; key?: string; ek?: string; unit?: string; ok: boolean | null; g?: RGrade; sec?: number; steps?: boolean }      // key — свой ключ (у навыков и тем); g — оценка 1–4 от ученика (ok при ней = g > 1)

const clean = (v?: string) => (v ?? '').replace(/\s+/g, ' ').trim()
export const keyOf = (text: string) => clean(text).toLowerCase().replace(/[’‘`]/g, "'").replace(/[.!?…,;:]+$/g, '')
/** Слово — одно-два слова («Hello!», «a może…», «…a ty?», «to read»); длиннее — фраза (как в словаре Busuu) */
export const kindOf = (text: string): RKind => (clean(text).split(' ').length <= 2 ? 'word' : 'phrase')

/** Слова и фразы экрана + результат ответа. ok — экран решён верно; wrong — номера неверных пар (для «Пар») */
export function hitsOf(s: Step, res: { ok?: boolean | null; wrong?: number[] } = {}): RHit[] {
  const ok = res.ok ?? null, out: RHit[] = []
  const add = (h: RHit) => { if (clean(h.text)) out.push({ ...h, text: clean(h.text), tr: clean(h.tr) }) }
  const dw = defOf(s.kind)?.words; if (dw) for (const h of dw(s, res)) add(h)          // слова экрана — из его def.ts (intro, tip, choice, pairs, order, gap, speak)
  return out
}

const cardOf = (m: RMem): Card => ({ due: new Date(m.due ?? m.last), stability: m.s, difficulty: m.d, elapsed_days: 0, scheduled_days: 0, learning_steps: m.step ?? 0,
  reps: m.n, lapses: m.l, state: m.st as State, last_review: new Date(m.last) })
const memOfCard = (c: Card, t: number, steps = false): RMem => ({ s: Math.round(c.stability * 1000) / 1000, d: Math.round(c.difficulty * 1000) / 1000, last: t, n: c.reps, l: c.lapses, st: c.state, ...(steps ? { step: c.learning_steps, due: c.due.getTime() } : {}) })

/** Один ответ: память до (нет — первое знакомство) → память после */
export function rate(m: RMem | undefined, ok: boolean | RGrade, t: number, cfg: Pick<AlgoCfg, 'retention' | 'maxDays'> = ALGO_DEFAULT, steps = false): RMem {
  const at = m ? Math.max(t, m.last) : t
  const card = m ? cardOf(m) : createEmptyCard(new Date(at))
  const g: RGrade = ok === true ? 3 : ok === false ? 1 : ok          // верно / неверно — «Хорошо» / «Снова» (как было); число — оценка ученика
  return memOfCard(schedulerOf(cfg, steps).next(card, new Date(at), g as Rating).card, at, steps)
}
const GRADE_NAME = ['', 'Снова', 'Трудно', 'Хорошо', 'Легко']
export const gradeName = (g: RGrade) => GRADE_NAME[g]
/** Подписи под четырьмя кнопками (экран, со всеми шагами изучения): когда подойдёт при каждой оценке — минуты, пока карточка на шаге, иначе дни */
export function previewOf(m: RMem | undefined, t: number, cfg: Pick<AlgoCfg, 'retention' | 'maxDays'> = ALGO_DEFAULT): { g: RGrade; minutes: number; days: number }[] {
  const at = m ? Math.max(t, m.last) : t, card = m ? cardOf(m) : createEmptyCard(new Date(at)), rec = schedulerOf(cfg, true).repeat(card, new Date(at)) as any
  return ([1, 2, 3, 4] as RGrade[]).map(g => {
    const c: Card = rec[g].card, step = c.state === State.Learning || c.state === State.Relearning
    return { g, minutes: step ? Math.max(1, (c.due.getTime() - at) / 60_000) : 0, days: step ? 0 : Math.max(1, Math.round(c.scheduled_days)) }
  })
}
/** Что будет после каждой из четырёх оценок (подсказка на кнопках): когда вернётся, какими будут кнопки в тот раз и сроки,
 *  если дальше каждый раз «Хорошо». Считаем, что повторяют вовремя — ровно в срок. Ничего не записывает */
export function forecastOf(m: RMem | undefined, t: number, cfg: Pick<AlgoCfg, 'retention' | 'maxDays'> = ALGO_DEFAULT) {
  return previewOf(m, t, cfg).map(o => {
    let x = rate(m, o.g, t, cfg, true)
    const due = x.due!, next = previewOf(x, due, cfg), then: { minutes: number; days: number }[] = []
    for (let k = 0; k < 3; k++) { const p = previewOf(x, x.due!, cfg)[2]; then.push({ minutes: p.minutes, days: p.days }); x = rate(x, 3, x.due!, cfg, true) }
    return { ...o, due, next, then }
  })
}
/** Записи до FSRS: память — из истории ответов (она хранится от новых к старым) */
export function replay(x: Pick<RItem, 'hist'> & { kind?: RKind }, cfg: Pick<AlgoCfg, 'retention' | 'maxDays'> = ALGO_DEFAULT): RMem | undefined {
  let m: RMem | undefined
  for (const h of [...x.hist].reverse()) if (h.ok !== null) m = rate(m, h.g ?? h.ok, h.t, cfg, x.kind === 'screen')
  return m
}
export const memOf = (x: Pick<RItem, 'f' | 'hist'> & { kind?: RKind }): RMem | undefined => x.f ?? replay(x)

/** Интервал (дни), через который вероятность вспомнить упадёт до желаемой */
export const intervalOf = (stab: number, cfg: Pick<AlgoCfg, 'retention' | 'maxDays'> = ALGO_DEFAULT) => schedulerOf(cfg).next_interval(stab, 0)
/** Вероятность вспомнить (0–1) через t дней после ответа при стабильности stab — кривая забывания FSRS */
export const recallAt = (stab: number, days: number) => forgetting_curve(W, Math.max(0, days), stab)
export const levelOf = (stab: number): RLevel => (stab < LV_DAYS.medium ? 'weak' : stab < LV_DAYS.strong ? 'medium' : 'strong')

export interface RState { level: RLevel; recall: number | null; stab: number; due: number | null; ivl: number | null; isNew: boolean; failed: boolean; learn?: boolean }          // learn — экран на шаге изучения: вернётся по шагу (минуты), а не «сразу после ошибки»
/** Сколько после ошибки показываем «не вспомнил» вместо процента (сразу после любого ответа FSRS даёт 100 % — после ошибки это сбивает) */
export const FAIL_SHOW = 3_600_000
/** Слово сейчас: уровень, вероятность вспомнить (%), стабильность, когда повторить (по текущим настройкам) */
export function stateOf(x: Pick<RItem, 'f' | 'hist'> & { kind?: RKind }, now = Date.now(), cfg: Pick<AlgoCfg, 'retention' | 'maxDays'> = ALGO_DEFAULT): RState {
  const m = memOf(x)
  if (!m) return { level: 'weak', recall: null, stab: 0, due: null, ivl: null, isNew: true, failed: false }
  const ivl = intervalOf(m.s, cfg)
  const h = x.hist.find(e => e.ok !== null), failed = !!h && h.ok === false && now - h.t < FAIL_SHOW
  return { level: levelOf(m.s), recall: Math.round(recallAt(m.s, (now - m.last) / DAY) * 100), stab: m.s, due: m.due ?? m.last + ivl * DAY, ivl, isNew: false, failed, learn: m.due != null && (m.st === State.Learning || m.st === State.Relearning) }
}

/** Записать ответы экрана в словарь (меняет items на месте). ctx — название упражнения, урока, курса */
export function applyHits(items: Record<string, RItem>, hits: RHit[], ctx: { ex: string; lesson?: string; course?: string }, now = Date.now(), cfg: Pick<AlgoCfg, 'retention' | 'maxDays'> = ALGO_DEFAULT) {
  for (const h of hits) {
    const key = h.key ?? keyOf(h.text); if (!key) continue
    let x = items[key]
    if (!x) x = items[key] = { key, kind: h.kind ?? kindOf(h.text), text: h.text, tr: h.tr ?? '', image: h.image, audio: h.audio, s: 0, due: now, seen: now, ok: 0, bad: 0, hist: [], course: ctx.course, lesson: ctx.lesson }
    if (!x.tr && h.tr) x.tr = h.tr
    if (!x.image && h.image) x.image = h.image
    if (!x.audio && h.audio) x.audio = h.audio
    if (h.ok !== null) {
      const steps = x.kind === 'screen' || !!h.steps          // шаги изучения («как в карточках») — у экранов упражнений и ответов на карточке слова
      if (!x.f) { const m = replay(x, cfg); if (m) x.f = m }
      x.f = rate(x.f, h.g ?? h.ok, now, cfg, steps)
      x.due = x.f.due ?? x.f.last + intervalOf(x.f.s, cfg) * DAY
      x.s = Math.round(recallAt(x.f.s, 0) * 100)                 // для старых версий сайта: «сила» = вероятность вспомнить сразу после ответа
      if (h.ok) x.ok++; else x.bad++
    }
    if (h.ek) x.ek = h.ek; if (h.unit) x.unit = h.unit          // у упражнения — kind и Chapter; при каждом ответе обновляем (старые записи заполнятся сами)
    x.seen = now
    x.hist = [{ t: now, ok: h.ok, ex: ctx.ex, lesson: ctx.lesson, ...(h.g ? { g: h.g } : {}), ...(h.sec != null ? { sec: h.sec } : {}) }, ...x.hist].slice(0, 20)
  }
  return items
}
/** kind упражнения в словаре (kp, talk…): записан в ek; у старых записей — по названию в начале текста («Ответ по смыслу · …») */
const kindByName = (n: string): string => (n === 'Собери слово' ? 'order' : n === 'Карточка' ? 'card' : Object.keys(KINDS).find((k) => KINDS[k as keyof typeof KINDS].t === n) ?? '')
export const screenKind = (x: Pick<RItem, 'ek' | 'text'>): string => x.ek || kindByName(x.text.split(' · ')[0])
/** kind упражнения у записи словаря: у экрана — свой; у слова и фразы — упражнение, где оно встретилось в последний раз (ek), у старых — по названию в истории ответов;
 *  слово, которое ученик выделил сам («Выбрано в уроке»), повторяется карточкой — card */
export const itemKind = (x: Pick<RItem, 'ek' | 'text' | 'kind' | 'hist'>): string => {
  if (x.kind === 'screen') return screenKind(x)
  if (x.ek) return x.ek
  for (const h of x.hist) { const k = kindByName(h.ex); if (k) return k }          // новые сверху; «Выбрано в уроке» пропускаем
  return 'card'          // своё слово (выбрано в уроке) — в «Повторении» и тренировке это карточка
}
/** Вопрос упражнения без названия вида в начале (название теперь — тегом) */
export const screenWord = (x: Pick<RItem, 'text'>): string => { const i = x.text.indexOf(' · '); return i > 0 ? x.text.slice(i + 3) : x.text }
export const exName = (s: Step) => (s.kind === 'order' && s.by === 'letters' ? 'Собери слово' : KINDS[s.kind]?.t ?? s.kind)

// 11.12.2026: цвет kind упражнения — один на журнал и «Повторение»: kp — серый, card / screen — голубой, остальные — из палитры по названию kind (один kind — всегда один цвет)
const KIND_PAL = ['#ffd166', '#7ee787', '#ff9ec4', '#5eead4', '#ffb067', '#c4b5fd']
export const kindColor = (kind?: string): string => {
  const k = String(kind || 'screen')
  if (k === 'kp') return '#d5d9e0'
  if (k === 'card' || k === 'screen') return '#8fdcff'
  let h = 0
  for (const c of k) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return KIND_PAL[h % KIND_PAL.length]
}
