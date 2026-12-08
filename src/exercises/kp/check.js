// «Ответ по смыслу»: итог «Готово». Процент и «не прозвучало» уже посчитаны по ходу речи (KpText → kpNet[id].res), поэтому ждать нечего —
// «Готово» подводит итог сразу. Плеер (pages/courses/components/LessonPlayer.vue) только вызывает kpResult и ничего не знает про kpNet / kpCfg.
import { kpNet } from './session'
import { kpCfg } from './defaults'

/** Итог ответа: { score, ok, missed, feedback, site, live, model } — кладётся в st.ai плеера */
export function kpResult(s) {
  const b = kpNet[s.id]?.res ?? { pct: 0, missed: [], total: 0, ok: 0 }, need = kpCfg(s).pass
  return { score: b.pct, ok: b.pct >= need, missed: b.missed, feedback: b.note || 'Live ещё ничего не засчитал', site: 'Gemini Live', live: true, model: kpNet[s.id]?.model || '' }
}
