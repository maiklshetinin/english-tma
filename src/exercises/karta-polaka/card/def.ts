// «Карточка слова» — всё, что приложение должно знать про этот тип, кроме вида (Card.vue).
// Преподаватель кладёт её в урок; «Повторить эти слова» (Review) собирает такие же экраны из словаря.
import { defineExercise } from '../../_core/define'
import J from './card.json'

const FISH = { word: 'prezent', tr: 'подарок' }

export default defineExercise({
  kind: 'card',
  title: J.title, head: J.head, min: J.min, skills: J.skills,
  ui: {
    d: 'Слово — вспомнить перевод и оценить себя, как в колодах', c: '#b07a33', dk: '#8a5a22',
    ic: '<path d="M5 6.5h11v13H5z"/><path d="M8.5 3.5H19v13"/><path d="M8 11h5M8 14h3"/>',
  },
  templates: [
    { id: 'card', t: 'Карточка слова', d: 'Слово, «Показать ответ», четыре оценки', tab: 'kp', group: { t: 'Слова', d: 'карточки слов и фраз' }, make: () => ({ ...FISH }) },
  ],
  blank: () => ({ word: '', tr: '' }),
  fish: () => ({ ...FISH }),
  label: (s) => s.word?.trim() || '',
  issue: (s) => (!s.word?.trim() ? 'Нет слова' : !s.tr?.trim() ? 'Нет перевода' : ''),
  words: (s, r) => [{ text: s.word ?? '', tr: s.tr, image: s.image, audio: s.audio, ok: r.ok ?? null }],
  // grades — вместо «верно / неверно» ученик сам ставит оценку 1–4 (кнопки и FSRS — в плеере)
  play: { graded: true, button: true, grades: true, checkText: 'Показать ответ', canCheck: () => true },
})
