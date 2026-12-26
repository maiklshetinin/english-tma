// «Ответ по смыслу» — всё, что приложение должно знать про этот тип, кроме вида (Kp.vue), порога зачёта (defaults.ts) и проверки (check.js).
// Один тип — одна плитка (kp; до 13.12.2026 — kpblurtext5); язык польский, в имени типа приставки нет («kp»).
// Эталон показан под размытием, ученик отвечает голосом, слова открываются по ходу речи; «Готово» — итог в процентах, от порога — верно.
import { defineExercise } from '../../_core/define'
import { presetNo } from '../../_core/util'
import { kpDefaults, kpFields, kpShown, kpTpl } from './defaults'
import J from './kp.json'

// поля экрана «Ответа по смыслу» — только у него: описание лежит тут, а не в utils/lesson.ts (удалили папку — исчезли и поля)
declare module '../../../utils/lesson' {
  interface Step {
    ideal?: string                                                // эталон; оформление как в домашке: **жирный**, ==оранжевый термин==, _курсив_, «• » — пункт (модели уходит без разметки)
    star?: boolean; n?: number; autoplay?: boolean                // красная звезда (знать обязательно), номер вопроса, как в домашке, звук вопроса сам играет
    pass?: number          // порог зачёта, % — поверх умолчания (defaults.ts)
  }
}

const FISH = {
  text: 'Kiedy i jak obchodzimy Mikołajki?',
  ideal: '==Mikołajki== obchodzimy **6 grudnia** na cześć świętego Mikołaja, biskupa z Miry, który czynił cuda.\nTego dnia dzieci otrzymują ==drobne prezenty==, które zazwyczaj są ukrywane pod poduszką, w butach lub specjalnych skarpetach – najczęściej są to słodycze, zabawki lub książki.',
}
const FISH_EN = {
  text: 'What did you do yesterday?',
  ideal: 'Yesterday I had a **busy day**. I woke up at seven, drank some coffee and went to the office.',
  lang: 'en-US' as const,
}

/** Эталон из HTML домашки → разметка экрана: <b class="acc"> — ==оранжевый==, <b> — **жирный**, <i> — _курсив_, <p> — абзац, <li> — «• » */
export function kpFromHtml(h: string) {
  const un = (t: string) => t.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
  return un(h
    .replace(/<b class="acc">([\s\S]*?)<\/b>/g, '==$1==')
    .replace(/<b class="[^"]*">([\s\S]*?)<\/b>/g, '**$1**')          // красное («nie odprawia się mszy», урок 6) и прочие цветные — жирным
    .replace(/<(b|strong)>([\s\S]*?)<\/\1>/g, '**$2**')
    .replace(/<(i|em)>([\s\S]*?)<\/\1>/g, (_, _t, x) => (/[\p{L}\d]/u.test(x) ? '_' + x + '_' : x))          // курсивные кавычки без букв — просто кавычки
    .replace(/<li>/g, '\n• ').replace(/<\/(p|li|ul)>|<br\s*\/?>/g, '\n').replace(/<[^>]+>/g, ''))
    .split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n')
}

const str = (v: unknown) => (typeof v === 'string' && v.trim() && !v.startsWith('idb:') && !v.startsWith('blob:') ? v : undefined)

export default defineExercise({
  kind: 'kp',
  title: J.title, head: J.head, min: J.min, skills: J.skills,
  ui: {
    d: 'Ответ своими словами — ИИ сверяет с эталоном по смыслу', c: '#b07a33', dk: '#8a5a22',
    ic: '<path d="M4 5h12v9H8l-4 3.5z"/><path d="M18.5 3.5l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z"/><path d="M7.5 9h5M7.5 11.5h3"/>',
  },

  templates: [
    { id: 'kp', bare: true, was: ['kpblurtext5'], t: 'Ответ по смыслу', d: 'Эталон под размытием — слова открываются по мере речи (Transcribe Live)', lang: 'pl', tab: 'kp',
      group: { t: 'Ответ по смыслу', d: 'эталон под размытием — слова открываются по мере речи' }, make: () => ({ ...FISH }) },
    { id: 'en_kp', t: 'Ответ по смыслу', d: 'Эталон под размытием, по-английски', lang: 'en', make: () => ({ ...FISH_EN }) },
  ],
  flags: ['lang'],          // по языку tpl отличает плитки kp / en_kp
  blank: () => ({ text: '', ideal: '' }),
  fish: () => ({ ...FISH }),          // «рыба» — с оформлением, как в домашке (20.11.2026)

  // две плитки одного типа: kp (польский) и en_kp (английский)
  tpl: (s) => kpTpl(s),
  label: (s) => s.text?.trim() ?? '',          // на рельсе — сам вопрос
  issue: (s) => (!s.text?.trim() ? 'Нет вопроса' : !s.ideal?.trim() ? 'Нет эталона' : ''),
  // words нет: слова в Review «Ответ по смыслу» не кладёт

  // загрузка JSON: пресет, звезда и номер — как у разговора (_core/util.ts); порог зачёта — только если отличается от умолчания (defaults.ts)
  sanitize: (o, s) => {
    delete s.prompt          // общая часть кладёт prompt как строку; у kp промптов нет — моделям уходит только звук (kpFields: остался один pass)
    const ideal = str(o.ideal); if (ideal) s.ideal = ideal
    presetNo(o, s)
    if (o.autoplay === true) s.autoplay = true
    Object.assign(s, kpFields(o))
  },

  // вопросы урока Karta Polaka, как их присылает Gemini: { questions: [{ question, reference | reference_html, star, id }], pass_threshold } → экраны kp
  // (оформление из домашки — reference_html: оранжевые термины, жирный, курсив, списки; id — номер, star — красная звезда, порог — каждому экрану)
  parseJson: (v) => {
    if (!Array.isArray(v?.questions)) return undefined
    const pass = v.pass_threshold
    return v.questions.filter((q: any) => str(q?.question)).map((q: any) => {
      const ideal = str(q.reference_html) ? kpFromHtml(q.reference_html) : str(q.reference)
      return { kind: 'kp', text: q.question, ...(ideal ? { ideal } : {}), ...(q.star === true ? { star: true } : {}), ...(Number.isInteger(q.id) ? { n: q.id } : {}), ...(pass != null ? { pass } : {}) }
    })
  },

  play: { graded: true, button: true },          // «Готово» — итог по ходу речи; ответ «верно / неверно» (от порога) идёт в ошибки урока и в чекпоинты. Сам ход — в LessonPlayer / Kp.vue

  // настройки курса (пресеты), окно JSON и «{ }» на плитке; «Как собирается» и «Запрос в API» — в editor.ts рядом
  ai: {
    cfg: (s) => kpShown(s), defaults: (f) => kpDefaults(f),          // стрелками: def.ts и defaults.ts зависят друг от друга по кругу через presets.ts
    extra: [
      { key: 'lang', type: 'text', label: 'Язык ответа: en-US — английский; нет поля — польский' },
      { key: 'n', type: 'number', label: 'Номер вопроса, как в домашке' },
      { key: 'star', type: 'bool', label: 'Красная звезда — ответ знать обязательно' },
      { key: 'autoplay', type: 'bool', label: 'Звук вопроса играет сам' },
      { key: 'audio', type: 'file', label: 'Звук вопроса (озвучка)' },
    ],
    req: ['text'],
    legacyKey: (k) => k.replace(/^kpblurtext5(?=-|$)/, 'kp'),          // настройки и пресеты курса, записанные под прежним именем
  },
})
