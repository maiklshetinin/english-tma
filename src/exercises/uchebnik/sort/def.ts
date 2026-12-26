// «Распредели по колонкам» — всё, что приложение должно знать про этот тип, кроме вида (Sort.vue).
// Скопировал папку → поменял kind, id шаблонов (sort.json и тут) → добавил строку в ../defs.ts и ../index.js.
import { defineExercise } from '../../_core/define'
import { fish, shuffle } from '../../_core/util'
import { twLayout } from './model'
import J from './sort.json'

export default defineExercise({
  kind: 'sort',
  title: J.title, head: J.head, min: J.min, skills: J.skills,          // limits (items / cols / rows) контракт не знает — лимиты по-прежнему SORT_MAX, SORT_COLS_MAX, TW_ROWS_MAX в lesson.ts
  ui: {
    d: 'Фразы разложить по 2–3 колонкам', c: 'var(--purple)', dk: 'var(--purple-d)',
    ic: '<rect x="3.5" y="9" width="7.5" height="11" rx="1.8"/><rect x="13" y="9" width="7.5" height="11" rx="1.8"/><rect x="5" y="3.5" width="5" height="3" rx="1.2"/><rect x="13.5" y="3.5" width="6" height="3" rx="1.2"/>',
  },

  templates: [
    // книжный (Настя): «Complete the table»; его «Как в учебнике» (pg_sort) lesson.ts добавляет сам — по book
    { id: 'sort', t: 'Заполни таблицу', d: 'Распредели слова по колонкам', book: { n: 7, en: 'Complete the table. Listen and check.' },
      make: () => ({ bk: 'sort', tw: true, head: 'Complete the table', cols: ['-s', '-es', '-ies', '-ves', 'other'].map(t => ({ t })), rows: 4,
    items: ([['bag', 'bags', 0, 1], ['child', 'children', 4, 1], ['boy', 'boys', 0], ['box', 'boxes', 1], ['baby', 'babies', 2], ['knife', 'knives', 3], ['man', 'men', 4], ['tomato', 'tomatoes', 1], ['leaf', 'leaves', 3],
      ['cherry', 'cherries', 2], ['owl', 'owls', 0], ['foot', 'feet', 4], ['wolf', 'wolves', 3], ['strawberry', 'strawberries', 2], ['watch', 'watches', 1]] as [string, string, number, number?][])
      .map(([w, a, c, ex]) => ({ w, a, c, ...(ex ? { ex: true } : {}) })) }) },
  ],
  blank: () => ({ cols: [{ t: '' }, { t: '' }], items: [] }),
  fish: () => fishOf(),

  label: (s) => s.cols?.map((c) => c.t).filter(Boolean).join(' / ') || '',          // на рельсе — названия колонок
  issue: (s) => {
    const c = s.cols ?? [], it = (s.items ?? []).filter(x => x.w?.trim())
    if (c.length < 2 || c.some(x => !x.t?.trim())) return 'Подпишите колонки'
    if (s.tw) { const f = (s.items ?? []).filter(x => x.a?.trim()); return f.some(x => !x.w?.trim()) ? 'У каждого ответа — слово для банка' : f.filter(x => !x.ex || s.noEx).length < 1 ? 'Нужен хотя бы один ответ' : '' }
    return it.length < 2 ? 'Нужно хотя бы 2 фразы' : ''
  },
  // words нет: сортировка в Review слов не кладёт

  play: {
    graded: true, button: true,          // «Проверить» — после раскладки; сам разбор (twCheck / sortOkAt) и canCheck — в LessonPlayer.vue (пишет st.twr)
    init: (s, env) => {
      const idx = (s.items ?? []).map((_, k) => k)
      return { ...(s.tw ? { tw: twLayout(s).cols.map((c) => Array(c.need).fill('')) } : {}), order: env.keep || s.mix === false ? idx : shuffle(idx) }          // таблица: что вписал ученик по колонкам; фразы — вразброс
    },
  },
})

/** «Рыба» — готовый к прохождению экран-образец */
function fishOf() {
  return { cols: [{ t: 'Active voice' }, { t: 'Passive voice' }], items: [
    { w: 'Mike eats an apple', c: 0, k: '#cfeccf' }, { w: 'An apple is eaten by Mike', c: 1, k: '#fbe1c8' }, { w: 'Mike buys apples', c: 0, k: '#fbe1c8' },
    { w: 'Apples are bought by Mike', c: 1, k: '#fbedb0' }, { w: 'My sister tidies the room', c: 0, k: '#f8d3e2' }, { w: 'The room is tidied by my sister', c: 1, k: '#cfe6f7' }] }
}
