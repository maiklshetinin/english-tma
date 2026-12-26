// «Подсказка» — всё, что приложение должно знать про этот тип, кроме вида (Tip.vue).
// Мини-правило (**жирное**) и табличка фраз с переводом и озвучкой (opts). Оценки нет: экран «пройден» сам при открытии.
// Скопировал папку → поменял kind, id шаблонов (tip.json и тут) → добавил строку в ../defs.ts и ../index.js.
import { defineExercise } from '../../_core/define'
import { fish } from '../../_core/util'
import J from './tip.json'

export default defineExercise({
  kind: 'tip',
  // limits не подключаем: в правке строк не больше J.limits.opts (Tip.vue), а при загрузке JSON «Подсказку» не режут — как было (stepFrom в lesson.ts)
  title: J.title, head: J.head, min: J.min, skills: J.skills,
  ui: {
    d: 'Мини-правило и табличка фраз с переводом и озвучкой', c: 'var(--yellow)', dk: 'var(--yellow-d)',
    ic: '<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z"/>',
  },

  templates: [
    { id: 'tip', t: 'Подсказка', d: 'Мини-правило и фразы', make: () => fishOf() },
  ],
  blank: () => ({ text: '', opts: [] }),
  fish: () => fishOf(),

  // подпись на рельсе — название типа (label не задан), готовность — есть правило или хотя бы одна строка таблицы
  issue: (s) => (s.text?.trim() || s.opts?.length ? '' : 'Нет текста подсказки'),

  // в Review — фразы таблицы (только «встречалось», без оценки)
  words: (s) => (s.opts ?? []).map((o) => ({ text: o.w, tr: o.t, audio: o.audio, ok: null })),

  play: { auto: true },          // без оценки и кнопки: «Продолжить» сразу, ответ не засчитывается
})

/** «Рыба»: правило и четыре прощания со звуком */
function fishOf() {
  return ({
    text: 'Можно сказать **see you later**, если знаешь, что скоро снова увидишь собеседника. Если же нет, то надо сказать **take care**, **bye** или **goodbye**.',
    opts: [{ w: 'See you later!', t: 'Увидимся!', audio: fish('see-you-later.mp3') }, { w: 'Take care!', t: 'Счастливо!', audio: fish('take-care.mp3') },
      { w: 'Goodbye!', t: 'До свидания!', audio: fish('goodbye.mp3') }, { w: 'Bye!', t: 'Пока!', audio: fish('bye.mp3') }] })
}
