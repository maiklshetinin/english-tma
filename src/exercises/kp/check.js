// «Ответ по смыслу»: итог «Готово». Процент и «не прозвучало» уже посчитаны по ходу речи (KpText → kpNet[id].res), поэтому ждать нечего —
// «Готово» подводит итог сразу. Плеер (pages/courses/components/LessonPlayer.vue) только вызывает kpResult и ничего не знает про kpNet / kpCfg.
import { kpNet } from './session'
import { kpCfg } from './defaults'

/** Подсказка оценки FSRS по проценту: 1 Снова (ниже зачёта), 2 Трудно (зачёт … 74 %), 3 Хорошо (75 … 89 %), 4 Легко (от 90 %).
 *  Только подсвечивает кнопку в подвале — выбор за учеником (LessonPlayer). Выше зачёта пороги не ниже самого зачёта: при pass 80 «Трудно» нет */
export function kpGrade(pct, pass) {
  if (pct < pass) return 1
  return pct >= 90 ? 4 : pct >= 75 ? 3 : 2
}

/** Итог ответа: { score, ok, grade, missed, feedback } — кладётся в st.kp плеера; grade — какая из 4 кнопок подсвечена */
export function kpResult(s) {
  const b = kpNet[s.id]?.res ?? { pct: 0, missed: [], total: 0, ok: 0 }, need = kpCfg(s).pass
  return { score: b.pct, ok: b.pct >= need, grade: kpGrade(b.pct, need), missed: b.missed, feedback: b.note || 'Live ещё ничего не засчитал' }
}
