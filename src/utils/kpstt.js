// «Live · текст под блюром · поток + Transcribe» (kpblurtext4, ballStt, 02.12.2026): вторая расшифровка речи.
// Live понимает польскую речь, но в `said` часто пишет её кириллицей. Рядом работает Gemini 3.5 Transcribe Live (только распознавание, тот же звук) —
// его текст польскими буквами. Правило одно: у Live кириллица (или текста нет) — берём Transcribe как есть; иначе — Live. Чистые функции, без импортов (тест: kpstt.test.ts)

/** В тексте есть буквы не латинского письма (кириллица и т.п.) — для польского это «плохие символы» */
export const hasForeign = (s) => /(?![\p{Script=Latin}])\p{L}/u.test(String(s ?? ''))

/** Какой текст считать сказанным: live — `said` от Live, stt — что за это нажатие расслышал Transcribe.
 *  → { said, src: 'live' | 'stt', why } */
export function pickSaid(live, stt) {
  const l = String(live ?? '').trim(), t = String(stt ?? '').trim()
  if (t && (!l || hasForeign(l))) return { said: t, src: 'stt', why: l ? 'у Live кириллица' : 'у Live нет текста' }
  return { said: l, src: 'live', why: '' }
}
