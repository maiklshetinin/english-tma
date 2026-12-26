// «Собери фразу»: кусочки экрана — общее для описания (def.ts) и вида (Order.vue). lesson.ts заново экспортирует.
import type { Step } from '../../../utils/lesson'

/** Слова фразы для «Собери фразу» (по пробелам; знаки препинания остаются при словах) */
export const phraseWords = (p?: string) => (p ?? '').trim().split(/\s+/).filter(Boolean).slice(0, 12)
/** Кусочки «Собери фразу / слово»: слова — или буквы (by: 'letters') */
export const orderParts = (s?: Partial<Step> | null) => (s?.by === 'letters' ? [...(s.phrase ?? '').replace(/\s+/g, '')].slice(0, 14) : phraseWords(s?.phrase))