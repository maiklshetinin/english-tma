// «Распредели по колонкам» / «Заполни таблицу»: раскладка и проверка таблицы — общее для описания (def.ts), вида (Sort.vue) и плеера. lesson.ts заново экспортирует.
import type { Step } from '../../../utils/lesson'

/** «Заполни таблицу»: колонки → образцы (вписаны заранее) и сколько клеток вписывать; строк — не меньше rows */
export function twLayout(s: Step) {
  const it = (s.items ?? []).filter(x => x.w?.trim() || x.a?.trim()), cols = (s.cols ?? []).map((_, ci) => {
    const all = it.filter(x => x.c === ci && x.a?.trim()), ex = s.noEx ? [] : all.filter(x => x.ex)
    return { ex, need: all.length - ex.length }
  })
  const rows = Math.max((s.rows as number) ?? 0, ...cols.map(c => c.ex.length + c.need), 1)
  return { cols, rows, bank: it.filter(x => x.w?.trim()) }
}
/** Проверка таблицы: в колонке порядок не важен — каждое вписанное слово ищем среди ещё не найденных ответов колонки (a: «leaves/leafs») */
export function twCheck(s: Step, typed: string[][]) {
  const n = (v?: string) => { const x = (v ?? '').replace(/[’‘`]/g, "'").replace(/\s+/g, ' ').trim(); return s.cs ? x : x.toLowerCase() }
  const miss: string[] = []
  const ok = (s.cols ?? []).map((_, ci) => {
    const left = (s.items ?? []).filter(x => x.c === ci && x.a?.trim() && (s.noEx || !x.ex)).map(x => ({ w: x.a!.split('/')[0].trim(), a: x.a!.split('/').map(n).filter(Boolean) }))
    const res = (typed[ci] ?? []).map(v => { if (!n(v)) return null; const k = left.findIndex(a => a.a.includes(n(v))); if (k < 0) return false; left.splice(k, 1); return true })
    miss.push(...left.map(a => a.w))
    return res
  })
  return { ok, miss, all: !miss.length && ok.every(c => c.every(v => v !== false)) }
}
