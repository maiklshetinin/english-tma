// «Заполни пропуск»: разбор фразы с [пропусками] и сравнение ответа — общее для описания (def.ts) и вида (Gap.vue). lesson.ts заново экспортирует.

/** Фраза с пропуском: «And [you]?» → до, пропуск, после */
export function gapParts(p?: string) {
  const m = /^(.*?)\[([^\]]+)\](.*)$/s.exec(p ?? '')
  return m ? { a: m[1], gap: m[2].trim(), b: m[3] } : { a: p ?? '', gap: '', b: '' }
}
/** Ответ верный без учёта регистра, апострофов и знаков препинания */
const norm = (v?: string) => (v ?? '').toLowerCase().replace(/[’‘`]/g, "'").replace(/[^\p{L}\p{N}' ]+/gu, ' ').replace(/\s+/g, ' ').trim()
export const sameAnswer = (a?: string, b?: string) => !!norm(b) && norm(a) === norm(b)
// Упражнения по учебнику (17.11.2026): в пропуске можно несколько верных через «/» — [isn't/is not];
// пропусков в фразе — до двух (вписать); подсказка в скобках — просто текст фразы: «(He) [His] father is a doctor.»
export const GAPS_MAX = 2
/** Верные ответы пропуска: «isn't/is not» → ['isn't', 'is not'] */
export const gapAlts = (g?: string) => (g ?? '').split('/').map(x => x.trim()).filter(Boolean)
/** Ответ подходит к пропуску — к любому из вариантов через «/» */
export const gapOk = (a?: string, g?: string) => gapAlts(g).some(x => sameAnswer(a, x))
/** Фраза → кусочки: текст и пропуски по порядку. «Do[es] he [like] it?» → [{t:'Do'},{g:'es',i:0},{t:' he '},{g:'like',i:1},{t:' it?'}] */
export function gapList(p?: string): { t?: string; g?: string; i?: number }[] {
  const out: { t?: string; g?: string; i?: number }[] = []; let i = 0, last = 0
  for (const m of (p ?? '').matchAll(/\[([^\]]+)\]/g)) {
    if (m.index! > last) out.push({ t: p!.slice(last, m.index) })
    out.push({ g: m[1].trim(), i: i++ }); last = m.index! + m[0].length
  }
  if (last < (p ?? '').length) out.push({ t: p!.slice(last) })
  return out
}

/** После пропуска — подсказка в скобках: «[has lost] (lose)» → «Раскрой скобки» */
export const hasHint = (p?: string) => /\]\s*\([^)]+\)/.test(p ?? '')
/** Текст фразы → кусочки: обычный и (подсказка в скобках) — у ученика подсказка синяя */
export const hintParts = (t?: string) => (t ?? '').split(/(\([^)]+\))/g).filter(Boolean).map(x => ({ x, h: /^\(.*\)$/.test(x) }))
/** Вся фраза — один пропуск: «Переведи фразу» */
export const isWhole = (p?: string) => /^\s*\[[^\]]+\]\s*$/.test(p ?? '')
/** Фраза с первым верным ответом в каждом пропуске — для «Правильный ответ: …» */
export const gapFull = (p?: string) => gapList(p).map(x => x.t ?? gapAlts(x.g)[0]).join('')
