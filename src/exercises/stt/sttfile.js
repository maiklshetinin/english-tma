// Столбики «волны» голосового сообщения (Talk.vue): громкости по 100 мс → BARS значений 0..1.
export const BARS = 36                   // столбиков «волны» в голосовом сообщении

/** Громкости по 100 мс → BARS столбиков 0..1 (как волна голосового в Telegram) */
export function bars(levels, n = BARS) {
  if (!levels.length) return Array(n).fill(0.08)
  const out = []
  for (let i = 0; i < n; i++) {
    const a = Math.floor(i * levels.length / n), b = Math.max(a + 1, Math.floor((i + 1) * levels.length / n))
    out.push(Math.max(...levels.slice(a, b)))
  }
  const top = Math.max(...out) || 1
  return out.map((v) => Math.max(0.08, v / top))
}
