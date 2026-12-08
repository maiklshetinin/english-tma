// Интерактивный урок (как в Busuu): задание курса «Урок» (и «Слова», «Домашка», «Тест») — это свой маленький рельс экранов.
// Экраны идут по порядку, последний пункт рельса всегда «Итог урока» (его не двигают и не удаляют — он не хранится в steps).
//  • intro  — «Новое слово»: своё видео / фото / аудио или карточка из колоды; слово, перевод, пример.
//  • choice — «Выбери ответ»: вопрос на слух или переводом, варианты картинками или текстом (2–4), один верный.
//  • pairs  — «Пары»: соединить слово с переводом (2–6 пар).
//  • order  — «Собери фразу»: слова фразы вразброс, ученик ставит их по порядку (звук, перевод, пояснение).
//  • tip    — «Подсказка»: мини-правило текстом (**жирное** — выделить) и табличка фраз с переводом и озвучкой (в opts).
//  • speak  — «Повтори за диктором»: видео (или фото со звуком) и фраза; ученик записывает себя и слушает.
//  • gap    — «Заполни пропуск»: фраза с пропуском в [квадратных скобках]; есть варианты (opts) — выбрать плашку, нет — вписать самому.
//  • answer — «Ответь на вопрос»: фото и вопрос, подсказка; ученик отвечает устно (запись) или письменно, пример ответа — в tr.
//  • odd    — «Найди лишнее» (книжный, экспериментальный): плитки слов (opts, цвет k), одна лишняя — ans; пояснение — note.
//  • kp     — «Ответ по смыслу» (Karta Polaka, 19.11.2026): вопрос (text) и эталон (ideal); ученик надиктовывает ответ в поле, Gemini
//             сверяет по смыслу через мост с чатом (utils/ai.js, server/ai.ts) — процент, «Не прозвучало», короткий отзыв; от 60 % — верно.
//  • sort   — «Распредели по колонкам» (книжный, экспериментальный): 2–3 колонки (cols), фразы (items: w, c — колонка, k — цвет).
// «Аудиотест» — это «Выбери ответ» с фото вопроса (image) и звуком поверх, ответы текстом (шаблон в TEMPLATES).
// Файл в поле image / audio / video: https-ссылка (фото и озвучка карточек), ключ файла курса в S3 (t/…/c/…)
// или «idb:<id>» — файл пока только в этом браузере (без сервера или до загрузки), на сервер такой не уходит.

import { talkFields, talkCfg, type EndSens } from '../exercises/talk/defaults'
import { kpFields, kpShown } from '../exercises/kp/defaults'
import { mfClean, mfFields, mfTpl, MF_OPTS } from '../exercises/mf/data'
import { MF_TPL } from '../exercises/mf/tpl'
import { defOf } from '../exercises/defs'          // перенесённые упражнения: их тип описан в своей папке, а не тут — exercises/README.md
import { shuffle, fish } from '../exercises/_core/util'
import { OPT } from '../exercises/choice/model'

export type StepKind = 'intro' | 'choice' | 'pairs' | 'order' | 'tip' | 'speak' | 'gap' | 'answer' | 'sort' | 'odd' | 'kp' | 'talk' | 'stt' | 'mf'
export interface Opt { w: string; t?: string; image?: string; audio?: string; k?: string }
export interface SortItem { w: string; c: number; k?: string; a?: string; ex?: boolean }          // «Заполни таблицу» (tw): a — что вписать (bag → bags, варианты через /), ex — образец (зачёркнут в банке, вписан в таблицу)
export interface Pair { a: string; b: string }
export interface Step {
  src?: Record<string, unknown>;          // 26.11.2026: «Исходник» — объект экрана, как его перетащили / вставили JSON-ом
  id: string; kind: StepKind
  word?: string; tr?: string; ex?: string; exTr?: string            // «Новое слово»
  image?: string; audio?: string; video?: string; exAudio?: string   // свои файлы или из карточки (в «Выбери ответ» audio — свой звук вопроса; exAudio — озвучка примера)
  ask?: 'audio' | 'tr'; show?: 'pics' | 'text'; opts?: Opt[]; ans?: number   // «Выбери ответ»
  pairs?: Pair[]                                                     // «Пары»
  phrase?: string; note?: string; by?: 'letters'                     // by: 'letters' — «Собери слово»: по буквам, а не по словам
                                     // «Собери фразу»: фраза (слова через пробел), перевод — в tr, пояснение
  text?: string                                                      // «Подсказка»: текст правила; фразы с переводом и звуком — в opts; «Ответь на вопрос»: вопрос
  ideal?: string                                                     // «Ответ по смыслу»: эталон; оформление как в домашке: **жирный**, ==оранжевый термин==, _курсив_, «• » — пункт (чату уходит без разметки)
  star?: boolean; n?: number; autoplay?: boolean; engine?: 'api' | 'live'; model?: string                                         // «Ответ по смыслу»: красная звезда (знать обязательно) и номер вопроса, как в домашке
  look?: 'lines' | 'cards'; plain?: boolean                          // «Ответ по смыслу»: вид (нет — как PDF), эталон без выделений
  prompt?: string; pass?: number                                     // «Ответ по смыслу»: свой промпт для чата и порог зачёта, % (нет — общие, utils/ai.js)
  min?: number                                                       // сколько минут примерно уходит на экран (нет — по типу экрана, KIND_MIN)
  head?: string                                                      // своё задание вверху экрана вместо стандартного (конструктор упражнений)
  tn?: string; td?: string                                           // своё упражнение из конструктора: название и описание плитки (вместо шаблона)
  bk?: string; bn?: number; bs?: 'page'                                           // из какого задания учебника (BOOK) — группа «Тест · упражнения Насти»; bn — свой номер задания, как в книге
  lang?: 'pl-PL' | 'en-US' | 'en-GB' | 'es-ES'; voice?: string                // «Транскрипция»: язык (нет — польский); «Разговор с Gemini»: голос Live-модели (нет — Kore)
  pv?: number          // пресет типа (24.11.2026): настройки «talkexam-2» из курса поверх базовых — src/exercises/presets.ts
  ball?: boolean; ballLive?: boolean; ballV2?: boolean; ballFix?: boolean; ballText?: boolean; ballSess?: boolean; ballFlow?: boolean; ballStt?: boolean; ballTr?: boolean;          // ballTr — kpblurtext5: «прямое совпадение» (05.12.2026): слова эталона ищем прямо в расшифровках Live и Transcribe, без кусков от Live и без проверок; ballStt — «поток + Transcribe» (02.12.2026): вторая расшифровка речи; ballV2 — «шар Live · новый вид» (25.11.2026, тест): вопрос и процент в окне шара, темы на весь экран
  keys?: { label: string; words: string[] }[]          // «Ответ по смыслу · шар» (24.11.2026, тест): шар смысловых блоков; keys — свои блоки (иначе Gemini нарежет эталон)
  dic?: 'file'                                                         // «Ответ по смыслу · целым аудио» (тест): диктовка целой записью, не потоком
  exam?: boolean                                                      // «Собеседование · рация» (24.11.2026): консул спрашивает вопрос экрана (text), сверяет с эталоном (ideal); шаблон talkexam
  busuu?: boolean                                                     // копия «Разговор · рация» для вкладки «Как в Busuu» (22.11.2026): свой шаблон talkptt2 и свои общие настройки курса
  vn?: boolean                                                        // «Рация · голосовые» (24.11.2026, тест): реплики ученика — голосовыми как в Telegram, без распознавания
  ptt?: boolean                                                       // «Разговор · рация» (тест): нажал — говоришь, нажал — Gemini отвечает
  avatar?: boolean                                                    // «Разговор с персонажем» (тест): над разговором — анимированный персонаж, рот по голосу Gemini
  lock?: string; opener?: string; silenceMs?: number; endSens?: EndSens; temperature?: number; noiseSuppression?: boolean   // «Разговор с Gemini»: замок языка, первая реплика, пауза до «договорил», чувствительность конца речи, температура, шумодав (нет — умолчания, exercises/talk/defaults.ts)
  format?: string; message?: string; thinking?: boolean; livePrompt?: string; liveAsk?: string; liveMore?: string; discussPrompt?: string; discussOpener?: string; liveTool?: string; liveModel?: string; discussNone?: string; sttPrompt?: string; sttAsk?: string   // (21.11.2026: + описание функции оценки, Live-модель, «ничего не упущено», промпт и просьба расшифровки «целым аудио») «Ответ по смыслу · Gemini API»: промпты и настройки моделей проверки (нет — умолчания, exercises/kp/defaults.ts)
  mode?: string; no?: string; who?: string; post?: string; two?: boolean; inl?: boolean; copy?: boolean; below?: boolean; hints?: string[]          // «Красный Мерфи» (25.11.2026) — exercises/mf/data.ts
  banks?: { t: string; w: string[]; x: string[] }[]
  cols?: { t: string }[]; items?: SortItem[]; mix?: boolean; hint?: boolean; tw?: boolean; rows?: number | any[]; cs?: boolean; noEx?: boolean   // tw — «Заполни таблицу» (Настя, 18.11.2026): rows — строк, cs — с учётом регистра, noEx — без образцов; «Распредели по колонкам» / «Найди лишнее»: mix: false — не перемешивать, hint: false — без подсказки
}

/** Задания курса, в которые можно собрать экраны */
export const INTERACTIVE = ['lesson', 'checkpoint', 'words', 'hw', 'test']
export const STEPS_MAX = 40, OPTS_MAX = 4, PAIRS_MAX = 6, ODD_MAX = 6, SORT_MAX = 30, TW_ROWS_MAX = 8, GAP_OPTS_MAX = 8, SORT_COLS_MAX = 5
/** Сколько места по вертикали занимает горизонтальный рельс урока с карточками экранов (редактор курса раздвигает рельс) */
/** На сколько вправо от кружка урока начинается ветка экранов (за плашкой главы с подписями уроков) */
export const RAIL_X0 = 400          // = правый край плашки главы (340) + тот же промежуток, что между экранами (60)
/** Экран на ветке — вёрстка как на телефоне (PHONE_W px шириной), уменьшенная в SCR_SCALE раз: на холсте занимает SCR_W, шаг между экранами SCR_STEP.
 *  Поставить SCR_SCALE = 1 и PHONE_W = 460 — вернётся прежний размер (до 04.12.2026: 460 / шаг 520). */
export const PHONE_W = 400, SCR_SCALE = 0.6125, SCR_GAP = 60          // 04.12.2026: масштаб 0.5 → 0.7 (0.8 — крупнее, но выше 700 px — предел рамки выделения в CourseEditor); 04.12.2026: ширина 390 → 318 → 350 (высота та же, 660)
export const SCR_W = PHONE_W * SCR_SCALE, SCR_STEP = SCR_W + SCR_GAP
/** Высота экрана на ветке (до уменьшения) — одна для всех: SCR_MIN_H × SCR_SCALE на холсте; короткое упражнение — «телефон» с подвалом внизу, длинное — прокручивается внутри экрана */
export const SCR_MIN_H = 800          // 04.12.2026: 660 → 760 — пропорция современных айфонов 9 : 19,5 при ширине PHONE_W = 350 (350 × 19,5 / 9 ≈ 758)
/** Сколько места по вертикали занимает горизонтальный рельс урока с карточками экранов (редактор курса раздвигает рельс): мин. высота экрана на холсте + подпись и ножка. При SCR_SCALE 0.5 — прежние 390 */
export const RAIL_H = Math.round(SCR_MIN_H * SCR_SCALE) + 60
/** Плитка экрана в меню «Exercise»: ширина — своя, высота — в пропорции экрана на ветке (PHONE_W × SCR_MIN_H), чтобы плитка выглядела как сам экран (04.12.2026: было 124×121 — почти квадрат) */
export const MINI_W = 100, MINI_H = Math.round(MINI_W * SCR_MIN_H / PHONE_W)

// оформление перенесённого типа — из его папки (exercises/<тип>/def.ts)
const kindUi = (kind: string) => { const d = defOf(kind)!; return { t: d.title, d: d.ui.d, c: d.ui.c, dk: d.ui.dk, ic: d.ui.ic, head: d.head } }
export const KINDS: Record<StepKind, { t: string; d: string; c: string; dk: string; ic: string; head: string }> = {
  intro: kindUi('intro'),
  choice: kindUi('choice'),
  pairs: kindUi('pairs'),
  order: kindUi('order'),
  tip: kindUi('tip'),
  speak: kindUi('speak'),
  gap: kindUi('gap'),
  answer: kindUi('answer'),
  sort: kindUi('sort'),
  kp: { t: 'Ответ по смыслу', d: 'Ответ своими словами — ИИ сверяет с эталоном по смыслу', c: '#b07a33', dk: '#8a5a22', head: 'Ответьте устно на вопрос',
    ic: '<path d="M4 5h12v9H8l-4 3.5z"/><path d="M18.5 3.5l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z"/><path d="M7.5 9h5M7.5 11.5h3"/>' },
  talk: { t: 'Разговор с Gemini', d: 'Живой голосовой диалог с ИИ (Live API) — например, собеседование на Карту поляка', c: '#4b8df8', dk: '#2f6fe0', head: 'Поговорите с Gemini голосом',
    ic: '<path d="M4 6h10v7H8l-4 3z"/><path d="M14 10h6v7h-2l-3 2.5V17h-1z"/><path d="M18.5 2.5l.6 1.4 1.4.6-1.4.6-.6 1.4-.6-1.4-1.4-.6 1.4-.6z"/>' },
  stt: { t: 'Транскрипция', d: 'Сказать вслух — Gemini пишет текстом, что услышал (Live API)', c: '#2fa36b', dk: '#1f7a4f', head: 'Скажите — и посмотрите, что услышал Gemini',
    ic: '<rect x="4" y="3" width="5" height="9" rx="2.5"/><path d="M2.5 9.5a4 4 0 0 0 8 0M6.5 14v3"/><path d="M13 7h8M13 11h8M13 15h6M13 19h4"/>' },
  mf: { t: 'Красный Мерфи', d: 'Объяснение A, B, C, D и упражнения как в English Grammar in Use', c: '#c8232c', dk: '#9e1820', head: 'Write the answers.',
    ic: '<path d="M5 4h11l3 3v13H5z"/><path d="M8.5 9h7M8.5 12.5h7M8.5 16h4"/>' },
  odd: kindUi('odd'),
}
/** Цвета плиток книжных экранов: ключ → фон / текст (как у Насти: персик, мята, лимон, роза, небо) */
// Цвет плитки — шестизначный код фона #rrggbb (19.11.2026; раньше — буквы o, g, y, p, b: старые экраны переводятся в коды сами).
// Пять готовых цветов — с подобранным цветом текста; любой другой код — текст тем же цветом, но тёмным
export const TILE: Record<string, { bg: string; fg: string }> = { o: { bg: '#fbe1c8', fg: '#7a4314' }, g: { bg: '#cfeccf', fg: '#1f5c33' }, y: { bg: '#fbedb0', fg: '#6b5200' }, p: { bg: '#f8d3e2', fg: '#7a1f45' }, b: { bg: '#cfe6f7', fg: '#14507a' } }
export const TILE_K = Object.values(TILE).map((t) => t.bg)          // готовые цвета — коды: '#fbe1c8', '#cfeccf', …
/** Цвет плитки: свой — или по кругу по номеру */
export const HEX = /^#[0-9a-f]{6}$/i
/** Код цвета: '#E8D5FF' → '#e8d5ff', старая буква 'o' → '#fbe1c8', остальное — undefined */
export const tileHex = (k: unknown) => (typeof k === 'string' ? (TILE[k] ? TILE[k].bg : HEX.test(k) ? k.toLowerCase() : undefined) : undefined)
export const tileK = (k: string | undefined, i: number) => tileHex(k) ?? TILE_K[i % TILE_K.length]
/** Фон и текст плитки: готовый цвет — с подобранным текстом; свой код — текст тем же цветом, но тёмным */
export function tileOf(k: string | undefined, i: number): { bg: string; fg: string } {
  const t = tileK(k, i), own = Object.values(TILE).find((x) => x.bg === t)
  if (own) return own
  const n = parseInt(t.slice(1), 16), dark = (v: number) => Math.round(v * 0.32).toString(16).padStart(2, '0')
  return { bg: t, fg: '#' + dark(n >> 16) + dark((n >> 8) & 255) + dark(n & 255) }
}
export const KIND_LIST = Object.keys(KINDS) as StepKind[]

/** Примерное время экрана по типу, в минутах (как «11 MIN» у урока в Busuu); репетитор может поставить своё */
export const KIND_MIN: Record<StepKind, number> = { intro: defOf('intro')!.min, choice: defOf('choice')!.min, pairs: defOf('pairs')!.min, order: defOf('order')!.min, tip: defOf('tip')!.min, speak: defOf('speak')!.min, gap: defOf('gap')!.min, answer: defOf('answer')!.min, sort: defOf('sort')!.min, odd: defOf('odd')!.min, kp: 2, talk: 5, stt: 2, mf: 3 }
export const MIN_CHOICES = [0.5, 1, 1.5, 2, 3, 5, 10]
/** У ответа есть «верно / неверно» — такие экраны идут в ошибки урока и в чекпоинты (CourseViewer, CourseSandbox). Говорит сам тип (play.graded); «Ответ по смыслу» (kp) пока по-старому */
export const isGraded = (kind: unknown): boolean => kind === 'kp' || !!defOf(kind)?.play?.graded
/** Экран «пройден» сам при открытии — ученик ничего не отвечает (плеер: сразу «Продолжить», в «с места» не идёт). Говорит сам тип (play.auto); «Разговор», «Транскрипция» и вид info «Красного Мерфи» пока по-старому */
export const isAuto = (s: Pick<Step, 'kind' | 'mode'>): boolean => !!defOf(s.kind)?.play?.auto || s.kind === 'talk' || s.kind === 'stt' || (s.kind === 'mf' && s.mode === 'info')
export const stepMin = (s: Step) => (typeof s.min === 'number' && s.min > 0 ? s.min : KIND_MIN[s.kind] ?? 1)
/** Время урока — только сумма экранов (своё время ставят у экранов), округлённая вверх до минуты (пустой урок — 0) */
export const lessonMin = (steps?: Step[]) => { const m = (steps ?? []).reduce((a, s) => a + stepMin(s), 0); return m ? Math.max(1, Math.ceil(m - 1e-9)) : 0 }
export const fmtMin = (m: number) => (m < 1 ? '½' : String(m).replace('.5', '½').replace(/^0½/, '½'))
export const FINAL = { t: 'Итог урока', c: 'var(--yellow)', dk: 'var(--yellow-d)',
  ic: '<path d="M8 4.5h8v5.5a4 4 0 0 1-8 0z"/><path d="M8 6.5H4.5v.8A3.7 3.7 0 0 0 8 11M16 6.5h3.5v.8A3.7 3.7 0 0 1 16 11"/><path d="M12 14v4M8.5 20h7"/>' }

let seq = Date.now() % 100000
export const stepId = () => 's' + Date.now().toString(36).slice(-4) + (++seq).toString(36)

export function newStep(kind: StepKind): Step {
  const d = defOf(kind); if (d) return { id: stepId(), kind, ...d.blank() } as Step          // перенесённый тип — пустой экран из своей папки
  if (kind === 'kp') return { id: stepId(), kind, text: '', ideal: '' }
  if (kind === 'talk') return { id: stepId(), kind, text: '' }
  if (kind === 'stt') return { id: stepId(), kind, text: '' }
  if (kind === 'mf') return { id: stepId(), kind, rows: [{ q: '', a: '' }] } as any
  return { id: stepId(), kind, word: '', tr: '', ex: '', exTr: '' }
}

/** «Рыба» — готовый к прохождению экран-образец, как в Busuu: добавили — сразу можно пройти, потом поправить под себя */
export { fish }          // картинки и озвучка образцов (public/fish) — exercises/_core/util.ts (нужны и упражнениям, а они lesson.ts не импортируют)
export function fishStep(kind: StepKind): Step {
  const d = defOf(kind); if (d) return { id: stepId(), kind, ...(d.fish ?? d.blank)() } as Step
  if (kind === 'kp') return { id: stepId(), kind, text: 'Kiedy i jak obchodzimy Mikołajki?',
    ideal: '==Mikołajki== obchodzimy **6 grudnia** na cześć świętego Mikołaja, biskupa z Miry, który czynił cuda.\nTego dnia dzieci otrzymują ==drobne prezenty==, które zazwyczaj są ukrywane pod poduszką, w butach lub specjalnych skarpetach – najczęściej są to słodycze, zabawki lub książki.' }          // «рыба» — с оформлением, как в домашке (20.11.2026)
  if (kind === 'talk') return { id: stepId(), kind, text: 'Собеседование на Карту поляка: консул задаёт вопросы — отвечайте по-польски' }
  if (kind === 'stt') return { id: stepId(), kind, text: 'Расскажите о себе по-польски: 3–4 предложения' }
  if (kind === 'mf') return mfMake('mf171')
  return { id: stepId(), kind, word: 'it’s fine', tr: 'всё в порядке', ex: 'Jim said it’s fine if we meet at 3 o’clock.', exTr: 'Джим сказал, что можно встретиться в 3 часа.',
    image: fish('its-fine.jpg'), audio: fish('its-fine.mp3'), exAudio: fish('its-fine-ex.mp3') }
}
/** Готовый урок-образец: два новых слова, два выбора ответа, пары, подсказка и «собери фразу» */
export function fishLesson(): Step[] {
  const a = fishStep('intro'), b = { ...fishStep('intro'), word: 'go ahead', tr: 'давай, вперёд', ex: 'Can I ask a question? — Sure, go ahead.', exTr: 'Можно вопрос? — Конечно, давай.',
    image: fish('go-ahead.jpg'), audio: fish('go-ahead.mp3'), exAudio: fish('go-ahead-ex.mp3') }
  const c = fishStep('choice'), d = { ...fishStep('choice'), ask: 'tr' as const, show: 'text' as const, ans: 1, opts: [OPT.np(), OPT.ok(), OPT.fine()] }
  return [a, b, c, d, fishStep('pairs'), fishStep('tip'), fishStep('order')]
}

/** Шаблоны в меню редактора: тип экрана + готовая «рыба» (у одного типа может быть несколько видов) */
// плитки меню перенесённого типа — из его папки; на месте плитки (порядок меню = порядок здесь)
const tplsOf = (kind: string, book?: boolean) => (defOf(kind)?.templates ?? []).filter((t) => book === undefined || !!t.book === book).map((t) => ({ id: t.id, kind: kind as StepKind, t: t.t, d: t.d, make: (): Step => ({ id: stepId(), kind: kind as StepKind, ...t.make() } as Step) }))
export const TEMPLATES: { id: string; kind: StepKind; t: string; d: string; make: () => Step }[] = [
  ...tplsOf('intro'),
  ...tplsOf('choice'),
  ...tplsOf('pairs'),
  ...tplsOf('speak'),
  ...tplsOf('order'),
  ...tplsOf('tip'),
  ...tplsOf('gap', false),
  ...tplsOf('answer', false),
  // Karta Polaka (19.11.2026): своя вкладка меню; ответ проверяет Gemini по эталону
  { id: 'kp', kind: 'kp', t: 'Ответ по смыслу', d: 'ИИ сверяет с эталоном', make: () => fishStep('kp') },
  { id: 'kpfile', kind: 'kp', t: 'Ответ по смыслу · целым аудио', d: 'Запись целиком → Gemini · тест', make: () => ({ ...fishStep('kp'), dic: 'file' }) },          // 21.11.2026, тест: копия «Ответа по смыслу» (мост), диктовка — целой записью (utils/sttfile.js)
  { id: 'kpball', kind: 'kp', t: 'Ответ по смыслу · шар', d: 'Шар смысловых блоков · тест', make: () => ({ ...fishStep('kp'), ball: true }) },          // 24.11.2026, тест: utils/kpball.js, exercises/kp/KpBall.vue
  { id: 'kpballive', kind: 'kp', t: 'Ответ по смыслу · шар Live', d: 'Шар слушает сам через Live, без моста · тест', make: () => ({ ...fishStep('kp'), ball: true, ballLive: true }) },
  { id: 'kpballive2', kind: 'kp', t: 'Шар Live · новый вид', d: 'Вопрос и процент в окне шара, три темы · тест', make: () => ({ ...fishStep('kp'), ball: true, ballLive: true, ballV2: true }) },          // 25.11.2026, тест: макет «Шар Live — экран ответа»          // 24.11.2026, тест: utils/kpball.js (openBallLive), exercises/kp/KpBall.vue
  { id: 'kpblurtext', kind: 'kp', t: 'Live · текст под блюром', d: 'Эталон под размытием — открываются только сказанные слова; без речи — отсекается · тест', make: () => ({ ...fishStep('kp'), ball: true, ballLive: true, ballText: true }) },          // 25.11.2026, макет «Без шара»
  { id: 'kpblurtext2', kind: 'kp', t: 'Live · текст под блюром · сессия на реплику', d: 'То же, но каждое нажатие — своя Live-сессия: нажал — открылась, ответила — закрылась · тест', make: () => ({ ...fishStep('kp'), ball: true, ballLive: true, ballText: true, ballSess: true }) },          // 26.11.2026
  { id: 'kpblurtext4', kind: 'kp', t: 'Live · текст под блюром · поток + Transcribe', d: 'Как «поток», но речь ещё расшифровывает Transcribe Live: у Live кириллица, а у него польский — берётся он; в облачке видны обе расшифровки и откуда зачтено · тест', make: () => ({ ...fishStep('kp'), ball: true, ballLive: true, ballText: true, ballFlow: true, ballStt: true }) },          // 02.12.2026
  { id: 'kpblurtext5', kind: 'kp', t: 'Live · текст под блюром · прямое совпадение', d: 'Текст открывается по совпадению слов эталона напрямую с двумя расшифровками (Live и Transcribe Live); куски от Live не используются, проверок нет; видно, что слышит каждая · тест', make: () => ({ ...fishStep('kp'), ball: true, ballLive: true, ballText: true, ballFlow: true, ballStt: true, ballTr: true }) },          // 05.12.2026
  { id: 'kpblurtext3', kind: 'kp', t: 'Live · текст под блюром · поток', d: 'Микрофон включается один раз — говоришь подряд, Live засчитывает по паузам; отрезки проверяются фильтрами · тест', make: () => ({ ...fishStep('kp'), ball: true, ballLive: true, ballText: true, ballFlow: true }) },          // 26.11.2026
  { id: 'kpballfix', kind: 'kp', t: 'Шар Live · разбор ошибок', d: 'Как новый вид + ошибки зачёркнуты, сверху — как правильно · тест', make: () => ({ ...fishStep('kp'), ball: true, ballLive: true, ballV2: true, ballFix: true }) },          // 25.11.2026, тест: cover присылает ещё fix (exercises/kp/defaults.ts BALL3)
  { id: 'kpapi', kind: 'kp', t: 'Ответ по смыслу · Gemini API', d: 'Без моста, напрямую · тест', make: () => ({ ...fishStep('kp'), engine: 'api' }) },          // 20.11.2026, эксперимент: utils/kpcheck.js
  { id: 'talk', kind: 'talk', t: 'Разговор с Gemini', d: 'Живой диалог голосом', make: () => fishStep('talk') },          // 20.11.2026, эксперимент: Live API
  { id: 'talkptt', kind: 'talk', t: 'Разговор · рация', d: 'Нажал — говоришь, нажал — ответ · тест', make: () => ({ ...fishStep('talk'), avatar: true, ptt: true }) },          // 21.11.2026, тест: Transcribe пишет, Live отвечает по кнопке
  { id: 'en_talk', kind: 'talk', t: 'Разговор с Gemini', d: 'Живой диалог голосом, по-английски', make: () => ({ ...fishStep('talk'), text: 'Chat with Gemini in English: she asks, you answer out loud', busuu: true }) },          // 4.12.2026: «Как в Busuu» — английский «Разговор с Gemini» (en-talk): язык — флаг busuu, как у рации Busuu
  { id: 'talkptt2', kind: 'talk', t: 'Разговор · рация (Busuu)', d: 'Нажал — говоришь, нажал — ответ · тест', make: () => ({ ...fishStep('talk'), avatar: true, ptt: true, busuu: true }) },          // 22.11.2026: копия «рации» для «Как в Busuu» — настройки курса у неё свои (не зависят от «рации» в Karta Polaka)
  { id: 'talkvn', kind: 'talk', t: 'Рация · голосовые', d: 'Реплики — голосовыми, как в Telegram · тест', make: () => ({ ...fishStep('talk'), avatar: true, ptt: true, vn: true }) },          // 24.11.2026, тест: Live слышит голос, в чат — голосовое (▶ переслушать), без расшифровки
  { id: 'talkexam', kind: 'talk', t: 'Собеседование · рация', d: 'Консул задаёт вопрос из домашки · тест', make: () => ({ ...fishStep('talk'), avatar: true, ptt: true, exam: true, text: 'Kiedy i jak obchodzimy Mikołajki?', ideal: (fishStep('kp') as any).ideal }) },          // 24.11.2026: рация на ОДИН вопрос Karta Polaka — вопрос и эталон у экрана, роль — шаблон курса (EXAM_PROMPT)
  { id: 'talkava', kind: 'talk', t: 'Разговор с персонажем', d: 'Говорит и шевелит губами · тест', make: () => ({ ...fishStep('talk'), avatar: true }) },          // 20.11.2026, тест: тот же разговор + анимированный персонаж (exercises/talk/TalkAvatar.vue)
  { id: 'es_talk', kind: 'talk', t: 'Разговор с Gemini', d: 'Живой диалог голосом, по-испански', make: () => ({ ...fishStep('talk'), lang: 'es-ES' }) },          // 24.11.2026: вкладка «Испанский» — язык зашит в тип (es-talk)
  { id: 'es_talkptt', kind: 'talk', t: 'Разговор · рация', d: 'Нажал — говоришь, нажал — ответ, по-испански', make: () => ({ ...fishStep('talk'), avatar: true, ptt: true, lang: 'es-ES' }) },
  { id: 'stt', kind: 'stt', t: 'Транскрипция', d: 'Сказать — увидеть текст', make: () => fishStep('stt') },          // 20.11.2026, эксперимент: Gemini 3.5 Transcribe Live
  // ---- Тест · упражнения Насти по учебнику (18.11.2026): отдельная группа меню, плашка — как задание в учебнике (BOOK) ----
  ...tplsOf('gap', true),
  ...tplsOf('answer', true),
  ...tplsOf('odd'),
  // «Заполни таблицу» — как нарисовала Настя (18.11.2026): банк слов сверху (образцы зачёркнуты), ученик вписывает форму в нужную колонку
  ...tplsOf('sort'),
]
// «Красный Мерфи» (25.11.2026): своя вкладка меню — объяснение и упражнения (exercises/mf)
function mfMake(id: string): Step { const t = MF_TPL.find((x) => x.id === id)!; return { id: stepId(), kind: 'mf', ...JSON.parse(JSON.stringify(t.s)) } }
for (const t of MF_TPL) TEMPLATES.push({ id: t.id, kind: 'mf', t: t.t, d: t.d, make: () => mfMake(t.id) })
export const MF_IDS = MF_TPL.map((t) => t.id)
/** Задания учебника: номер в кружке и задание как в книге — на плашке меню и миниатюре (ExerciseMini); also — какие ещё задания закрывает */
const bookOf = (kind: string) => Object.fromEntries((defOf(kind)?.templates ?? []).filter((t) => t.book).map((t) => [t.id, t.book!]))          // книжные задания перенесённого типа
export const BOOK: Record<string, { n: number; en: string; also?: string; pic?: boolean }> = {
  ...bookOf('gap'),
  ...bookOf('answer'),
  ...bookOf('odd'),
  ...bookOf('sort'),
}
/** Тест · упражнения Насти — отдельная группа меню */
export const BOOK_TPL = Object.keys(BOOK)
// «Учебник 1:1» (18.11.2026): те же 8 типов, но оформление точно как в книге — отдельная вкладка меню; у экрана bs: 'page'
export const PAGE_TPL = BOOK_TPL.map(id => 'pg_' + id)
for (const id of BOOK_TPL) {
  const b = TEMPLATES.find(x => x.id === id)!
  TEMPLATES.push({ ...b, id: 'pg_' + id, make: () => ({ ...b.make(), bs: 'page' }) })
}

// Навыки упражнений (для меню «Exercise» и тегов на ветке урока): Слух, Чтение, Письмо, Речь — по id шаблона
export const SKILL_T: Record<string, string> = { L: 'Слух', R: 'Чтение', W: 'Письмо', S: 'Речь' }
/** Цвета тегов — как плашки в меню упражнений (.chip.L … в CourseEditor / LessonRail) */
export const SKILL_C: Record<string, string> = { L: '#1cb0f6', R: '#a560e8', W: '#ff9600', S: '#58cc02' }
export const SKILLS: Record<string, string[]> = { ...defOf('choice')!.skills, ...defOf('pairs')!.skills, ...defOf('speak')!.skills, ...defOf('gap')!.skills, ...defOf('order')!.skills, ...defOf('answer')!.skills, ...defOf('sort')!.skills, ...defOf('odd')!.skills, kp: ['S'], kpfile: ['S'], kpball: ['S'], kpballive: ['S'], kpballive2: ['S'], kpballfix: ['S'], kpblurtext: ['S'], kpblurtext2: ['S'], kpblurtext3: ['S'], kpblurtext4: ['S'], kpblurtext5: ['S'], kpapi: ['S'], talk: ['S', 'L'], talkava: ['S', 'L'], talkptt: ['S', 'L'], talkptt2: ['S', 'L'], en_talk: ['S', 'L'], talkvn: ['S', 'L'], talkexam: ['S', 'L'], es_talk: ['S', 'L'], es_talkptt: ['S', 'L'], stt: ['S'] }
for (const id of BOOK_TPL) SKILLS['pg_' + id] = SKILLS[id]
for (const id of MF_IDS) SKILLS[id] = id === 'mfinfo' || id === 'mf314' ? ['R'] : ['W']          // «Учебник 1:1» — те же навыки
/** Какой это шаблон из меню «Exercise» (TEMPLATES) — по типу экрана и его настройкам: для миниатюры и тегов на ветке урока */
// Язык — в самом типе (24.11.2026), только у упражнений с ИИ: «pl-kp», «en-talkptt2», «es-talk». Язык берётся только из типа, менять его нельзя.
// Карта поляка (Ответ по смыслу, разговоры, транскрипция) — польский; рация Busuu — английский; es_… — испанский. Остальные (choice, pairs…) — без языка, как были.
// Внутри (экраны в курсах, пресеты в базе) — прежние ID без языка (kp, talkptt-1): старые курсы и JSON читаются как раньше.
export type TplLang = 'pl' | 'en' | 'es' | ''
const PL_TPL = new Set(['kp', 'kpfile', 'kpball', 'kpballive', 'kpballive2', 'kpballfix', 'kpblurtext', 'kpblurtext2', 'kpblurtext3', 'kpblurtext4', 'kpblurtext5', 'kpapi', 'talk', 'talkava', 'talkptt', 'talkvn', 'talkexam', 'stt'])
export const tplLang = (id: string): TplLang => (id.startsWith('es_') ? 'es' : id.startsWith('en_') ? 'en' : PL_TPL.has(id) ? 'pl' : id === 'talkptt2' ? 'en' : '')
/** ID шаблона → ID с языком: kp → pl-kp, es_talk → es-talk, talkptt2 → en-talkptt2; без ИИ — как есть (choice) */
export const typeId = (id: string) => (id.startsWith('es_') ? 'es-' + id.slice(3) : id.startsWith('en_') ? 'en-' + id.slice(3) : tplLang(id) ? tplLang(id) + '-' + id : id)
/** «pl-kp», «es-talkptt», старое «kp» → ID шаблона; язык не тот — null */
export function tplFromType(t: string): string | null {
  const m = /^(pl|en|es)-(.+)$/.exec(String(t))
  if (!m) return TEMPLATES.some((x) => x.id === t) ? t : null
  const id = m[1] === 'es' ? 'es_' + m[2] : m[1] === 'en' && TEMPLATES.some((x) => x.id === 'en_' + m[2]) ? 'en_' + m[2] : m[2]          // en-talk → en_talk, en-talkptt2 → talkptt2
  return TEMPLATES.some((x) => x.id === id) && tplLang(id) === m[1] ? id : null
}
export function tplOf(s: Step): string {
  if (s.bk && BOOK[s.bk]) return (s.bs === 'page' ? 'pg_' : '') + s.bk          // экран из группы «Тест · упражнения Насти» / «Учебник 1:1»
  const d = defOf(s.kind); if (d) return d.tpl?.(s) ?? s.kind          // перенесённый тип: какая плитка по флагам экрана — знает сам тип (tpl в def.ts); нет слота — kind
  if (s.kind === 'kp' && s.ball && s.ballLive) return s.ballText ? (s.ballFlow ? (s.ballStt ? (s.ballTr ? 'kpblurtext5' : 'kpblurtext4') : 'kpblurtext3') : s.ballSess ? 'kpblurtext2' : 'kpblurtext') : s.ballFix ? 'kpballfix' : s.ballV2 ? 'kpballive2' : 'kpballive'
  if (s.kind === 'kp' && s.ball) return 'kpball'
  if (s.kind === 'kp' && (s.engine === 'api' || s.engine === 'live')) return 'kpapi'
  if (s.kind === 'talk' && s.lang === 'es-ES') return s.ptt ? 'es_talkptt' : 'es_talk'          // испанский — свой тип (24.11.2026)
  if (s.kind === 'talk' && s.busuu && !s.ptt && !s.exam) return 'en_talk'          // английский разговор (4.12.2026)
  if (s.kind === 'talk' && s.exam) return 'talkexam'
  if (s.kind === 'talk' && s.ptt) return s.vn ? 'talkvn' : s.busuu ? 'talkptt2' : 'talkptt'
  if (s.kind === 'talk' && s.avatar) return 'talkava'
  if (s.kind === 'kp' && s.dic === 'file') return 'kpfile'
  if (s.kind === 'mf') return mfTpl(s)
  return s.kind
}
export const tplTitle = (s: Step) => s.tn || (TEMPLATES.find((t) => t.id === tplOf(s))?.t ?? KINDS[s.kind].t)
export const tplDesc = (s: Step) => s.td ?? (TEMPLATES.find((t) => t.id === tplOf(s))?.d ?? '')
/** Навыки экрана: по шаблону, а у своих упражнений из конструктора — ещё «Слух», если добавлены аудио или видео */
export function skillsOf(s: Step): string[] {
  const k = [...(SKILLS[tplOf(s)] ?? [])]
  if (s.tn && (s.audio || s.video) && !k.includes('L') && s.kind !== 'intro' && s.kind !== 'tip') k.unshift('L')
  return k
}
/** Подпись экрана на рельсе: само слово, если оно уже есть */
export function stepTitle(s: Step): string {
  const d = defOf(s.kind); if (d) return d.label?.(s) || KINDS[s.kind].t          // перенесённый тип: подпись из def.ts, нет — название типа
  if (s.kind === 'kp') return s.text?.trim() || KINDS.kp.t
  if (s.kind === 'talk') return KINDS.talk.t
  if (s.kind === 'stt') return s.text?.trim() || KINDS.stt.t
  if (s.kind === 'mf') return [s.no, (s.head ?? '').replace(/\*\*|==|!!|__/g, '')].filter(Boolean).join(' ').trim() || KINDS.mf.t
  return KINDS[s.kind]?.t ?? ''
}

/** Чего не хватает, чтобы экран можно было пройти (пусто — готов) */
export function stepIssue(s: Step): string {
  const d = defOf(s.kind); if (d) return d.issue?.(s) ?? ''          // перенесённый тип: из def.ts, нет issue — экран всегда готов
  if (s.kind === 'kp') return !s.text?.trim() ? 'Нет вопроса' : !s.ideal?.trim() ? 'Нет эталона' : ''
  if (s.kind === 'talk' && s.exam) return !s.text?.trim() ? 'Нет вопроса' : !s.ideal?.trim() ? 'Нет эталона' : ''          // собеседование: без вопроса консулу нечего спросить
  if (s.kind === 'mf') return s.mode === 'info' ? ((s.opts?.length ?? 0) ? '' : 'Нет разделов') : !mfFields(s).length ? 'Нет строк для ответа' : mfFields(s).some((f) => !f.a.trim()) ? 'Не у всех строк есть ответ' : ''
  if (s.kind === 'talk' || s.kind === 'stt') return ''          // роль Gemini необязательна — по умолчанию консул на Карту поляка
  return ''
}
/** «Повтори за диктором» голосом: какие слова фразы распознались (порядок не важен, повторы считаются), score — доля угаданных.
 *  Сокращения сравниваем как полные формы: «I'm» = «I am» (распознавание пишет и так, и так). */
const SR_FULL: Record<string, string> = { "i'm": 'i am', "you're": 'you are', "we're": 'we are', "they're": 'they are', "he's": 'he is', "she's": 'she is', "it's": 'it is', "that's": 'that is', "what's": 'what is', "there's": 'there is',
  "don't": 'do not', "doesn't": 'does not', "didn't": 'did not', "can't": 'can not', "cannot": 'can not', "won't": 'will not', "isn't": 'is not', "aren't": 'are not', "i'll": 'i will', "you'll": 'you will', "i've": 'i have', "let's": 'let us', "i'd": 'i would' }
const srWords = (s?: string) => (s ?? '').toLowerCase().replace(/[’‘`]/g, "'").replace(/[^\p{L}\p{N}' ]+/gu, ' ').split(/\s+/).filter(Boolean).flatMap(w => (SR_FULL[w] ?? w.replace(/^'+|'+$/g, '')).split(' '))
export function speechMatch(phrase?: string, heard?: string) {
  const left = srWords(heard), words = (phrase ?? '').split(/\s+/).filter(Boolean).map(w => {
    const need = srWords(w), ok = need.length > 0 && need.every(x => { const k = left.indexOf(x); if (k < 0) return false; left.splice(k, 1); return true })
    return { w, ok }
  })
  const n = words.filter(x => srWords(x.w).length).length
  return { words, score: n ? words.filter(x => x.ok).length / n : 0 }
}
/** «Заполни таблицу»: раскладка колонок и проверка — в exercises/sort/model.ts (нужны и описанию, и виду, и плееру) */
export { twLayout, twCheck } from '../exercises/sort/model'
/** Текст подсказки → кусочки: обычные и **жирные** */
export const tipParts = (t?: string) => (t ?? '').split(/\*\*(.+?)\*\*/g).map((x, i) => ({ x, b: i % 2 === 1 })).filter(p => p.x)
/** Фраза с пропуском, верные ответы, пропуски по порядку, сравнение ответа — в exercises/gap/model.ts (нужны и описанию, и виду) */
export { gapParts, gapAlts, gapOk, gapList, GAPS_MAX, sameAnswer } from '../exercises/gap/model'
/** Подсказка в скобках, фраза-перевод и «Правильный ответ» — тоже в exercises/gap/model.ts */
export { hasHint, hintParts, isWhole, gapFull } from '../exercises/gap/model'
/** Слова фразы и кусочки «Собери фразу / слово» — в exercises/order/model.ts (нужны и описанию, и виду) */
export { phraseWords, orderParts } from '../exercises/order/model'

/** Карточка колоды → поля экрана */
export interface CardLike { id?: string; front: string; back: string; example?: string; exampleTr?: string; image?: string; audio?: string; exampleAudio?: string }
export const cardToIntro = (c: CardLike): Partial<Step> => ({ word: c.front, tr: c.back, ex: c.example ?? '', exTr: c.exampleTr ?? '', image: c.image || undefined, audio: c.audio || undefined, exAudio: c.exampleAudio || undefined })
export const cardToOpt = (c: CardLike): Opt => ({ w: c.front, t: c.back, ...(c.image ? { image: c.image } : {}), ...(c.audio ? { audio: c.audio } : {}) })
export const cardToPair = (c: CardLike): Pair => ({ a: c.front, b: c.back })

/** Все ссылки на файлы экрана (чтобы удалить из хранилища вместе с экраном) */
export const stepRefs = (s: Step): string[] => [s.image, s.audio, s.video, s.exAudio, ...(s.opts ?? []).flatMap(o => [o.image, o.audio])].filter(Boolean) as string[]

/** Перемешать (для вариантов и пар у ученика) */
export { shuffle }          // живёт в exercises/_core/util.ts (нужен и упражнениям, а они lesson.ts не импортируют)

/** Копия шагов для сервера и коллег: файлы «только в этом браузере» не отправляем */
export function stepsOut(steps: Step[] | undefined): Step[] {
  const ok = (v?: string) => (v && !v.startsWith('idb:') && !v.startsWith('blob:') ? v : undefined)
  return (steps ?? []).map(s => JSON.parse(JSON.stringify({ ...s, image: ok(s.image), audio: ok(s.audio), video: ok(s.video), exAudio: ok(s.exAudio),
    ...(s.opts ? { opts: s.opts.map(o => ({ ...o, image: ok(o.image), audio: ok(o.audio), k: tileHex(o.k) })) } : {}),
    ...(s.items ? { items: s.items.map(x => ({ ...x, k: tileHex(x.k) })) } : {}) })))          // цвет плитки — всегда кодом #rrggbb
}

/** Пришли шаги с сервера / от коллеги: свои файлы, которые ещё только в браузере, не теряем */
export function keepLocalFiles(incoming: Step[] | undefined, local: Step[] | undefined): Step[] | undefined {
  if (!incoming || !local?.length) return incoming
  const mine = new Map(local.map(s => [s.id, s]))
  return incoming.map(s => {
    const m = mine.get(s.id); if (!m) return s
    const out = { ...s }
    for (const f of ['image', 'audio', 'video', 'exAudio'] as const) if (!out[f] && m[f]?.startsWith('idb:')) out[f] = m[f]
    return out
  })
}

// ---------- JSON экранов (17.11.2026): скопировать экран как JSON (образец для ИИ, обмен) и собрать экраны из JSON ----------
/** Экран → JSON для копирования: без id и без файлов «только в этом браузере» */
export function stepJson(s: Step): Omit<Step, 'id'> {
  const { id: _id, src: _src, ...rest } = stepsOut([s])[0] as any          // src — «Исходник», в правке JSON не показываем (свой вид справа)
  // 23.11.2026: как на плитке — у «Ответа по смыслу» и «Разговора» все настройки упражнения с действующими значениями
  // (своё экрана ← курс ← умолчание): видно, что можно поменять. «Применить» оставит у экрана только то, что отличается от курса
  // (kpFields / talkFields) — не трогали, значит экран и дальше берёт общее из курса
  if (s.kind === 'kp') return { ...rest, ...kpShown(s) } as any
  if (s.kind === 'talk') { const { ptt: _p, avatar: _a, busuu: _b, vn: _v, exam: _e, ...c } = talkCfg(s) as any; return { ...rest, ...c } }
  return rest
}
/** Правка экрана его JSON-ом (кнопка «{ }» → «Править», 19.11.2026): экран s получает поля из текста, id остаётся.
 *  Файлы, ещё не загруженные на сервер (idb: / blob:), сохраняются, если в JSON то же значение. Ошибка — текст, иначе '' */
export function applyStepJson(s: Step, text: string): string {
  let raw: any = null
  try { raw = JSON.parse(text) } catch { return 'Не JSON — проверьте кавычки, запятые и скобки' }
  if (Array.isArray(raw)) return 'Здесь один экран — нужен один объект { … }, а не список [ … ]'
  if (!raw || typeof raw !== 'object') return 'Нужен объект { … }'
  if (!(raw.kind in KINDS)) return `Неизвестный kind${raw.kind ? ` «${raw.kind}»` : ''} — можно: ${Object.keys(KINDS).join(', ')}`
  // 21.11.2026: в JSON экрана — своё (вопрос, эталон, исключения). Нет поля — общее упражнения курса (плитка меню); "" — пусто, без подстановки
  if (raw.kind === 'kp' && !(raw.engine === 'api' || raw.engine === 'live') && raw.format !== undefined && !(typeof raw.format === 'string' && raw.format.includes('{id}')))
    return 'В format моста нужна метка {id} — по ней мост находит ответ в чате. Добавьте {id} (например: «Первое поле — id со значением {id}»)'
  const r = stepsFromJson(text)
  if (!r?.steps.length) return 'Экран не собрался — проверьте поля'
  const ns: any = r.steps[0], old: any = s
  if (old.src) ns.src = old.src; else delete ns.src          // «Исходник» — как пришёл при перетаскивании, правка JSON его не меняет
  for (const k of ['image', 'audio', 'video', 'exAudio']) if (typeof old[k] === 'string' && /^(idb|blob):/.test(old[k]) && raw[k] === old[k]) ns[k] = old[k]
  for (const k of Object.keys(old)) if (k !== 'id') delete old[k]
  Object.assign(old, { ...ns, id: s.id })
  return ''
}

const STR = ['head', 'word', 'tr', 'ex', 'exTr', 'image', 'audio', 'video', 'exAudio', 'phrase', 'note', 'text', 'ideal', 'prompt'] as const          // head — задание экрана («Write the possessive adjectives»; 19.11.2026: раньше терялось при вставке JSON)
const str = (v: unknown) => (typeof v === 'string' && v.trim() && !v.startsWith('idb:') && !v.startsWith('blob:') ? v : undefined)
/** Один экран из «сырого» объекта: тип должен быть известным, остальные поля — только знакомые и нужного вида (лишнее отбрасываем) */
/** Эталон из HTML домашки → разметка экрана: <b class="acc"> — ==оранжевый==, <b> — **жирный**, <i> — _курсив_, <p> — абзац, <li> — «• » */
export function kpFromHtml(h: string) {
  const un = (t: string) => t.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
  return un(h
    .replace(/<b class="acc">([\s\S]*?)<\/b>/g, '==$1==')
    .replace(/<b class="[^"]*">([\s\S]*?)<\/b>/g, '**$1**')          // красное («nie odprawia się mszy», урок 6) и прочие цветные — жирным
    .replace(/<(b|strong)>([\s\S]*?)<\/\1>/g, '**$2**')
    .replace(/<(i|em)>([\s\S]*?)<\/\1>/g, (_, _t, x) => (/[\p{L}\d]/u.test(x) ? '_' + x + '_' : x))          // курсивные кавычки без букв — просто кавычки
    .replace(/<li>/g, '\n• ').replace(/<\/(p|li|ul)>|<br\s*\/?>/g, '\n').replace(/<[^>]+>/g, ''))
    .split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n')
}

// JSON «только данные» (24.11.2026, tools/make-json.py): { "type": "talkvn", "text": вопрос, "ideal": эталон } — тип упражнения по ID шаблона
// (TEMPLATES); kind и флаги (ptt, vn, exam, dic, engine, ball…) приложение берёт из шаблона. Промпты — тоже из шаблона, не из JSON
const TPL_FLAGS = ['kind', 'ptt', 'avatar', 'busuu', 'vn', 'exam', 'dic', 'engine', 'ball', 'ballLive', 'ballV2', 'ballFix', 'ballText', 'ballSess', 'ballFlow', 'ballStt', 'ballTr', 'bk', 'bs', 'lang'] as const
function fromType(o: any): any {
  if (!o || typeof o !== 'object' || o.kind || typeof o.type !== 'string') return o
  const m = /^(.+?)-([1-9]\d?)$/.exec(o.type)          // «pl-talkexam-2» — тип talkexam, пресет 2 (24.11.2026); язык впереди — по желанию (старое «talkexam»)
  const id = tplFromType(o.type) ?? (m ? tplFromType(m[1]) : null)
  const t = id ? TEMPLATES.find((x) => x.id === id) : undefined; if (!t) return o
  const b: any = t.make(), f: any = {}
  for (const k of TPL_FLAGS) if (b[k] !== undefined) f[k] = b[k]
  if (m && !tplFromType(o.type) && t.id === tplFromType(m[1])) f.pv = +m[2]
  const { type: _t, ...rest } = o
  return { ...f, ...rest }
}
function stepFrom(o: any): Step | null {
  o = fromType(o)
  if (!o || typeof o !== 'object' || !(o.kind in KINDS)) return null
  const s: any = { id: stepId(), kind: o.kind }
  for (const k of STR) { const v = str(o[k]); if (v) s[k] = v }
  if (o.ask === 'audio' || o.ask === 'tr') s.ask = o.ask
  if (o.show === 'pics' || o.show === 'text') s.show = o.show
  if (o.by === 'letters') s.by = 'letters'
  if (Number.isInteger(o.ans) && o.ans >= 0) s.ans = o.ans
  if (typeof o.min === 'number' && o.min > 0 && o.min <= 60) s.min = o.min
  if ((o.kind === 'kp' || o.kind === 'talk') && Number.isInteger(o.pv) && o.pv > 0 && o.pv < 100) s.pv = o.pv          // пресет типа (24.11.2026)
  if ((o.kind === 'kp' || o.kind === 'talk') && o.star === true) s.star = true          // звезда и номер — у «Ответа по смыслу» и у всех разговоров (24.11.2026)
  if ((o.kind === 'kp' || o.kind === 'talk') && Number.isInteger(o.n) && o.n > 0 && o.n < 100) s.n = o.n
  if (o.kind === 'kp' && (o.look === 'lines' || o.look === 'cards')) s.look = o.look
  if (o.kind === 'kp' && o.plain === true) s.plain = true
  if (o.kind === 'kp' && o.autoplay === true) s.autoplay = true
  if (o.kind === 'kp') { delete s.prompt; Object.assign(s, kpFields(o)); if (o.dic === 'file') s.dic = 'file'; if (o.ball === true) s.ball = true; if (o.ballLive === true) s.ballLive = true; if (o.ballV2 === true) s.ballV2 = true; if (o.ballFix === true) s.ballFix = true; if (o.ballSess === true) s.ballSess = true; if (o.ballFlow === true) s.ballFlow = true; if (o.ballStt === true) s.ballStt = true; if (o.ballTr === true) s.ballTr = true; if (o.ballText === true) s.ballText = true; if (Array.isArray(o.keys)) s.keys = o.keys.filter((k: any) => k && typeof k.label === 'string').map((k: any) => ({ label: String(k.label).slice(0, 60), words: (Array.isArray(k.words) ? k.words : []).map(String).slice(0, 3) })).slice(0, 16) }          // промпт, порог, модель и промпты проверки — только отличия от умолчаний (exercises/kp/defaults.ts; модель раньше терялась при «Применить»)
  if (o.kind === 'talk') { delete s.prompt; Object.assign(s, talkFields(o)); if (o.avatar === true) s.avatar = true; if (o.ptt === true) s.ptt = true; if (o.busuu === true) s.busuu = true; if (o.vn === true) s.vn = true; if (o.exam === true) { s.exam = true; s.ptt = true }; if (s.busuu && !s.ptt) delete s.ideal }          // en_talk — без эталона (4.12.2026); только отличия от умолчаний (exercises/talk/defaults.ts)
  if (o.kind === 'kp' && (o.engine === 'api' || o.engine === 'live')) s.engine = 'api'          // 'live' («Live (голос)») убран 20.11.2026 — такие экраны идут как «Gemini API»
  if (Array.isArray(o.opts)) {
    const opts = o.opts.map((x: any) => (typeof x === 'string' ? { w: x } : x)).filter((x: any) => str(x?.w))
      .map((x: any) => ({ w: x.w.trim(), ...(tileHex(x.k) ? { k: tileHex(x.k) } : {}), ...(str(x.t) ? { t: x.t } : {}), ...(str(x.image) ? { image: x.image } : {}), ...(str(x.audio) ? { audio: x.audio } : {}) }))
    if (opts.length) s.opts = o.kind === 'tip' ? opts : opts.slice(0, o.kind === 'mf' ? MF_OPTS : defOf(o.kind)?.limits?.opts ?? OPTS_MAX)
    if (s.ans != null && s.opts && s.ans >= s.opts.length) delete s.ans
  }
  if (o.kind === 'mf') { Object.assign(s, mfClean(o)) }          // «Красный Мерфи»: свои поля (exercises/mf/data.ts)
  if (o.mix === false) s.mix = false
  if (o.hint === false) s.hint = false
  if (Array.isArray(o.cols)) s.cols = o.cols.map((x: any) => ({ t: String(typeof x === 'string' ? x : x?.t ?? '').trim() })).slice(0, SORT_COLS_MAX)
  if (typeof o.bk === 'string' && BOOK[o.bk]) s.bk = o.bk
  if (Number.isInteger(o.bn) && o.bn > 0 && o.bn < 100) s.bn = o.bn
  if (o.bs === 'page') s.bs = 'page'
  if (o.tw === true) s.tw = true
  if (o.cs === true) s.cs = true
  if (o.noEx === true) s.noEx = true
  if (Number.isInteger(o.rows) && o.rows > 0) s.rows = Math.min(o.rows, TW_ROWS_MAX)
  if (Array.isArray(o.items)) s.items = o.items.filter((x: any) => str(x?.w)).map((x: any) => ({ w: x.w.trim(), c: Number.isInteger(x.c) && x.c >= 0 ? Math.min(x.c, (s.cols?.length ?? 2) - 1) : 0, ...(tileHex(x.k) ? { k: tileHex(x.k) } : {}), ...(str(x.a) ? { a: x.a.trim() } : {}), ...(x.ex === true ? { ex: true } : {}) })).slice(0, SORT_MAX)
  if (Array.isArray(o.pairs)) {
    const pairs = o.pairs.map((x: any) => (Array.isArray(x) ? { a: x[0], b: x[1] } : x)).filter((x: any) => str(x?.a) && str(x?.b)).map((x: any) => ({ a: x.a.trim(), b: x.b.trim() }))
    if (pairs.length) s.pairs = pairs.slice(0, PAIRS_MAX)
  }
  return s as Step
}
/** Текст (от ИИ или скопированный) → экраны. Понимает: один экран, массив экранов, { steps: [...] } (урок),
 *  и текст с JSON внутри (```json … ``` или пояснения вокруг). null — это не JSON экранов. bad — сколько пропущено (незнакомый тип). */
/** Все JSON-объекты верхнего уровня из текста — 19.11.2026: Gemini отдаёт экраны по одному, каждый в своём ```json и с «[cite: 1]» */
function jsonObjects(t: string) {
  const out: any[] = []
  for (let i = t.indexOf('{'); i >= 0; ) {
    let depth = 0, str = false, esc = false, end = -1
    for (let j = i; j < t.length; j++) {
      const c = t[j]
      if (str) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') str = false; continue }
      if (c === '"') str = true; else if (c === '{') depth++; else if (c === '}' && --depth === 0) { end = j; break }
    }
    if (end < 0) break
    try { out.push(JSON.parse(t.slice(i, end + 1))) } catch { /* не JSON — дальше */ }
    i = t.indexOf('{', end + 1)
  }
  return out
}

export function stepsFromJson(text: string): { steps: Step[]; bad: number } | null {
  if (!text || !/[[{]/.test(text)) return null
  let t = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim()
  let v: any
  try { v = JSON.parse(t) } catch {
    const a = t.search(/[[{]/), b = Math.max(t.lastIndexOf(']'), t.lastIndexOf('}'))      // вокруг JSON есть текст — берём от первой скобки до последней
    if (a < 0 || b <= a) return null
    try { v = JSON.parse(t.slice(a, b + 1)) } catch { v = jsonObjects(t); if (!v.length) return null }
  }
  // вопросы урока Karta Polaka (как присылает Gemini): { questions: [{ question, reference }] } → экраны «Ответ по смыслу»
  // промпт и порог из api_config / pass_threshold — каждому экрану (можно потом поправить в JSON экрана)
  // 19.11.2026: оформление из домашки — reference_html (оранжевые термины, жирный, курсив, списки) → разметка эталона; star — красная звезда, id — номер
  if (Array.isArray(v?.questions)) {
    // 20.11.2026: engine / model в корне (или у вопроса) — экраны сразу «· Gemini API» (tools/kp-json.py → json/gemini-live/: "engine": "api", "model": "live")
    const pr = str(v.api_config?.system_prompt), pass = v.pass_threshold, eng = v.engine, mdl = v.model
    v = v.questions.filter((q: any) => str(q?.question)).map((q: any) => {
      const ideal = str(q.reference_html) ? kpFromHtml(q.reference_html) : str(q.reference)
      const engine = q.engine ?? eng, model = q.model ?? mdl
      return { kind: 'kp', text: q.question, ...(ideal ? { ideal } : {}), ...(q.star === true ? { star: true } : {}), ...(Number.isInteger(q.id) ? { n: q.id } : {}), ...(pr ? { prompt: pr } : {}), ...(pass != null ? { pass } : {}), ...(engine != null ? { engine } : {}), ...(model != null ? { model } : {}) }
    })
  }
  const root = typeof v?.type === 'string' && Array.isArray(v?.steps) ? v.type : ''          // { "type": "kpball", "steps": [{ "text", "ideal" }] } — тип на все экраны
  const list0 = Array.isArray(v) ? v : Array.isArray(v?.steps) ? v.steps : v?.kind || v?.type ? [v] : null
  const list = list0?.map((o: any) => (root && o && typeof o === 'object' && !o.kind && !o.type ? { ...o, type: root } : o))
  if (!list?.length || !list.some((o: any) => o?.kind || o?.type)) return null
  // 26.11.2026: «Исходник» — каждому экрану его объект ровно как пришёл (перетащили / вставили JSON): окно JSON показывает его как есть
  const steps = list.map((o: any, k: number) => { const s: any = stepFrom(o); const raw = list0?.[k]; if (s && raw && typeof raw === 'object' && !Array.isArray(raw) && JSON.stringify(raw).length <= 8000) s.src = JSON.parse(JSON.stringify(raw)); return s }).filter(Boolean) as Step[]
  return { steps: steps.slice(0, STEPS_MAX), bad: list.length - steps.length }
}
