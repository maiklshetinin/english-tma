// «Live · текст под блюром · поток + Transcribe» (kpblurtext4, ballStt, 02.12.2026): вторая расшифровка речи.
// Live понимает польскую речь, но в `said` часто пишет её кириллицей. Рядом работает Gemini 3.5 Transcribe Live (только распознавание, тот же звук) —
// его текст польскими буквами. Правило одно: у Live кириллица (или текста нет) — берём Transcribe как есть; иначе — Live.
// 03.12.2026: если источник — Live, а Transcribe что-то расслышал, его текст отдаём как `alt`: слова эталона ищем и в нём (Live латиницей, но с ошибкой: «Smyry» вместо «z Miry»). Чистые функции, без импортов (тест: kpstt.test.ts)

/** В тексте есть буквы не латинского письма (кириллица и т.п.) — для польского это «плохие символы» */
export const hasForeign = (s) => /(?![\p{Script=Latin}])\p{L}/u.test(String(s ?? ''))

/** kpblurtext5 (ballTr, 05.12.2026): сказанное — ТОЛЬКО то, что расслышал Transcribe; текст Live не берём и не показываем (Live лишь находит куски эталона).
 *  Transcribe ничего не расслышал → said пустой и strict: saidCover не открывает ни слова (при пустом said он открыл бы весь кусок, как в kpblurtext1-3) */
export function pickTr(stt) {
  const t = String(stt ?? '').trim()
  return { said: t, src: 'stt', why: t ? 'только Transcribe' : 'Transcribe ничего не расслышал', alt: '', strict: true }
}

/** Какой текст считать сказанным: live — `said` от Live, stt — что за это нажатие расслышал Transcribe.
 *  → { said, src: 'live' | 'stt', why, alt } — alt: второй текст для поиска слов эталона (Transcribe, когда источник Live) */
export function pickSaid(live, stt) {
  const l = String(live ?? '').trim(), t = String(stt ?? '').trim()
  if (t && (!l || hasForeign(l))) return { said: t, src: 'stt', why: l ? 'у Live кириллица' : 'у Live нет текста', alt: '' }
  return { said: l, src: 'live', why: t ? 'слова ищем и в Transcribe' : '', alt: t }
}

// ======  kpblurtext5 (ballTr, 05.12.2026): прямое совпадение  ======
// Куски от Live (cover / ref) НЕ используются и ничего не проверяется: слова эталона ищем прямо в двух расшифровках —
// что «слышит» Live (кириллица и польский) и что расслышал Transcribe Live — и открываем слово, если оно там есть.
// Правила (чтобы «w», «na», «jest» не открывались случайно):
//  1) слово из 5+ букв (основа — первые 5 букв, как везде) открывается само, если его основа есть в любой из расшифровок;
//  2) короткое слово (3–4 буквы) — если основа есть в расшифровке И рядом (в том же предложении) открыто соседнее слово;
//  3) совсем короткое (1–2 буквы: «w», «z», «na») — если рядом открыто слово и оно либо есть в расшифровке, либо зажато между двумя открытыми (ASR их часто глотает);
//  4) числа: цифра в эталоне ↔ числительное словом в расшифровке («6» ↔ «szóstego») и наоборот («cztery» ↔ «4»).
const stemD = (w) => String(w).toLowerCase().normalize('NFC').replace(/[^\p{L}\p{N}]/gu, '').slice(0, 5)
const lowD = (w) => String(w).toLowerCase().normalize('NFC').replace(/[^\p{L}\p{N}]/gu, '')
const plainD = (t) => String(t || '').replace(/\*\*|==|(^|\s)_|_(\s|$)/g, '$1$2').replace(/^• /gm, '- ')
const NUMP = { 0: ['zer'], 1: ['jed', 'pierw'], 2: ['dwa', 'dwie', 'dwó', 'dwu', 'drug'], 3: ['trzy', 'trzec', 'trzej'], 4: ['czter', 'czwar'], 5: ['pięć', 'pięci', 'piąt'],
  6: ['sześ', 'szóst'], 7: ['siedem', 'siedmi', 'siódm'], 8: ['osiem', 'ośmi', 'ósm'], 9: ['dziewię', 'dziewią'], 10: ['dziesię', 'dziesią'], 11: ['jedena'], 12: ['dwuna'], 13: ['trzyna'],
  14: ['czterna'], 15: ['piętna'], 16: ['szesna'], 17: ['siedemna'], 18: ['osiemna'], 19: ['dziewiętna'], 20: ['dwadzie', 'dwudzie'], 30: ['trzydzie'], 40: ['czterdzie'],
  50: ['pięćdzie'], 60: ['sześćdzie'], 70: ['siedemdzie'], 80: ['osiemdzie'], 90: ['dziewięćdzie'], 100: ['sto', 'set'], 1000: ['tysi'] }
const numPre = (t) => { const n = +t; if (NUMP[n]) return NUMP[n]; if (n > 20 && n < 100) return [...(NUMP[n - (n % 10)] ?? []), ...(NUMP[n % 10] ?? [])]; return [] }

const foldD = (w) => lowD(w).normalize('NFD').replace(/\p{M}/gu, '').replace(/ł/g, 'l')          // без диакритики: «Mikołaja» = «Mikolaja» (Live часто их теряет)
/** Слово речи t подходит слову эталона w: то же слово или одно — начало другого (окончание: «biskup» = «biskupa», разница ≤ 3 буквы).
 *  Только так: «Mikołajki» и «Mikołaja» — РАЗНЫЕ слова (общее начало «Mikołaj» ещё не совпадение), раньше по первым 5 буквам открывались оба */
const sameWord = (w, t) => { if (w === t) return true; const [a, b] = w.length <= t.length ? [w, t] : [t, w]; return a.length >= 5 && b.length - a.length <= 3 && b.startsWith(a) }

// 06.12.2026: две расшифровки пишут ОДНУ речь, но с разной задержкой и ошибками («Mikołajki» / «Mikołaja»). Выравниваем их друг по другу (в порядке следования):
// слова-пары — это одно сказанное слово. Потрачено слово в одной расшифровке — парное в другой тоже потрачено, и «опоздавшая»/переврaнная версия не откроет похожее слово дальше по эталону
const lev = (a, b) => { const m = a.length, n = b.length; let p = Array.from({ length: n + 1 }, (_, j) => j); for (let i = 1; i <= m; i++) { const c = [i]; for (let j = 1; j <= n; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = c } return p[n] }
const simW = (a, b) => { if (!a || !b) return 0; if (a === b) return 3; if (a.length < 4 || b.length < 4) return 0; if (sameWord(a, b)) return 2; const d = lev(a, b), L = Math.max(a.length, b.length); return d <= 1 || (L >= 7 && d <= 2) ? 2 : 0 }
/** 06.12.2026: Live часто «повторяет» уже сказанное (тот же кусок 2–3 раза подряд, хотя человек сказал его один раз). Повтор — это 3+ слова подряд, которые уже встречались раньше в той же расшифровке:
 *  такие слова — эхо, они не участвуют в банке (иначе лишний «kraszanka» открыл бы «kraszanki» в конце эталона). → boolean[] */
function echoW(a) {
  const n = a.length, e = a.map(() => false)
  for (let j = 1; j < n; j++) {
    if (e[j] || !a[j]) continue
    if (a[j] === a[j - 1] && a[j].length >= 3) { e[j] = true; continue }          // заикание: то же слово подряд («kolory kolory») — второе эхо
    let best = 0
    for (let i = 0; i < j; i++) { let L = 0; while (j + L < n && a[i + L] && a[i + L] === a[j + L]) L++; if (L > best) best = L }
    if (best >= 3) { for (let k = 0; k < best; k++) e[j + k] = true; j += best - 1 }
  }
  return e
}
/** a, b — массивы слов (после foldD). → [пары индексов [i, j]] по возрастанию, максимум суммарного сходства */
function alignW(a, b) {
  const n = a.length, m = b.length; if (!n || !m) return []
  const S = Array.from({ length: n + 1 }, () => new Int32Array(m + 1))
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) { const w = simW(a[i - 1], b[j - 1]); S[i][j] = Math.max(S[i - 1][j], S[i][j - 1], w ? S[i - 1][j - 1] + w : 0) }
  const out = []; let i = n, j = m
  while (i > 0 && j > 0) { const w = simW(a[i - 1], b[j - 1]); if (w && S[i][j] === S[i - 1][j - 1] + w) { out.push([i - 1, j - 1]); i--; j-- } else if (S[i][j] === S[i - 1][j]) i--; else j-- }
  return out.reverse()
}

/** Слова эталона, открытые по совпадению с расшифровками. texts — массив строк (Live, Transcribe, ...).
 *  Слабая проверка (05.12.2026): сказанное слово открывает ОДНО слово эталона — каждое слово речи «тратится» (в обеих расшифровках сразу, они пишут одну и ту же речь),
 *  поэтому «Mikołajki» не откроет заодно и «Mikołaja», а одно «Mikołaja» — только первое такое слово эталона, не все.
 *  prev — boolean[] открытых ранее слов: они остаются открытыми.
 *  tail[i] — сколько последних букв открытого слова размыто (не совпали); prevTail — то же с прошлого раза.
 *  → { pct, hit: boolean[], words: [{ w, s }], missed: string[], items: [] (для совместимости с saidCover), matched: число открытых слов } */
export function directCover(ideal, texts, prev = [], prevTail = [], prevSrc = [], opts = {}) {
  const words = plainD(ideal).split(/\s+/).filter(Boolean).map((w) => ({ w, s: stemD(w) })).filter((x) => x.s)
  const raw = (Array.isArray(texts) ? texts : [texts]).map((t) => String(t ?? '').split(/\s+/).filter(Boolean))
  const list = raw.map((a) => a.map(foldD))          // выровнено с raw (пустые после свёртки — как есть)
  // opts.uniq[k] — для k-й расшифровки (Live — первая) принимаем каждое слово только ОДИН раз: Live повторяет сказанное по кругу («kolory kolory jajko Pisanka jest…»),
  // повторы — эхо, в банк не идут (06.12.2026). Повтор слов, которые человек правда сказал дважды, ловит вторая расшифровка
  const echo = list.map((a, k) => { const e = echoW(a); if (opts?.uniq?.[k]) { const seen = new Set(); a.forEach((t, j) => { if (!t) return; if (seen.has(t)) e[j] = true; else seen.add(t) }) } return e })
  const pools = list.map((a, k) => a.map((t, j) => ({ t, k, used: echo[k][j], echo: echo[k][j], on: false })))          // эхо сразу «потрачено» — в банке его нет          // у каждой расшифровки свои слова; on — подсветить в чате (зачтено)
  const pair = new Map()          // слово речи → парное слово другой расшифровки
  if (pools.length === 2) for (const [x, y] of alignW(list[0].map((t, j) => (echo[0][j] ? '' : t)), list[1].map((t, j) => (echo[1][j] ? '' : t)))) { pair.set(pools[0][x], pools[1][y]); pair.set(pools[1][y], pools[0][x]) }
  const toks = list.flatMap((a, k) => a.filter((_, j) => !echo[k][j])).filter(Boolean), exact = new Set(toks), digits = toks.filter((t) => /^\d+$/.test(t))
  const digPre = digits.flatMap((d) => numPre(d)), hit = words.map((_, i) => !!prev?.[i]), tail = words.map((_, i) => (prev?.[i] ? prevTail?.[i] || 0 : 0)), src = words.map((_, i) => (prev?.[i] ? prevSrc?.[i] || 0 : 0))          // src[i] — какая расшифровка открыла слово: бит 1 — первая (Live), бит 2 — вторая (Transcribe)          // 06.12.2026: prev — уже открытые слова: открытое не закрывается (расшифровка могла измениться/очиститься)
  const sentEnd = (j) => /[.!?]$/.test(words[j].w)          // слово последнее в предложении
  const near = (i) => [i - 1 >= 0 && !sentEnd(i - 1) ? i - 1 : -1, i + 1 < words.length && !sentEnd(i) ? i + 1 : -1].filter((j) => j >= 0)
  // слово эталона берёт себе слово речи из каждой расшифровки: сначала точное, потом с другим окончанием; взяли — другим словам эталона оно уже не достанется
  // потратить слово речи на слово эталона i; парное слово другой расшифровки тоже тратится (ws[i] — в каких расшифровках слово i уже взяло своё)
  const ws = words.map(() => new Set())
  const spend = (tk, i, okw) => { tk.used = tk.on = true; src[i] |= 1 << tk.k; ws[i].add(tk.k); const o = pair.get(tk); if (o && !o.used) { o.used = o.on = true; src[i] |= 1 << o.k; if (okw(o.t)) ws[i].add(o.k) } }
  const take = (fw, i) => { let got = false; const okw = (t) => t === fw || sameWord(fw, t); pools.forEach((pool, k) => { if (ws[i].has(k)) { got = true; return } const t = pool.find((x) => !x.used && x.t === fw) || pool.find((x) => !x.used && sameWord(fw, x.t)); if (t) { spend(t, i, okw); got = true } }); return got }
  // 1) сильные: 5+ букв, числа
  words.forEach((x, i) => {
    const lw = lowD(x.w), fw = foldD(x.w)
    if (/^\d+$/.test(lw)) { if (digits.includes(lw) || numPre(lw).some((p) => toks.some((t) => t.startsWith(foldD(p))))) hit[i] = true; return }
    if (fw.length >= 5 && take(fw, i)) { hit[i] = true; tail[i] = 0 }          // сказано целиком — размытие снимается
    else if (digPre.length && digPre.some((p) => fw.startsWith(foldD(p))) && fw.length >= 3) hit[i] = true
  })
  // 1б) 06.12.2026: «почти слово» — не совпали 1–2 ПОСЛЕДНИЕ буквы (5+ букв, общее начало ≥ 3 и ≥ длина−2): слово открывается, а несовпавшие последние буквы остаются размытыми (tail[i] — сколько).
  // Уже открытое с размытым хвостом (в т.ч. из прошлого раза) тоже «тратит» своё слово речи — иначе то же слово речи открыло бы ещё одно слово эталона
  words.forEach((x, i) => {
    if (hit[i] && !tail[i]) return
    const fw = foldD(x.w); if (fw.length < 5) return
    for (const pool of pools) for (const t of pool) {
      if (t.used) continue
      let cp = 0; while (cp < fw.length && cp < t.t.length && fw[cp] === t.t[cp]) cp++
      if (cp >= 3 && fw.length - cp >= 1 && fw.length - cp <= 2 && t.t.length - cp <= 3) {
        const nt = fw.length - cp; tail[i] = hit[i] ? Math.min(tail[i], nt) : nt; hit[i] = true; spend(t, i, (v) => v === t.t)
        pools.forEach((q, qk) => { if (ws[i].has(qk)) return; const o = q.find((y) => !y.used && y.t === t.t); if (o) spend(o, i, () => true) })
        return
      }
    }
  })
  // 2) 3–4 буквы: слово есть в расшифровке (целиком) и рядом открыто сильное слово (по состоянию после шага 1)
  const h1 = [...hit]
  words.forEach((x, i) => { const fw = foldD(x.w); if (!hit[i] && fw.length >= 3 && fw.length < 5 && exact.has(fw) && near(i).some((j) => h1[j])) hit[i] = true })
  // 3) 1–2 буквы: рядом открыто слово и оно есть в расшифровке, либо зажато между двумя открытыми
  const h2 = [...hit]
  words.forEach((x, i) => {
    const fw = foldD(x.w); if (hit[i] || fw.length >= 3) return
    const nb = near(i), prev = i > 0 && !sentEnd(i - 1) && h2[i - 1], next = !sentEnd(i) && h2[i + 1]
    if ((exact.has(fw) && nb.some((j) => h2[j])) || (prev && next)) hit[i] = true
  })
  // 4) ещё раз 3–4 буквы — теперь и рядом с открытым коротким («z Miry»)
  const h3 = [...hit]
  words.forEach((x, i) => { const fw = foldD(x.w); if (!hit[i] && fw.length >= 3 && fw.length < 5 && exact.has(fw) && near(i).some((j) => h3[j])) hit[i] = true })
  // подсветка в чате: слова речи, по которым открыто слово эталона. Короткие слова и числа токены не «тратят», поэтому на каждое открытое слово эталона подсвечиваем РОВНО ОДНО слово речи —
  // то, у которого больше подсвеченных соседей (иначе «na», сказанное два раза, подсветилось бы оба раза при одном открытом «na»)
  words.forEach((x, i) => {
    if (!hit[i]) return
    const lw = lowD(x.w), fw = foldD(x.w), pre = /^\d+$/.test(lw) ? [lw, ...numPre(lw).map(foldD)] : null
    if (!pre && fw.length >= 5) return
    const ok = (t) => !!t.t && (pre ? t.t === lw || pre.slice(1).some((p) => t.t.startsWith(p)) : t.t === fw)
    const got = new Set()
    pools.forEach((pool, pk) => {
      if (got.has(pk)) return
      let best = -1, bs = -1
      pool.forEach((t, k) => { if (t.on || !ok(t)) return; const sc = (pool[k - 1]?.on ? 1 : 0) + (pool[k + 1]?.on ? 1 : 0); if (sc > bs) { bs = sc; best = k } })
      if (best >= 0) { pool[best].on = true; src[i] |= 1 << pk; const o = pair.get(pool[best]); if (o && !o.on) { o.on = true; src[i] |= 1 << o.k; if (ok(o)) got.add(o.k) } }
    })
  })
  const marks = raw.map((a, k) => a.map((w, j) => ({ w, on: pools[k][j].on, echo: pools[k][j].echo })))
  const missed = []; let run = []
  const end = () => { if (run.length >= 3) missed.push(run.join(' ').replace(/[,;:]$/, '')); run = [] }
  words.forEach((x, i) => { if (hit[i]) end(); else { run.push(x.w); if (/[.!?]$/.test(x.w)) end() } }); end()
  const matched = hit.filter(Boolean).length
  return { pct: words.length ? Math.round((matched / words.length) * 100) : 0, hit, tail, src, words, missed, items: [], matched, marks }
}
