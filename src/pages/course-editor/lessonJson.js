// Скачать упражнения урока одним файлом: массив JSON, где каждый элемент — упражнение в том же виде,
// в каком оно лежит в tools/json (например { "type": "pl-kpblurtext5", "text": …, "ideal": …, "n": 1 }).
// Всё берётся с экрана, как он сейчас в редакторе (то, что поправили после перетаскивания, попадает в файл):
//  • type + text / ideal / star / n — то, что задаёт автор (из stepJson экрана);
//  • шаблон не опознан — запасной вариант: полный stepJson(s).
import { stepJson, tplOf, typeId, TEMPLATES } from '../../utils/lesson'

const FIRST = ['text', 'ideal', 'star', 'n']

/** Одно упражнение в «файловом» виде */
export function stepSource(s) {
  const cur = stepJson(s) ?? {}
  const t = TEMPLATES.find((x) => x.id === tplOf(s))
  if (!t) return cur
  const o = { type: typeId(t.id) }
  for (const k of FIRST) { const v = cur[k]; if (v != null && v !== '' && v !== false && v !== 0) o[k] = v }
  return o
}

/** Массив упражнений урока */
export const lessonSources = (lesson) => (lesson?.steps ?? []).map(stepSource)

const clean = (t) => String(t || '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80)

/** Имя файла: «Chapter-1-5.json» — название главы и через дефис номера вопросов (поле n): наименьший и наибольший.
 *  Один номер — «Chapter-3.json»; номеров нет — просто название главы. Главы нет (урок на доске) — название урока. */
export function lessonFileName(chapterTitle, lesson, list = lessonSources(lesson)) {
  const ns = list.map((o) => +o?.n).filter((n) => Number.isFinite(n) && n > 0)
  const base = clean(chapterTitle) || clean(lesson?.title) || 'lesson'
  if (!ns.length) return base + '.json'
  const a = Math.min(...ns), b = Math.max(...ns)
  return `${base}-${a === b ? a : a + '-' + b}.json`
}

/** Скачать массив упражнений урока. Возвращает имя файла (пусто — упражнений нет) */
export function downloadLessonJson(lesson, chapterTitle = '') {
  const list = lessonSources(lesson)
  if (!list.length) return ''
  const name = lessonFileName(chapterTitle, lesson, list)
  const url = URL.createObjectURL(new Blob([JSON.stringify(list, null, 2)], { type: 'application/json' }))
  const a = document.createElement('a'); a.href = url; a.download = name; a.click()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
  return name
}
