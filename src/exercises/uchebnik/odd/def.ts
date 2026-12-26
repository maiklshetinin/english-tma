// «Найди лишнее» — всё, что приложение должно знать про этот тип, кроме вида (Odd.vue).
// Скопировал папку → поменял kind, id шаблонов (odd.json и тут) → добавил строку в ../defs.ts и ../index.js.
import { defineExercise } from '../../_core/define'
import { shuffle } from '../../_core/util'
import J from './odd.json'

export default defineExercise({
  kind: 'odd',
  title: J.title, head: J.head, min: J.min, skills: J.skills, limits: J.limits,
  ui: {
    d: 'Слово, которое не подходит к остальным', c: 'var(--pink, #ec4899)', dk: 'var(--pink-d, #be185d)',
    ic: '<rect x="4" y="4" width="7" height="7" rx="2"/><rect x="13" y="4" width="7" height="7" rx="2"/><rect x="4" y="13" width="7" height="7" rx="2"/><circle cx="16.5" cy="16.5" r="3.5"/><path d="M15 15l3 3M18 15l-3 3"/>',
  },

  templates: [
    // книжный (Настя): «Circle the uncountable noun»; его «Как в учебнике» (pg_odd) lesson.ts добавляет сам — по book
    { id: 'odd', t: 'Найди лишнее', d: 'Одно слово не подходит', book: { n: 2, en: 'Circle the uncountable noun in each group.' },
      make: () => ({ bk: 'odd', head: 'Circle the uncountable noun', ans: 2, note: 'Sugar — неисчисляемое, остальное можно посчитать.',
        opts: [{ w: 'potato', k: '#fbe1c8' }, { w: 'biscuit', k: '#fbedb0' }, { w: 'sugar', k: '#cfe6f7' }, { w: 'cherry', k: '#f8d3e2' }] }) },
  ],
  blank: () => ({ opts: [], ans: 0 }),
  fish: () => ({ ans: 1, note: 'Coffee — напиток, остальное — еда.', opts: [{ w: 'egg', k: '#fbedb0' }, { w: 'coffee', k: '#cfe6f7' }, { w: 'apple', k: '#cfeccf' }, { w: 'banana', k: '#fbe1c8' }] }),

  label: (s) => s.opts?.[s.ans ?? 0]?.w?.trim() || '',
  issue: (s) => {
    const o = (s.opts ?? []).filter((x) => x.w?.trim())
    return o.length < 3 ? 'Нужно хотя бы 3 слова' : !s.opts?.[s.ans ?? 0]?.w?.trim() ? 'Не отмечено лишнее' : ''
  },

  play: {
    graded: true, button: true,
    init: (s, env) => { const idx = (s.opts ?? []).map((_, k) => k); return { order: env.keep || s.mix === false ? idx : shuffle(idx) } },
    canCheck: (_s, st) => st.picked != null,
    verdict: (s, st) => st.picked === (s.ans ?? 0),
    answer: (s, st) => s.opts?.[st.picked]?.w ?? '',
  },
})
