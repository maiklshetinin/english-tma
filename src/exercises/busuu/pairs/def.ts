// «Пары» — всё, что приложение должно знать про этот тип, кроме вида (Pairs.vue).
// Скопировал папку → поменял kind, id шаблонов (pairs.json и тут) → добавил строку в ../defs.ts и ../index.js.
import { defineExercise } from '../../_core/define'
import { shuffle } from '../../_core/util'
import J from './pairs.json'

export default defineExercise({
  kind: 'pairs',
  title: J.title, head: J.head, min: J.min, skills: J.skills,          // limits.pairs (6) контракт не знает — лимит пар по-прежнему PAIRS_MAX в lesson.ts
  ui: {
    d: 'Соединить слово с переводом — до 6 пар из карточек или своих', c: 'var(--orange)', dk: 'var(--orange-d)',
    ic: '<rect x="3.5" y="5" width="7" height="5" rx="1.6"/><rect x="13.5" y="5" width="7" height="5" rx="1.6"/><rect x="3.5" y="14" width="7" height="5" rx="1.6"/><rect x="13.5" y="14" width="7" height="5" rx="1.6"/><path d="M10.5 7.5h3M10.5 16.5h3"/>',
  },

  templates: [
    { id: 'pairs', t: 'Пары', d: 'Слово ↔ перевод', make: () => fishOf() },
  ],
  blank: () => ({ pairs: [] }),
  fish: () => fishOf(),

  label: (s) => { const n = s.pairs?.filter((p) => p.a.trim() && p.b.trim()).length ?? 0; return n ? `${n} ${n === 1 ? 'пара' : n < 5 ? 'пары' : 'пар'}` : '' },          // сколько пар; нет — название типа
  issue: (s) => ((s.pairs?.filter((p) => p.a.trim() && p.b.trim()).length ?? 0) >= 2 ? '' : 'Нужно хотя бы 2 пары'),
  words: (s, res) => { const ok = res.ok ?? null; return (s.pairs ?? []).filter((p) => p.a?.trim() && p.b?.trim()).map((p, k) => ({ text: p.a, tr: p.b, ok: ok == null ? null : !(res.wrong ?? []).includes(k) })) },          // у «Пар» — какие пары перепутали

  play: {
    graded: true,
    init: (s, env) => {
      const idx = (s.pairs ?? []).filter((p) => p.a?.trim() && p.b?.trim()).map((_, k) => k)
      return { L: env.single || env.mini ? idx : shuffle(idx), R: env.single || env.mini ? idx.slice().reverse() : shuffle(idx) }          // левый и правый столбцы — в разном порядке (в просмотре — как есть)
    },
  },
})

/** «Рыба» — готовый к прохождению экран-образец */
function fishOf() {
  return { pairs: [{ a: 'I approve', b: 'одобряю' }, { a: 'no problem', b: 'без проблем' }, { a: 'I have no objection', b: 'я не возражаю' }] }
}
