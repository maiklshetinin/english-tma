// «Собери фразу» — всё, что приложение должно знать про этот тип, кроме вида (Order.vue).
// Скопировал папку → поменял kind, id шаблонов (order.json и тут) → добавил строку в ../defs.ts и ../index.js.
import { defineExercise } from '../../_core/define'
import { fish, shuffle } from '../../_core/util'
import { orderParts } from './model'
import J from './order.json'

export default defineExercise({
  kind: 'order',
  title: J.title, head: J.head, min: J.min, skills: J.skills, limits: J.limits,
  ui: {
    d: 'Слова вразброс — ученик ставит их по порядку, на слух', c: 'var(--green)', dk: 'var(--green-d)',
    ic: '<rect x="3" y="5" width="6" height="5" rx="1.5"/><rect x="10.5" y="5" width="4" height="5" rx="1.5"/><rect x="16" y="5" width="5" height="5" rx="1.5"/><path d="M4 16h16M16 13l4 3-4 3"/>',
  },

  templates: [
    { id: 'order', t: 'Собери фразу', d: 'Слова по порядку на слух', make: () => fishOf() },
  ],
  blank: () => ({ phrase: '', tr: '', note: '' }),
  fish: () => fishOf(),

  label: (s) => s.phrase?.trim() || '',
  issue: (s) => (orderParts(s).length >= 2 ? '' : s.by === 'letters' ? 'Нужно слово хотя бы из 2 букв' : 'Нужна фраза хотя бы из 2 слов'),
  words: (s, res) => [{ text: s.by === 'letters' ? orderParts(s).join('') : s.phrase ?? '', tr: s.tr, audio: s.audio, kind: s.by === 'letters' ? ('word' as const) : undefined, ok: res.ok ?? null }],

  play: {
    graded: true,
    init: (s, env) => {
      const idx = orderParts(s).map((_, k) => k)
      let o = env.mini ? idx.slice().reverse() : shuffle(idx)
      if (idx.length > 1 && o.every((v, k) => v === k)) o = idx.slice(1).concat(0)          // вразброс не должно совпасть с верным порядком
      return { pool: o }
    },
    answer: (s, st) => st.built.map((x: number) => orderParts(s)[x]).join(s.by === 'letters' ? '' : ' '),          // собранная фраза — для журнала заходов
  },
})

/** «Рыба» — готовый к прохождению экран-образец */
function fishOf() {
  return { phrase: 'See you later!', tr: 'Увидимся!', audio: fish('see-you-later.mp3'),
    note: '«See you» — ждём новой встречи с собеседником, поэтому обычно добавляется «later» или конкретное время.' }
}
