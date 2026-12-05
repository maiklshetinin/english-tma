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

/** Слова эталона, открытые по совпадению с расшифровками. texts — массив строк (Live, Transcribe, ...).
 *  → { pct, hit: boolean[], words: [{ w, s }], missed: string[], items: [] (для совместимости с saidCover), matched: число открытых слов } */
export function directCover(ideal, texts) {
  const words = plainD(ideal).split(/\s+/).filter(Boolean).map((w) => ({ w, s: stemD(w) })).filter((x) => x.s)
  const toks = (Array.isArray(texts) ? texts : [texts]).flatMap((t) => String(t ?? '').split(/\s+/)).map(lowD).filter(Boolean)
  const set = new Set(toks.map((t) => t.slice(0, 5))), digits = toks.filter((t) => /^\d+$/.test(t))
  const digPre = digits.flatMap((d) => numPre(d)), hit = words.map(() => false)
  const sentEnd = (j) => /[.!?]$/.test(words[j].w)          // слово последнее в предложении
  const near = (i) => [i - 1 >= 0 && !sentEnd(i - 1) ? i - 1 : -1, i + 1 < words.length && !sentEnd(i) ? i + 1 : -1].filter((j) => j >= 0)
  // 1) сильные: 5+ букв, числа
  words.forEach((x, i) => {
    const lw = lowD(x.w)
    if (/^\d+$/.test(lw)) { if (digits.includes(lw) || numPre(lw).some((p) => toks.some((t) => t.startsWith(p)))) hit[i] = true; return }
    if (x.s.length >= 5 && set.has(x.s)) hit[i] = true
    else if (digPre.length && digPre.some((p) => lw.startsWith(p)) && lw.length >= 3) hit[i] = true
  })
  // 2) 3–4 буквы: есть в расшифровке и рядом открыто сильное слово (по состоянию после шага 1)
  const h1 = [...hit]
  words.forEach((x, i) => { if (!hit[i] && x.s.length >= 3 && x.s.length < 5 && set.has(x.s) && near(i).some((j) => h1[j])) hit[i] = true })
  // 3) 1–2 буквы: рядом открыто слово и оно есть в расшифровке, либо зажато между двумя открытыми
  const h2 = [...hit]
  words.forEach((x, i) => {
    if (hit[i] || x.s.length >= 3) return
    const nb = near(i), prev = i > 0 && !sentEnd(i - 1) && h2[i - 1], next = !sentEnd(i) && h2[i + 1]
    if ((set.has(x.s) && nb.some((j) => h2[j])) || (prev && next)) hit[i] = true
  })
  // 4) ещё раз 3–4 буквы — теперь и рядом с открытым коротким («z Miry»)
  const h3 = [...hit]
  words.forEach((x, i) => { if (!hit[i] && x.s.length >= 3 && x.s.length < 5 && set.has(x.s) && near(i).some((j) => h3[j])) hit[i] = true })
  const missed = []; let run = []
  const end = () => { if (run.length >= 3) missed.push(run.join(' ').replace(/[,;:]$/, '')); run = [] }
  words.forEach((x, i) => { if (hit[i]) end(); else { run.push(x.w); if (/[.!?]$/.test(x.w)) end() } }); end()
  const matched = hit.filter(Boolean).length
  return { pct: words.length ? Math.round((matched / words.length) * 100) : 0, hit, words, missed, items: [], matched }
}
