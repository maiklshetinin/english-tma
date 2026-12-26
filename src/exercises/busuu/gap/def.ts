// «Заполни пропуск» — всё, что приложение должно знать про этот тип, кроме вида (Gap.vue).
// Скопировал папку → поменял kind, id шаблонов (gap.json и тут) → добавил строку в ../defs.ts и ../index.js.
import { defineExercise } from '../../_core/define'
import { fish, shuffle } from '../../_core/util'
import { gapParts, gapOk, gapList, GAPS_MAX, isWhole, hasHint } from './model'
import J from './gap.json'

export default defineExercise({
  kind: 'gap',
  title: J.title, head: J.head, min: J.min, skills: J.skills, limits: J.limits,
  ui: {
    d: 'Фраза с пропуском: вписать слово или выбрать из вариантов', c: 'var(--teal, #14b8a6)', dk: 'var(--teal-d, #0f8f80)',
    ic: '<path d="M3 17h4M17 17h4"/><path d="M9 17h6" stroke-dasharray="2 2"/><path d="M5 8h14"/>',
  },

  // обычные плитки (Busuu) и книжные (Настя, «Как в учебнике» — pg_… lesson.ts добавляет сам по book): в меню они в разных группах, lesson.ts берёт их по book
  templates: [
    { id: 'type', t: 'Закончи предложение', d: 'Вписать пропущенное слово', make: () => fishOf() },
    { id: 'fill', t: 'Заполни пропуск', d: 'Видео — выбрать слово', make: () => ({ phrase: '[Hello]!', tr: 'Привет!', video: fish('hello.mp4'), opts: [{ w: 'Halo' }, { w: 'Hello' }] }) },
    { id: 'translate', t: 'Переведи фразу', d: 'Звук — вписать всю фразу', make: () => ({ head: 'Переведите фразу', phrase: '[See you later!/See you later]', tr: 'Увидимся!', audio: fish('see-you-later.mp3'), opts: [] }) },          // 18.11.2026: из «Как в учебнике» — в «Как в Busuu» (это макет Насти, не задание из книги)
    { id: 'bkword', t: 'Впиши слово', d: 'His, men, идиомы, do/does', book: { n: 5, en: 'Write the possessive adjectives.', also: 'Write the plurals · Fill in the correct idiom · Write do, does and short answers' },
      make: () => ({ bk: 'bkword', head: 'Write the possessive adjectives', phrase: '(He) [His] father is a doctor.', tr: 'Его отец — врач.', opts: [] }) },
    { id: 'brackets', t: 'Раскрой скобки', d: 'Глагол в нужной форме, общее фото', book: { n: 3, en: 'Put the verbs into the present simple or the present continuous.', also: 'Диалог по картинке — по реплике на экран', pic: true },
      make: () => ({ bk: 'brackets', head: 'Put the verbs into the present simple or the present continuous', image: fish('wave.jpg'), phrase: 'Tom: What [are you doing] (you/do), Tina?', tr: 'Том: Что ты делаешь, Тина?', opts: [] }) },          // диалог — по реплике на экран, фото одно: копия экрана (⧉) его сохраняет
    { id: 'bkpick', t: 'Выбери в пропуске', d: 'Подчеркни верное слово', book: { n: 6, en: 'Underline the correct word / phrase.', also: 'Write ’s or ’' },
      make: () => ({ bk: 'bkpick', head: 'Underline the correct word / phrase', phrase: 'Pat usually cooks dinner [in the evening].', tr: 'Пэт обычно готовит ужин вечером.', opts: [{ w: 'now' }, { w: 'in the evening' }] }) },
    { id: 'bkpic', t: 'Дополни по картинке', d: 'Фото и банк слов (до 8)', book: { n: 4, en: 'Complete the sentences.', also: 'Write This, That, These or Those · предлоги по картинкам: on, between, in…', pic: true },
      make: () => ({ bk: 'bkpic', head: 'Complete the sentences', image: fish('wave.jpg'), phrase: 'She is [in] the room.', tr: 'Она в комнате.', opts: ['on', 'between', 'in', 'at', 'under', 'next to', 'behind', 'in front of'].map(w => ({ w })) }) },
    { id: 'bkqa', t: 'Ответь по картинке', d: 'Фото и короткий ответ', book: { n: 7, en: 'Answer the questions.', also: 'Is he a teacher? — Yes, he is.', pic: true },
      make: () => ({ bk: 'bkqa', head: 'Answer the questions', image: fish('wave.jpg'), phrase: 'Is she a teacher? [Yes, she is./Yes, she is/Yes she is]', tr: 'Она учитель? Да.', opts: [] }) },
  ],
  blank: () => ({ phrase: '', tr: '', opts: [] }),
  fish: () => fishOf(),

  tpl: (s) => (s.opts?.length ? 'fill' : isWhole(s.phrase) ? 'translate' : hasHint(s.phrase) ? 'brackets' : 'type'),          // с плашками — «Вставь слово»; вся фраза в пропуске — «Переведи»; скобка-подсказка — «Раскрой скобки»; иначе — «Впиши»

  label: (s) => gapParts(s.phrase).gap || '',          // на рельсе — слово в пропуске
  issue: (s) => {
    const g = gapParts(s.phrase).gap
    if (!g) return 'Отметьте пропуск: слово в [скобках]'
    if (s.opts?.length && !s.opts.some(o => gapOk(o.w, g))) return 'Среди вариантов нет верного'
    if (gapList(s.phrase).filter(x => x.g != null).length > (s.opts?.length ? 1 : GAPS_MAX)) return s.opts?.length ? 'С вариантами — только один пропуск' : 'Не больше 2 пропусков'
    return ''
  },
  words: (s, res) => { const g = gapParts(s.phrase); return [{ text: g.a + g.gap + g.b, tr: s.tr, image: s.image, audio: s.audio, ok: res.ok ?? null }] },          // в Review — целая фраза

  play: {
    graded: true,          // «Проверить» нужна только без вариантов (с вариантами — тап по слову, сразу ответ): это решает плеер (needCheck)
    init: (s, env) => { if (!s.opts?.length) return {}; const idx = s.opts.map((_, k) => k); return { order: env.keep ? idx : shuffle(idx) } },          // плашки-варианты вразброс (в просмотре и у книжных в редакторе — как есть)
    answer: (_s, st) => st.typed,          // вписанное / выбранное — для журнала заходов
  },
})

/** «Рыба» — готовый к прохождению экран-образец */
function fishOf() {
  return { phrase: 'I’m fine, thanks. And [you]?', tr: 'Хорошо, спасибо. А ты?', audio: fish('and-you.mp3'), opts: [] }
}
