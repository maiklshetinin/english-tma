// Реестр «логики» упражнений (05.12.2026) — единственное место, где упражнение подключается к приложению (кроме вида в ./index.js).
// Здесь только чистые описания (def.ts), без .vue: этот файл тянет utils/lesson.ts, а не наоборот.
// Упражнения, которых тут ещё нет (mf), живут по-старому — их типы зашиты в utils/lesson.ts и LessonPlayer.vue (идёт перенос, см. MIGRATION.md).
import type { ExerciseDef } from './_core/define'
import odd from './uchebnik/odd/def'
import tip from './busuu/tip/def'
import intro from './busuu/intro/def'
import speak from './busuu/speak/def'
import pairs from './busuu/pairs/def'
import choice from './busuu/choice/def'
import order from './busuu/order/def'
import gap from './busuu/gap/def'
import answer from './busuu/answer/def'
import sort from './uchebnik/sort/def'
import talk from './talk/def'
import kp from './karta-polaka/kp/def'
import card from './karta-polaka/card/def'

/** ← сюда одна строка на каждое перенесённое упражнение (и import выше) */
export const DEFS: ExerciseDef[] = [odd, tip, intro, speak, pairs, choice, order, gap, answer, sort, kp, talk, card]          // kp перед talk: в меню вкладки «Karta Polaka» «Ответ по смыслу» стоит первым

/** Собрать реестр; дубль kind или id шаблона — ошибка (скопировал папку и забыл переименовать — упадёт сразу, а не затрёт чужое упражнение) */
export function makeRegistry(list: ExerciseDef[]) {
  const map = new Map<string, ExerciseDef>(), ids = new Map<string, string>()          // ids: id шаблона → kind
  for (const d of list) {
    if (map.has(d.kind)) throw new Error(`exercises/defs: тип «${d.kind}» уже есть — у скопированной папки поменяйте kind`)
    map.set(d.kind, d)
    for (const t of d.templates) {
      if (ids.has(t.id)) throw new Error(`exercises/defs: шаблон «${t.id}» уже есть у «${ids.get(t.id)}» — у скопированной папки поменяйте id шаблонов`)
      ids.set(t.id, d.kind)
    }
  }
  return (kind: unknown): ExerciseDef | undefined => map.get(String(kind))
}

/** Описание типа экрана; undefined — тип ещё не перенесён (работает по-старому) */
export const defOf = makeRegistry(DEFS)
