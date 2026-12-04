// Подсветка ошибок (вариант B, 4.12.2026): сравнение реплики ученика с эталоном по словам.
// Регистр и знаки препинания не считаются ошибкой («A chciałbym» против «Chciałbym» — «A» лишнее, остальное совпало).
// Слово, которое почти совпало («przebudzenie» → «przebudzeniem», «umyłem» → «myłem»), помечаем только отличающуюся часть, а не всё слово.
export interface Part { t: string; d?: boolean; m?: boolean }          // d — ошибка (зачёркнуть / подсветить), m — у слова ученика не хватает окончания (волнистое подчёркивание)
export type Word = Part[]
const key = (w: string) => w.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')
const words = (s: string) => String(s ?? '').split(/\s+/).filter(Boolean)
const PUNCT = /[^\p{L}\p{N}]+$/u
const whole = (w: string): Word => [{ t: w, d: true }]
// время цифрами («10:00», «9.30») против слов («dziesiątej») — не ошибка (5.12.2026): такой отрезок не подсвечиваем ни у ученика, ни у эталона
const TIME = /^\W*\d{1,2}[:.]\d{2}\W*$/

/** Пара «сказал» / «надо»: общее начало и общий конец остаются обычными, отличающаяся середина — d («umyłem» → «myłem»: зачёркнуто только «u»). Слова совсем разные — помечаем целиком */
function pair(x: string, y: string): [Word, Word] | null {
  const px = PUNCT.exec(x)?.[0] ?? '', py = PUNCT.exec(y)?.[0] ?? ''
  const cx = px ? x.slice(0, -px.length) : x, cy = py ? y.slice(0, -py.length) : y
  const lim = Math.min(cx.length, cy.length)
  let k = 0, e = 0
  while (k < lim && cx[k].toLowerCase() === cy[k].toLowerCase()) k++
  while (e < lim - k && cx[cx.length - 1 - e].toLowerCase() === cy[cy.length - 1 - e].toLowerCase()) e++
  if (k + e < 2 || (k + e) * 2 < lim) return null
  const mk = (c: string, p: string): Word => [...(k ? [{ t: c.slice(0, k) }] : []), ...(c.length - k - e > 0 ? [{ t: c.slice(k, c.length - e), d: true }] : []), ...(e ? [{ t: c.slice(c.length - e) }] : []), ...(p ? [{ t: p }] : [])]
  const A = mk(cx, px)
  if (cx.length - k - e <= 0 && cy.length - k - e > 0) for (const q of A) if (q.t !== px) q.m = true          // ученик недосказал («otworzył» → «otworzyłem»): зачёркивать нечего — помечаем всё слово, а в эталоне подсвечено недостающее (6.12.2026)
  return [A, mk(cy, py)]
}

/** said — слова ученика (части d зачёркиваем), fix — слова эталона (части d подсвечиваем) */
export function diffWords(said: string, fixed: string): { said: Word[]; fix: Word[] } {
  const a = words(said), b = words(fixed), ka = a.map(key), kb = b.map(key)
  const n = a.length, m = b.length
  const L: number[][] = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0))          // наибольшая общая подпоследовательность
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = ka[i] && ka[i] === kb[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1])
  const sa: Word[] = [], sb: Word[] = []
  let ra: string[] = [], rb: string[] = []
  const flush = (end = false) => {          // отрезок между совпадениями: для каждого слова эталона ищем по порядку похожее слово ученика (пара), остальное — целиком
    const ws = (w: string): Word => key(w) ? whole(w) : [{ t: w }]          // слово из одной пунктуации не зачёркиваем
    const only = (l: string[]) => l.filter(key).length > 0 && l.filter(key).every(w => TIME.test(w))
    if (ra.length && rb.length && (only(ra) || only(rb))) { for (const w of ra) sa.push([{ t: w }]); for (const w of rb) sb.push([{ t: w }]); ra = []; rb = []; return }          // «10:00» ↔ «dziesiątej» (в любую сторону)
    if (!rb.length && (!sa.length || end)) { for (const w of ra) sa.push([{ t: w }]); ra = []; return }          // лишние слова ученика в самом начале или конце реплики («Hello, …»), которым в эталоне ничего не соответствует, — вне поправленного куска, не зачёркиваем (6.12.2026)
    let p = 0
    for (const y of rb) {
      let q = -1, pr: [Word, Word] | null = null
      for (let r = p; r < ra.length && !pr; r++) if (key(ra[r]) && key(y)) { pr = pair(ra[r], y); if (pr) q = r }
      if (pr) { for (; p < q; p++) sa.push(ws(ra[p])); sa.push(pr[0]); sb.push(pr[1]); p = q + 1 }
      else sb.push(whole(y))
    }
    for (; p < ra.length; p++) sa.push(ws(ra[p]))
    ra = []; rb = []
  }
  let i = 0, j = 0
  while (i < n || j < m) {
    if (i < n && j < m && ka[i] && ka[i] === kb[j]) { flush(); sa.push([{ t: a[i++] }]); sb.push([{ t: b[j++] }]) }
    else if (j >= m || (i < n && L[i + 1][j] >= L[i][j + 1])) ra.push(a[i++])
    else rb.push(b[j++])
  }
  flush(true)
  if (b.length < a.length * 0.6) {          // эталон — только кусок фразы («od pobudki»): слова ученика вне этого куска Gemini не разбирала, их не зачёркиваем
    const hit = (w: Word) => w.some(p => !p.d)
    const idx = sa.map((w, x) => (hit(w) && w.some(p => key(p.t)) ? x : -1)).filter(x => x >= 0)
    const lo = idx.length ? idx[0] : sa.length, hi = idx.length ? idx[idx.length - 1] : -1
    sa.forEach((w, x) => { if (x < lo || x > hi) w.forEach(p => { delete p.d }) })
  }
  return { said: sa, fix: sb }
}
