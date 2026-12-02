// Единый порядок учеников в группе — по алфавиту (как в панели учеников). В lesson.studentIds порядок «как добавляли»
// (у одной группы он может отличаться от урока к уроку), поэтому везде, где показываем состав урока, сортируем этой функцией.
export const byName = (a: string, b: string): number => a.localeCompare(b, 'ru')

/** Элементы (ученики или id) в алфавитном порядке имён; nameOf — как получить имя. Исходный массив не меняется. */
export function sortedByName<T>(items: T[], nameOf: (x: T) => string | undefined): T[] {
  return [...items].sort((a, b) => byName(nameOf(a) ?? '', nameOf(b) ?? ''))
}
