// «Новое слово» — всё, что приложение должно знать про этот тип, кроме вида (Intro.vue).
// Скопировал папку → поменял kind, id шаблонов (intro.json и тут) → добавил строку в ../defs.ts и ../index.js.
import { defineExercise } from '../../_core/define'
import { fish } from '../../_core/util'
import J from './intro.json'

export default defineExercise({
  kind: 'intro',
  title: J.title, head: J.head, min: J.min, skills: J.skills, limits: J.limits,
  ui: {
    d: 'Видео, фото или аудио и слово с примером — знакомим с новой лексикой', c: 'var(--blue)', dk: 'var(--blue-d)',
    ic: '<path d="M12 3.5l1.9 4.6 4.6 1.9-4.6 1.9L12 16.5l-1.9-4.6L5.5 10l4.6-1.9z"/><path d="M18.5 15.5l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z"/>',
  },

  templates: [
    { id: 'intro', t: 'Новое слово', d: 'Фото, звук, слово и пример', make: () => fishOf() },
  ],
  blank: () => ({ word: '', tr: '', ex: '', exTr: '' }),
  fish: () => fishOf(),

  label: (s) => s.word?.trim() || '',          // на рельсе — само слово; пусто — название типа
  issue: (s) => (s.word?.trim() || s.video || s.image ? '' : 'Нет слова и файла'),
  words: (s) => [{ text: s.word ?? '', tr: s.tr, image: s.image, audio: s.audio, ok: null }],          // в Review — «встречалось» (без оценки)

  play: { auto: true },          // ответа ученика нет: «Продолжить» сразу, экран засчитан как встреча со словом
})

/** «Рыба» — готовый к прохождению экран-образец */
function fishOf() {
  return { word: 'it’s fine', tr: 'всё в порядке', ex: 'Jim said it’s fine if we meet at 3 o’clock.', exTr: 'Джим сказал, что можно встретиться в 3 часа.',
    image: fish('its-fine.jpg'), audio: fish('its-fine.mp3'), exAudio: fish('its-fine-ex.mp3') }
}
