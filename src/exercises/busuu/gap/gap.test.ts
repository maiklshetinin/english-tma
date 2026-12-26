// «Заполни пропуск»: описание типа (def.ts) — без монтирования компонентов, быстро. Вид — Gap.vue; общее для всех типов — ../defs.test.ts.
// Таблицы ниже сняты с поведения ДО переноса типа в свою папку (lesson.ts / review.ts) — перенос ничего не изменил.
import { describe, it, expect } from 'vitest'
import defRaw from './def'
import type { ExerciseDef } from '../../_core/define'
import defSrc from './def.ts?raw'          // текст def.ts — для проверки, что он не тянет lesson.ts
import { stepTitle, stepIssue, fishStep, newStep, tplOf, isGraded, isAuto, TEMPLATES, BOOK, SKILLS, KINDS, KIND_MIN } from '../../../utils/lesson'
import { hitsOf } from '../../../pages/review/utils'

const def: ExerciseDef = defRaw          // тип контракта (у def — узкий, без book / button / play)

// [экран, подпись на рельсе, чего не хватает, слова в Review (ok: true / false / null), слова с wrong: [0, 2] и ok: false]
const ROWS: [any, string, string, any[], any[], any[], any[]][] = [[{}, "Заполни пропуск", "Отметьте пропуск: слово в [скобках]", [], [], [], []], [{"phrase": ""}, "Заполни пропуск", "Отметьте пропуск: слово в [скобках]", [], [], [], []], [{"phrase": "no gap"}, "Заполни пропуск", "Отметьте пропуск: слово в [скобках]", [{"text": "no gap", "tr": "", "ok": true}], [{"text": "no gap", "tr": "", "ok": false}], [{"text": "no gap", "tr": "", "ok": null}], [{"text": "no gap", "tr": "", "ok": false}]], [{"phrase": "a [b] c"}, "b", "", [{"text": "a b c", "tr": "", "ok": true}], [{"text": "a b c", "tr": "", "ok": false}], [{"text": "a b c", "tr": "", "ok": null}], [{"text": "a b c", "tr": "", "ok": false}]], [{"phrase": " a [ b ] c", "opts": [{"w": "b"}, {"w": "c"}]}, "b", "", [{"text": "a b c", "tr": "", "ok": true}], [{"text": "a b c", "tr": "", "ok": false}], [{"text": "a b c", "tr": "", "ok": null}], [{"text": "a b c", "tr": "", "ok": false}]], [{"phrase": "a [b] c", "opts": [{"w": "x"}, {"w": "y"}]}, "b", "Среди вариантов нет верного", [{"text": "a b c", "tr": "", "ok": true}], [{"text": "a b c", "tr": "", "ok": false}], [{"text": "a b c", "tr": "", "ok": null}], [{"text": "a b c", "tr": "", "ok": false}]], [{"phrase": "a [b/c] d", "opts": [{"w": "c"}]}, "b/c", "", [{"text": "a b/c d", "tr": "", "ok": true}], [{"text": "a b/c d", "tr": "", "ok": false}], [{"text": "a b/c d", "tr": "", "ok": null}], [{"text": "a b/c d", "tr": "", "ok": false}]], [{"phrase": "a [b] [c] d"}, "b", "", [{"text": "a b [c] d", "tr": "", "ok": true}], [{"text": "a b [c] d", "tr": "", "ok": false}], [{"text": "a b [c] d", "tr": "", "ok": null}], [{"text": "a b [c] d", "tr": "", "ok": false}]], [{"phrase": "a [b] [c] d", "opts": [{"w": "b"}]}, "b", "С вариантами — только один пропуск", [{"text": "a b [c] d", "tr": "", "ok": true}], [{"text": "a b [c] d", "tr": "", "ok": false}], [{"text": "a b [c] d", "tr": "", "ok": null}], [{"text": "a b [c] d", "tr": "", "ok": false}]], [{"phrase": "a [b] [c] [d]"}, "b", "Не больше 2 пропусков", [{"text": "a b [c] [d]", "tr": "", "ok": true}], [{"text": "a b [c] [d]", "tr": "", "ok": false}], [{"text": "a b [c] [d]", "tr": "", "ok": null}], [{"text": "a b [c] [d]", "tr": "", "ok": false}]], [{"phrase": "[See you later!/See you later]"}, "See you later!/See you later", "", [{"text": "See you later!/See you later", "tr": "", "ok": true}], [{"text": "See you later!/See you later", "tr": "", "ok": false}], [{"text": "See you later!/See you later", "tr": "", "ok": null}], [{"text": "See you later!/See you later", "tr": "", "ok": false}]], [{"phrase": "She [has lost] (lose) keys"}, "has lost", "", [{"text": "She has lost (lose) keys", "tr": "", "ok": true}], [{"text": "She has lost (lose) keys", "tr": "", "ok": false}], [{"text": "She has lost (lose) keys", "tr": "", "ok": null}], [{"text": "She has lost (lose) keys", "tr": "", "ok": false}]], [{"phrase": "x [y]", "tr": "т", "image": "i", "audio": "a"}, "y", "", [{"text": "x y", "tr": "т", "image": "i", "audio": "a", "ok": true}], [{"text": "x y", "tr": "т", "image": "i", "audio": "a", "ok": false}], [{"text": "x y", "tr": "т", "image": "i", "audio": "a", "ok": null}], [{"text": "x y", "tr": "т", "image": "i", "audio": "a", "ok": false}]], [{"phrase": "a [b] c", "opts": [{"w": "B"}, {"w": "c"}]}, "b", "", [{"text": "a b c", "tr": "", "ok": true}], [{"text": "a b c", "tr": "", "ok": false}], [{"text": "a b c", "tr": "", "ok": null}], [{"text": "a b c", "tr": "", "ok": false}]]]
// [id плитки, название, описание, bk, навыки, книжное задание] — в порядке меню
const TPLS: [string, string, string, string | null, string[], any][] = [["type", "Закончи предложение", "Вписать пропущенное слово", null, ["W"], null], ["fill", "Заполни пропуск", "Видео — выбрать слово", null, ["L"], null], ["translate", "Переведи фразу", "Звук — вписать всю фразу", null, ["W"], null], ["bkword", "Впиши слово", "His, men, идиомы, do/does", "bkword", ["W"], {"n": 5, "en": "Write the possessive adjectives.", "also": "Write the plurals · Fill in the correct idiom · Write do, does and short answers"}], ["brackets", "Раскрой скобки", "Глагол в нужной форме, общее фото", "brackets", ["W"], {"n": 3, "en": "Put the verbs into the present simple or the present continuous.", "also": "Диалог по картинке — по реплике на экран", "pic": true}], ["bkpick", "Выбери в пропуске", "Подчеркни верное слово", "bkpick", ["R"], {"n": 6, "en": "Underline the correct word / phrase.", "also": "Write ’s or ’"}], ["bkpic", "Дополни по картинке", "Фото и банк слов (до 8)", "bkpic", ["R"], {"n": 4, "en": "Complete the sentences.", "also": "Write This, That, These or Those · предлоги по картинкам: on, between, in…", "pic": true}], ["bkqa", "Ответь по картинке", "Фото и короткий ответ", "bkqa", ["W"], {"n": 7, "en": "Answer the questions.", "also": "Is he a teacher? — Yes, he is.", "pic": true}]]

describe('gap: описание', () => {
  it('экран → подпись, issue и слова в Review — как до переноса', () => {
    for (const [c, title, issue, h1, h0, hn, hw] of ROWS) {
      const s = { id: 'a', kind: 'gap', ...c } as any
      expect([stepTitle(s), stepIssue(s)], JSON.stringify(c)).toEqual([title, issue])
      expect([hitsOf(s, { ok: true }), hitsOf(s, { ok: false }), hitsOf(s, { ok: null }), hitsOf(s, { ok: false, wrong: [0, 2] })], JSON.stringify(c)).toEqual([h1, h0, hn, hw])
    }
  })
  it('образец проходим и со словами; пустой экран — «пустой»', () => {
    expect(stepTitle(fishStep('gap'))).toBe("you"); expect(stepIssue(fishStep('gap'))).toBe("")
    expect(hitsOf(fishStep('gap'), { ok: true })).toEqual([{"text": "I’m fine, thanks. And you?", "tr": "Хорошо, спасибо. А ты?", "audio": "https://maiklshetinin.github.io/fish/and-you.mp3", "ok": true}])
    expect(stepTitle(newStep('gap'))).toBe(def.title); expect(newStep('gap').kind).toBe('gap'); expect(fishStep('gap').kind).toBe('gap')
    expect(stepIssue(newStep('gap'))).toBe(def.issue!(newStep('gap')))
  })
  it('плитки меню: порядок, названия, навыки, книжные задания, тип по образцу', () => {
    expect(def.templates.map((t) => t.id)).toEqual(TPLS.map((t) => t[0]))
    for (const [id, t, d, bk, skills, book] of TPLS) {
      const tpl = TEMPLATES.find((x) => x.id === id)!, made: any = tpl.make()
      expect([tpl.kind, tpl.t, tpl.d, made.bk ?? null, SKILLS[id] ?? []]).toEqual(['gap', t, d, bk, skills]); expect(tplOf(made)).toBe(id)
      expect(BOOK[id]).toEqual(book ?? undefined); expect(def.templates.find((x) => x.id === id)!.book).toEqual(book ?? undefined)
    }
    expect(KINDS['gap']).toEqual({ t: def.title, d: def.ui.d, c: def.ui.c, dk: def.ui.dk, ic: def.ui.ic, head: def.head }); expect(KIND_MIN['gap']).toBe(def.min)
  })
  it('play: с оценкой; плашки вразброс (книжные в редакторе и просмотр — как есть), без вариантов состояния нет; ответ — вписанное', () => {
    const s: any = { id: 'a', kind: 'gap', phrase: 'a [b]', opts: [{ w: 'x' }, { w: 'y' }, { w: 'z' }] }, init = def.play!.init!
    expect(isGraded('gap')).toBe(true)
    expect(init(s, { keep: true, single: false, mini: false })).toEqual({ order: [0, 1, 2] })
    for (let i = 0; i < 20; i++) expect([...init(s, { keep: false, single: false, mini: false }).order].sort()).toEqual([0, 1, 2])
    expect(init({ ...s, opts: [] }, { keep: false, single: false, mini: false })).toEqual({}); expect(init({ ...s, opts: undefined }, { keep: true, single: true, mini: true })).toEqual({})
    expect(def.play!.answer!(s, { typed: 'it' })).toBe('it')
  })
  it('def.ts не тянет lesson.ts (иначе круг: lesson.ts → defs.ts → def.ts → lesson.ts)', () => {
    expect(defSrc).not.toMatch(/^import (?!type\b).*utils\/lesson/m)
  })
})
