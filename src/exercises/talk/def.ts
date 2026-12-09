// «Разговор с Gemini» — всё, что приложение должно знать про этот тип, кроме вида (Talk.vue) и настроек разговора (defaults.ts).
// Два типа плиток — talk (разговор) и talkptt (рация с персонажем), у каждого польский / английский / испанский вариант: шесть плиток, один kind.
// Язык и «рация» — поля экрана (lang, ptt): по ним tpl выбирает плитку, а при загрузке JSON «только данные» { "type": "es-talkptt" } они берутся из плитки (flags).
import { defineExercise } from '../_core/define'
import { talkCfg, talkDefaults, talkFields, talkTpl, type EndSens } from './defaults'
import J from './talk.json'

// поля экрана «Разговора» — только у него: описание лежит тут, а не в utils/lesson.ts (удалили папку — исчезли и поля)
declare module '../../utils/lesson' {
  interface Step {
    lang?: 'pl-PL' | 'en-US' | 'es-ES'; voice?: string          // язык (его ставит префикс типа pl- / en- / es-; нет — польский) и голос Gemini
    ptt?: boolean                                                 // «Рация с персонажем» (talkptt): над разговором — персонаж, рот по голосу Gemini; нажал — говоришь, нажал — Gemini отвечает
    lock?: string; opener?: string; silenceMs?: number; endSens?: EndSens; temperature?: number; noiseSuppression?: boolean          // замок языка, первая реплика, пауза до «договорил», чувствительность конца речи, температура, шумодав (нет — умолчания, defaults.ts)
  }
}

const PL = 'Собеседование на Карту поляка: консул задаёт вопросы — отвечайте по-польски'
const EN = 'Chat with Gemini in English: she asks, you answer out loud'
const ES = 'Charla con Gemini en español: ella pregunta, tú respondes en voz alta'

export default defineExercise({
  kind: 'talk',
  title: J.title, head: J.head, min: J.min, skills: J.skills,          // limits контракт не знает — у talk вариантов ответа нет, действует общий OPTS_MAX в lesson.ts
  ui: {
    d: 'Живой голосовой диалог с ИИ (Live API) — например, собеседование на Карту поляка', c: '#4b8df8', dk: '#2f6fe0',
    ic: '<path d="M4 6h10v7H8l-4 3z"/><path d="M14 10h6v7h-2l-3 2.5V17h-1z"/><path d="M18.5 2.5l.6 1.4 1.4.6-1.4.6-.6 1.4-.6-1.4-1.4-.6 1.4-.6z"/>',
  },

  // порядок = порядок в меню; lang — язык плитки (имя типа в JSON: pl-talk, en-talkptt, es-talk…)
  templates: [
    { id: 'talk', t: 'Разговор с Gemini', d: 'Живой диалог голосом', lang: 'pl', tab: 'kp', group: { t: 'Разговор с Gemini', d: 'живой голос сразу в Gemini, не текст' }, make: () => ({ text: PL }) },
    { id: 'en_talk', t: 'Разговор с Gemini', d: 'Живой диалог голосом, по-английски', lang: 'en', make: () => ({ text: EN, lang: 'en-US' }) },
    { id: 'es_talk', t: 'Разговор с Gemini', d: 'Живой диалог голосом, по-испански', lang: 'es', tab: 'es', group: { t: 'Разговор с Gemini', d: 'живой голос, по-испански' }, make: () => ({ text: ES, lang: 'es-ES' }) },
    { id: 'talkptt', t: 'Разговор · рация', d: 'Персонаж; нажал — говоришь, нажал — ответ', lang: 'pl', tab: 'kp', group: { t: 'Разговор · рация', d: 'персонаж; нажал — говоришь, нажал — ответ' }, make: () => ({ text: PL, ptt: true }) },          // Transcribe пишет, Live отвечает по кнопке
    { id: 'en_talkptt', t: 'Разговор · рация', d: 'Персонаж; нажал — говоришь, нажал — ответ, по-английски', lang: 'en', make: () => ({ text: EN, ptt: true, lang: 'en-US' }) },
    { id: 'es_talkptt', t: 'Разговор · рация', d: 'Персонаж; нажал — говоришь, нажал — ответ, по-испански', lang: 'es', tab: 'es', group: { t: 'Разговор · рация', d: 'нажал — говоришь, по-испански' }, make: () => ({ text: ES, ptt: true, lang: 'es-ES' }) },
  ],
  blank: () => ({ text: '' }),
  fish: () => ({ text: PL }),

  flags: ['ptt', 'lang'],          // по этим полям tpl отличает плитки; при загрузке JSON «только данные» берутся из плитки
  tpl: (s) => talkTpl(s),          // talk / en_talk / es_talk и talkptt / en_talkptt / es_talkptt — по ptt и языку (hardLang понимает и старые en-GB, busuu)
  // label нет — на рельсе название типа; issue нет — роль Gemini необязательна (по умолчанию консул на Карту поляка), экран всегда готов
  // words нет: разговор в Review слов не кладёт

  // загрузка JSON: настройки — только отличия от умолчаний; старые флаги переводим в новые (busuu → en-US, vn / exam → рация, en-GB → en-US)
  sanitize: (o, s) => {
    delete s.prompt; delete s.ideal          // общая часть кладёт prompt как строку; у talk он — настройка (talkFields), «эталона» нет
    const f: any = { ...o }
    if (f.lang === 'en-GB' || (f.busuu === true && !f.lang)) f.lang = 'en-US'
    if (f.vn === true || f.exam === true) f.ptt = true
    Object.assign(s, talkFields(f)); if (f.ptt === true) s.ptt = true
    if (Number.isInteger(o.pv) && o.pv > 0 && o.pv < 100) s.pv = o.pv          // пресет типа («talkptt-2»; 24.11.2026)
  },

  play: { auto: true },          // ответа ученика нет: экран «пройден» сам, «Продолжить» сразу (сам разговор и его оценка — в Talk.vue)

  // настройки курса (пресеты), окно JSON и «{ }» на плитке; «Как собирается» и «Запрос в API» — в editor.ts рядом
  ai: {
    cfg: (s) => talkCfg(s), defaults: (f) => talkDefaults(f),          // стрелками: def.ts и defaults.ts зависят друг от друга по кругу через presets.ts
    extra: [{ key: 'notes', type: 'text', label: 'Список для ученика — кнопка «Задание» (что переводить, по номерам): пункт с новой строки, номера по порядку или свои («12. …»); или массив' }],
    legacyKey: (k) => k.replace(/^talkptt2(?=-|$)/, 'en_talkptt'),          // старый «Рация Busuu» (talkptt2) — теперь en_talkptt
  },
})
