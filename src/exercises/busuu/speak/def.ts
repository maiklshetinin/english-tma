// «Повтори за диктором» — всё, что приложение должно знать про этот тип, кроме вида (Speak.vue).
// Скопировал папку → поменял kind, id шаблонов (speak.json и тут) → добавил строку в ../defs.ts и ../index.js.
import { defineExercise } from '../../_core/define'
import { fish } from '../../_core/util'
import J from './speak.json'

export default defineExercise({
  kind: 'speak',
  title: J.title, head: J.head, min: J.min, skills: J.skills, limits: J.limits,
  ui: {
    d: 'Видео с фразой — ученик записывает себя и сравнивает', c: 'var(--red)', dk: 'var(--red-d)',
    ic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/>',
  },

  templates: [
    { id: 'sayword', t: 'Повтори слово', d: 'Фото или видео, звук и запись голоса', make: () => ({ phrase: 'go ahead', tr: 'давай, вперёд', image: fish('go-ahead.jpg'), audio: fish('go-ahead.mp3') }) },          // «Повтори за диктором» (видео) — сюда же (17.11.2026)
  ],
  blank: () => ({ phrase: '', tr: '' }),
  fish: () => fishOf(),

  tpl: () => 'sayword',          // единственная плитка («Повтори слово»): kind и id плитки не совпадают

  label: (s) => s.phrase?.trim() || '',
  issue: (s) => (s.phrase?.trim() || s.video ? '' : 'Нет фразы и видео'),
  words: (s) => [{ text: s.phrase ?? '', tr: s.tr, image: s.image, audio: s.audio, ok: null }],          // речь не проверяем — только «встречалось»
  // play нет: запись голоса, распознавание и «пройдено» — в LessonPlayer.vue (recToggle / decide), пока контракт не умеет действий
})

/** «Рыба» — готовый к прохождению экран-образец */
function fishOf() {
  return { phrase: 'Hello!', tr: 'Привет!', video: fish('hello.mp4') }
}
