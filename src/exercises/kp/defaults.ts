// «Ответ по смыслу» (kind: 'kp') — единственное упражнение этого типа (бывшее kpblurtext5, «Live · текст под блюром · прямое совпадение»).
// Эталон показан текстом под размытием; ученик отвечает голосом, слова эталона открываются по совпадению с двумя расшифровками его речи
// (Live и Transcribe Live, kp/cover.js). Live — только стенографист: эталона у него нет, он присылает польскую запись услышанного (функция heard).
//
// Всё, что уходит в модель, — из JSON экрана, с умолчаниями здесь. kpCfg(step) — действующие настройки (умолчания кода ← настройки
// упражнения в курсе, src/exercises/presets.ts ← свои поля экрана); kpShown — что из них показать в JSON; kpFields — из JSON оставить
// только отличия от умолчаний (их и храним в экране и на сервере).
// В шаблонах: {question} — вопрос, {reference} — эталон без разметки, {topic} — тема, {lang} — язык словами (польский), {langHow} — по-польски.
// Имена полей ballPrompt и ballTool сохранены: они уже лежат в сохранённых экранах и настройках курсов.

import { same } from '../../utils/overlay'
import { presetFor } from '../presets'

export const PASS = 60                                    // зачёт — от 60 % (рекомендация курса: 60–70 % «идеального» ответа — уже хорошо)
export const TOPIC = 'подготовка к собеседованию на Карту поляка'
/** язык упражнения — польский, зашит в тип (pl-kpblurtext5); в JSON его нет */
export const LANG = 'pl-PL'
export const LANG_RU = 'польский'
export const LANG_HOW = 'по-польски'
/** id шаблона упражнения (src/utils/lesson.ts TEMPLATES, настройки курса, тип «pl-kpblurtext5») */
export const KP_TPL = 'kpblurtext5'

export interface KpCfg {
  pass: number
  lang: string
  topic: string          // тема — в промпте меткой {topic}
  ballPrompt: string     // системная инструкция Live-сессии (стенографист)
  ballTool: string       // описание функции heard (что модель читает о ней)
  request: Record<string, any>          // свои поля запросов в API поверх собранных: ballLive — Live-сессия (utils/overlay.js)
}

/** Live — только стенографист: эталона у него нет, сверки нет. После каждой паузы он вызывает heard и присылает польскую запись услышанного
 *  латиницей; слова эталона в ней и в тексте Transcribe ищет приложение (kp/cover.js, directCover) */
export const BALL = {
  ballPrompt: 'Ты — стенографист устного упражнения ({topic}, {lang} язык). Ты НИЧЕГО не говоришь и не пишешь ученику: весь твой ответ — только вызов функции heard, его читает приложение.\n\n' +
    'Ученик отвечает на вопрос устно, говорит непрерывно и с акцентом — это {lang} язык, не русский. После каждой его паузы вызови heard: text — дословная запись того, ' +
    'что он сказал после прошлого вызова, ТОЛЬКО {langHow} и только латинскими буквами ({lang} орфография с диакритикой), без перевода и без кириллицы. ' +
    'Пиши как услышал: ошибки ученика не исправляй, ничего не пересказывай, не добавляй и не додумывай; неразборчивое пропусти. ' +
    'Уже записанное в прошлых вызовах не повторяй. Речи нет (тишина, шум) — text пустая строка. Отвечай мгновенно, одним вызовом; не говори и не пиши ничего, кроме вызова функции.',
  ballTool: 'Записать дословно, что ученик сказал после прошлого вызова: только по-польски, латиницей, без перевода и без кириллицы',
}
const TEXTS = ['ballPrompt', 'ballTool'] as const

const okPass = (v: unknown): v is number => Number.isInteger(v) && (v as number) > 0 && (v as number) <= 100
/** текстовые поля: свои у экрана — как есть, даже пустые (стёрли в JSON — значит пусто, умолчание не подставляем) */
const own = (s: any, k: string) => (typeof s?.[k] === 'string' ? (s[k] as string) : undefined)

/** Умолчания кода, свои поля поверх (без настроек курса) */
function kpCode(s: any): KpCfg {
  return {
    pass: okPass(s?.pass) ? s.pass : PASS, lang: LANG, topic: own(s, 'topic')?.trim() || TOPIC,
    ballPrompt: own(s, 'ballPrompt') ?? BALL.ballPrompt, ballTool: own(s, 'ballTool') ?? BALL.ballTool,
    request: s?.request && typeof s.request === 'object' && !Array.isArray(s.request) ? s.request : {},
  }
}
/** Действующие настройки экрана: умолчания кода ← настройки упражнения в курсе ← свои поля экрана */
export function kpCfg(s: any): KpCfg {
  const mine: any = {}
  for (const [k, v] of Object.entries(s ?? {})) if (v !== undefined && v !== null) mine[k] = v
  return kpCode({ ...presetFor(KP_TPL, s?.pv), ...mine })          // pv — пресет типа (kpblurtext5-2)
}

/** Что показывать в JSON экрана — ровно то, что уходит в модель */
export function kpShown(s: any): Partial<KpCfg> {
  const c = kpCfg(s)
  return { ballPrompt: c.ballPrompt, ballTool: c.ballTool, pass: c.pass, topic: c.topic, request: c.request }
}

/** Поля экрана из JSON: только отличия от действующих умолчаний (код ← курс) и только верного вида */
export function kpFields(raw: any): Partial<KpCfg> {
  const o: any = {}
  if (!raw || typeof raw !== 'object') return o
  const x: any = kpCode(raw), d: any = kpCfg({})          // x — значения JSON (неверные — умолчания кода), d — что было бы без своих полей
  for (const k of ['pass', 'topic', 'request', ...TEXTS]) {
    if (raw[k] === undefined) continue
    if (!same(x[k], d[k])) o[k] = x[k]
  }
  return o
}

/** Подставить {question}, {reference}, {topic}, {lang}, {langHow} в шаблон */
export const fill = (t: string, v: Record<string, unknown>) => t.replace(/\{(question|reference|lang|langHow|topic)\}/g, (m, k) => (k in v ? String(v[k] ?? '') : m))
/** Перед отправкой в модель: во всех текстах настроек — {lang} (польский), {langHow} (по-польски), {topic}. Остальные метки не трогаем */
export function kpReady(c: KpCfg): KpCfg {
  const v = { lang: LANG_RU, langHow: LANG_HOW, topic: c.topic || TOPIC }
  const o: any = { ...c }
  for (const [k, x] of Object.entries(o)) if (typeof x === 'string' && k !== 'lang' && k !== 'topic') o[k] = fill(x, v)
  return o
}

/** умолчания кода (без настроек курса) — от них считаются отличия настроек упражнения курса (presetJson.ts) */
export const kpDefaults = (s?: any): KpCfg => kpCode(s ?? {})
