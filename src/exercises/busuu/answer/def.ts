// «Ответь на вопрос» — всё, что приложение должно знать про этот тип, кроме вида (Answer.vue).
// Скопировал папку → поменял kind, id шаблонов (answer.json и тут) → добавил строку в ../defs.ts и ../index.js.
import { defineExercise } from '../../_core/define'
import { fish } from '../../_core/util'
import J from './answer.json'

export default defineExercise({
  kind: 'answer',
  title: J.title, head: J.head, min: J.min, skills: J.skills, limits: J.limits,
  ui: {
    d: 'Фото и вопрос — ученик отвечает устно или письменно', c: 'var(--blue)', dk: 'var(--blue-d)',
    ic: '<path d="M4 5h16v10H9l-5 4z"/><path d="M10 9.2a2 2 0 1 1 2.6 1.9c-.4.2-.6.5-.6.9M12 13.2v.1"/>',
  },

  templates: [
    { id: 'answer', t: 'Ответь на вопрос', d: 'Устно или письменно', make: () => fishOf() },
    { id: 'bkfree', t: 'Свободный ответ', d: 'Про себя, без автопроверки', book: { n: 12, en: 'Answer the questions about you.' },
      make: () => ({ bk: 'bkfree', head: 'Answer the questions about you', text: 'Do you like pizza?', note: 'Yes, I do. / No, I don’t.', tr: 'Yes, I do. I love pizza!' }) },
  ],
  blank: () => ({ text: '', note: '', tr: '' }),
  fish: () => fishOf(),

  label: (s) => s.text?.trim() || '',
  issue: (s) => (s.text?.trim() ? '' : 'Нет вопроса'),
  // words нет: свободный ответ в Review слов не кладёт

  play: {
    init: (s) => (s.bk && s.bs === 'page' ? { mode: 'write' } : {}),          // «Как в учебнике» (Т4): сразу пишем, как в книге
    answer: (_s, st) => st.text,          // что ответил ученик — для журнала заходов (оценки нет: graded не ставим)
  },
})

/** «Рыба» — готовый к прохождению экран-образец */
function fishOf() {
  return { text: 'What’s your name?', note: 'Начни с «My name’s…» или «I’m…»', tr: 'My name’s Anna.', image: fish('wave.jpg') }
}
