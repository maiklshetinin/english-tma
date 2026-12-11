// Слово, выбранное в уроке (WordPop.vue): чистим выделенное.

/** Без кавычек, скобок и знаков по краям. Пусто или слишком длинно для словаря — '' */
export function cleanPick(raw: string): string {
  const s = String(raw ?? '').replace(/\s+/g, ' ').replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')
  return /\p{L}/u.test(s) && s.length <= 80 ? s : ''
}
