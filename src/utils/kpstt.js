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
