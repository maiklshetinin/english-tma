// «Выбери ответ» — всё, что приложение должно знать про этот тип, кроме вида (Choice.vue).
// Скопировал папку → поменял kind, id шаблонов (choice.json и тут) → добавил строку в ../defs.ts и ../index.js.
import { defineExercise } from '../../_core/define'
import { fish, shuffle } from '../../_core/util'
import { OPT } from './model'
import J from './choice.json'

export default defineExercise({
  kind: 'choice',
  title: J.title, head: J.head, min: J.min, skills: J.skills, limits: J.limits,
  ui: {
    d: 'Вопрос на слух или переводом, ответы картинками или текстом', c: 'var(--purple)', dk: 'var(--purple-d)',
    ic: '<rect x="4" y="4" width="7" height="7" rx="2"/><rect x="13" y="4" width="7" height="7" rx="2"/><rect x="4" y="13" width="7" height="7" rx="2"/><path d="M13.8 16.6l2.1 2.1 3.6-4.2"/>',
  },

  templates: [
    { id: 'choice', t: 'Выбери ответ', d: 'На слух — ответы картинками', make: () => fishOf() },
    { id: 'audiotest', t: 'Аудиотест', d: 'Фото со звуком — ответы текстом', make: () => ({ ask: 'audio', show: 'text', ans: 1, image: fish('wave.jpg'), audio: fish('see-you-later.mp3'),
      opts: [{ w: 'How’s it going?' }, { w: 'See you later!', t: 'Увидимся!' }, { w: 'My name’s Lisa.' }] }) },
  ],
  blank: () => ({ ask: 'audio', show: 'pics', opts: [], ans: 0 }),
  fish: () => fishOf(),

  tpl: (s) => (s.show === 'text' ? 'audiotest' : 'choice'),          // «Аудиотест» (картинка / слово по звуку, без фото) или «Выбери ответ»

  label: (s) => s.opts?.[s.ans ?? 0]?.w?.trim() || '',          // на рельсе — верный ответ
  issue: (s) => {
    const o = s.opts ?? []
    if (o.length < 2) return 'Нужно хотя бы 2 варианта'
    const a = o[s.ans ?? 0]
    if (!a) return 'Не выбран верный ответ'
    if (s.ask === 'audio' && !(s.audio || a.audio) && s.show !== 'text') return 'Нет звука для вопроса'          // текстом можно и без звука: «Circle the uncountable noun» — вопрос в заголовке
    if (s.ask === 'tr' && !a.t?.trim()) return 'Нет перевода у верного ответа'
    if (s.show === 'pics' && o.some(x => !x.image)) return 'Не у всех вариантов есть фото'
    return ''
  },
  words: (s, res) => { const o = s.opts?.[s.ans ?? 0]; return o ? [{ text: o.w, tr: o.t, image: o.image ?? s.image, audio: o.audio ?? s.audio, ok: res.ok ?? null }] : [] },          // в Review — верный вариант

  play: {
    graded: true,          // тап по варианту — сразу ответ (verdict у плеера: pick), кнопки «Проверить» нет
    init: (s, env) => { const idx = (s.opts ?? []).map((_, k) => k); return { order: env.single || env.mini ? idx : shuffle(idx) } },          // варианты вразброс (в просмотре — как есть)
    answer: (s, st) => s.opts?.[st.picked]?.w ?? '',          // выбранный вариант — для журнала заходов
  },
})

/** «Рыба» — готовый к прохождению экран-образец */
function fishOf() {
  return { ask: 'audio', show: 'pics', ans: 2, opts: [OPT.good(), OPT.fine(), OPT.np()] }
}
