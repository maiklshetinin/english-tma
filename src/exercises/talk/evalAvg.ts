// «Среднее» по всем проверкам речи: уровни A1–C2 (с «+») → числа, среднее, округление до ближайшей ступени
const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2']
export interface Lv { level: string; plus?: boolean }

export function avgLevel(reps: (Lv | null | undefined)[]): string {
  const n: number[] = []
  for (const r of reps) {
    const i = r ? LEVELS.indexOf(String(r.level).toUpperCase()) : -1
    if (i >= 0) n.push(i * 2 + (r!.plus ? 1 : 0))
  }
  if (!n.length) return ''
  const v = Math.round(n.reduce((a, b) => a + b, 0) / n.length)
  return LEVELS[Math.floor(v / 2)] + (v % 2 ? '+' : '')
}
