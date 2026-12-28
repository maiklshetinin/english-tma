// Итог по всем проверкам речи (КП и «Разговор»). Каждая проверка переслушивает запись с начала, поэтому одни и те же ошибки
// приходят повторно: повтор отбрасываем, ошибка числится за той проверкой, где встретилась впервые.
import { reactive, computed } from 'vue'
import { CRIT } from '../../utils/speech'
import { avgLevel } from './speechLevel'

const norm = (t) => String(t || '').toLowerCase().normalize('NFC').replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim()
const inside = (long, short) => ` ${long} `.includes(` ${short} `)

/** одна и та же ошибка: та же цитата, или одна цитата (от двух слов) внутри другой вместе с исправлением */
export function sameMistake(a, b) {
  const q1 = norm(a.quote), q2 = norm(b.quote)
  if (q1 === q2) return true
  const [s, l] = q1.length <= q2.length ? [a, b] : [b, a], sq = norm(s.quote)
  return sq.includes(' ') && inside(norm(l.quote), sq) && inside(norm(l.fix), norm(s.fix))
}

/** segs [{ n, rep }] → группы по проверкам, только новые ошибки: [{ n, level, items: [{ id, n, quote, fix, why }] }] */
export function mistakeGroups(segs) {
  const seen = [], out = []
  for (const g of segs) {
    if (!g.rep) continue
    const items = []
    for (const m of g.rep.mistakes) {
      if (seen.some((x) => sameMistake(x, m))) continue
      const it = { ...m, n: g.n, id: `${g.n}:${norm(m.quote)}` }
      seen.push(it); items.push(it)
    }
    out.push({ n: g.n, level: g.rep.level + (g.rep.plus ? '+' : ''), items })
  }
  return out
}

/** общий отчёт: уровень и баллы — среднее по проверкам, тексты (итог, советы, произношение) — из последней */
export function totalReport(segs) {
  const reps = segs.map((g) => g.rep).filter(Boolean)
  if (!reps.length) return null
  const mean = (f) => Math.round(reps.reduce((a, r) => a + f(r), 0) / reps.length)
  const last = reps.at(-1), lv = avgLevel(reps)
  return { ...last, level: lv.replace('+', ''), plus: lv.endsWith('+'), checks: reps.length,
    confidence: mean((r) => r.confidence), intelligibility: mean((r) => r.intelligibility),
    scores: Object.fromEntries(Object.keys(CRIT).map((k) => [k, mean((r) => r.scores[k])])),
    read: reps.some((r) => r.read), readWhy: [...reps].reverse().find((r) => r.read)?.readWhy ?? '',
    dropped: reps.reduce((a, r) => a + (r.dropped || 0), 0) }
}

/** что ученик сделал с ошибками: closed — закрыл уведомление (в итоге осталась), removed — «Не ошибка», folded — список свёрнут */
export const newMistakeUi = () => reactive({ closed: {}, removed: {}, folded: false })

/** всё для экрана: segs и ui — функциями, чтобы следить за заменой объектов */
export function useSpeechSum(segs, ui) {
  const groups = computed(() => mistakeGroups(segs()))
  const report = computed(() => totalReport(segs()))
  const pending = computed(() => groups.value.flatMap((g) => g.items).filter((m) => !ui().closed[m.id] && !ui().removed[m.id]).reverse())          // новые — сверху
  const newIn = (n) => groups.value.find((g) => g.n === n)?.items.length ?? 0
  return { groups, report, pending, newIn }
}
