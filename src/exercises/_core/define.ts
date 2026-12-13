// Контракт упражнения (05.12.2026). Всё, что приложение должно знать о типе экрана, — в ОДНОМ описании `<тип>/def.ts`.
// Остальной код (utils/lesson.ts, LessonPlayer, CourseViewer…) не знает про конкретные типы: спрашивает реестр (../defs.ts).
//
//  • Факты о типе (название, задание по умолчанию, минуты, навыки, лимиты) — в `<тип>.json`; def.ts их только подключает.
//  • Поведение (как создать, как проверить, что написать на плитке) — функции в def.ts.
//  • Вид — `<Тип>.vue` (подключается в ../index.js).
// Только типы из lesson.ts — `import type`: во время работы этот файл ничего не тянет, поэтому круга нет.
import type { Step } from '../../utils/lesson'
import type { RHit } from '../../pages/review/utils'          // тоже только тип: review.ts сам тянет lesson.ts

/** Книжное задание (Настя): номер в учебнике и задание по-английски — плашка меню и вкладка «Как в учебнике» (тот же BOOK в lesson.ts) */
export interface BookDef { n: number; en: string; also?: string; pic?: boolean }

/** Плитка в меню «Exercise». make() — «рыба»: готовый к прохождению экран БЕЗ id и kind (их добавит lesson.ts) */
export interface TemplateDef { id: string; t: string; d: string; make: () => Record<string, any>; book?: BookDef; lang?: 'pl' | 'en' | 'es'; bare?: boolean; was?: string[]; tab?: string; group?: { t: string; d: string } }          // tab — вкладка меню редактора, если не основная «Как в Busuu» («kp», «es»); group — заголовок группы плитки на такой вкладке (там у каждой плитки своя группа; нет — название и описание плитки); lang — язык плитки (для имени типа в JSON «pl-talk», «es-talk»); нет — без языка

/** Что плеер говорит упражнению про текущий показ */
export interface PlayEnv {
  keep: boolean       // порядок вариантов не перемешивать (просмотр одного экрана, значок, книжные в редакторе)
  single: boolean; mini: boolean
}

/** Как упражнение живёт в плеере (LessonPlayer). st — состояние экрана (реактивное), его поля упражнение задаёт само в init */
export interface PlayDef {
  auto?: boolean                                                // экран «пройден» сам при открытии (нет ответа ученика): «Продолжить» сразу; в «с места» и в журнал заходов не идёт
  graded?: boolean                                              // у ответа есть «верно / неверно»: идёт в Review, в ошибки урока («вернёмся в конце»), в чекпоинты
  button?: boolean                                              // нужна кнопка «Проверить» (а не засчитывается тапом)
  grades?: boolean                                              // после кнопки ученик сам ставит оценку 1–4 (FSRS), «верно / неверно» не показываем
  checkText?: string                                            // подпись кнопки вместо «Проверить»
  init?: (s: Step, env: PlayEnv) => Record<string, any>         // начальное состояние при открытии экрана → кладётся в st
  canCheck?: (s: Step, st: any) => boolean                      // «Проверить» активна
  verdict?: (s: Step, st: any) => boolean                       // ответ верный? (вызывается по «Проверить»)
  answer?: (s: Step, st: any) => string                         // что ответил ученик — текстом, для журнала заходов
}

/** Упражнение с ИИ (Gemini): общие настройки курса (пресеты), окно JSON, «Как собирается» и «Запрос в API». Остальные типы поля `ai` не имеют.
 *  Плитки с общими настройками курса — все плитки такого типа; форма плитки (рация, язык) — её `flags`, как их кладёт `make()`. */
export interface AiDef {
  cfg(s: any): Record<string, any>                              // действующие настройки экрана или формы (своё ← курс ← умолчание): их показывает JSON экрана и «{ }» на плитке
  defaults(form: any): Record<string, any>                      // умолчания кода для формы плитки — от них считаются «только отличия» при сохранении настроек курса
  extra?: { key: string; type: string; label: string }[]        // ключи экрана, которых нет в fields .json, но тип их понимает (окно JSON)
  req?: string[]                                                // обязательные ключи экрана (кроме kind)
  legacyKey?(k: string): string                                 // старое имя настройки курса → нынешнее (talkptt2 → en_talkptt); нет — имена не менялись
  // «Как собирается» и «Запрос в API» — в <тип>/editor.ts (подхватывается сам, см. ../editorTools.ts): у def.ts тяжёлых зависимостей быть не должно
}

export interface ExerciseDef {
  kind: string
  // из <тип>.json
  title: string; head: string; min: number
  skills: Record<string, string[]>                              // id шаблона → навыки (L / R / W / S)
  limits?: { opts?: number }
  // оформление типа в меню и на ветке
  ui: { d: string; c: string; dk: string; ic: string }          // описание, цвет, тёмный цвет, значок (svg-путь)
  templates: TemplateDef[]
  blank(): Record<string, any>                                  // пустой экран («＋» на ветке): без id и kind
  fish?(): Record<string, any>                                  // образец для значка и «Добавить»; нет — blank()
  flags?: string[]                                              // поля экрана, по которым tpl отличает плитки типа (kp: ball…, talk: ptt…): при загрузке JSON «только данные» {"type": …} они берутся из плитки
  sanitize?(o: any, s: any): void                               // загрузка JSON: o — сырой объект, s — экран, собранный общей частью (kind, строки, варианты…); тип дописывает и чистит СВОИ поля (неверные — отбросить). Вызывается после разбора вариантов
  parseJson?(v: any): any[] | undefined                         // чужой формат JSON, который знает только этот тип (например, вопросы Karta Polaka { questions: [...] }): разобранный объект → «сырые» экраны (с kind) или undefined — не мой формат
  tpl?(s: Step): string                                         // id плитки меню, которой соответствует экран (по флагам экрана: два варианта одного типа — две плитки); нет — kind (у типа одна плитка). Книжные экраны (bk) определяет lesson.ts сам
  label?(s: Step): string                                       // подпись экрана на рельсе (пусто — название типа)
  issue?(s: Step): string                                       // чего не хватает, чтобы экран можно было пройти (пусто — готов)
  words?(s: Step, res: { ok?: boolean | null; wrong?: number[] }): RHit[]   // слова и фразы экрана для Review (ok: null — только «встречалось»; res — как ответил ученик; нет — экран в Review ничего не кладёт)
  play?: PlayDef
  ai?: AiDef                                                      // упражнение с ИИ: настройки курса и инструменты редактора (см. AiDef)
}

/** Только для подсказок типов: ничего не делает */
export const defineExercise = <T extends ExerciseDef>(d: T): T => d
