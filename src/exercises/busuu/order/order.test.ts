// «Собери фразу»: описание типа (def.ts) — без монтирования компонентов, быстро. Вид — Order.vue; общее для всех типов — ../defs.test.ts.
// Таблицы ниже сняты с поведения ДО переноса типа в свою папку (lesson.ts / review.ts) — перенос ничего не изменил.
import { describe, it, expect } from 'vitest'
import defRaw from './def'
import type { ExerciseDef } from '../../_core/define'
import defSrc from './def.ts?raw'          // текст def.ts — для проверки, что он не тянет lesson.ts
import { stepTitle, stepIssue, fishStep, newStep, tplOf, isGraded, isAuto, TEMPLATES, BOOK, SKILLS, KINDS, KIND_MIN } from '../../../utils/lesson'
import { hitsOf } from '../../../pages/review/utils'

const def: ExerciseDef = defRaw          // тип контракта (у def — узкий, без book / button / play)

// [экран, подпись на рельсе, чего не хватает, слова в Review (ok: true / false / null), слова с wrong: [0, 2] и ok: false]
const ROWS: [any, string, string, any[], any[], any[], any[]][] = [[{}, "Собери фразу", "Нужна фраза хотя бы из 2 слов", [], [], [], []], [{"phrase": ""}, "Собери фразу", "Нужна фраза хотя бы из 2 слов", [], [], [], []], [{"phrase": "a"}, "a", "Нужна фраза хотя бы из 2 слов", [{"text": "a", "tr": "", "ok": true}], [{"text": "a", "tr": "", "ok": false}], [{"text": "a", "tr": "", "ok": null}], [{"text": "a", "tr": "", "ok": false}]], [{"phrase": "a b"}, "a b", "", [{"text": "a b", "tr": "", "ok": true}], [{"text": "a b", "tr": "", "ok": false}], [{"text": "a b", "tr": "", "ok": null}], [{"text": "a b", "tr": "", "ok": false}]], [{"phrase": " a  b  c "}, "a  b  c", "", [{"text": "a b c", "tr": "", "ok": true}], [{"text": "a b c", "tr": "", "ok": false}], [{"text": "a b c", "tr": "", "ok": null}], [{"text": "a b c", "tr": "", "ok": false}]], [{"phrase": "a b c d e f g h i j k l m n o p"}, "a b c d e f g h i j k l m n o p", "", [{"text": "a b c d e f g h i j k l m n o p", "tr": "", "ok": true}], [{"text": "a b c d e f g h i j k l m n o p", "tr": "", "ok": false}], [{"text": "a b c d e f g h i j k l m n o p", "tr": "", "ok": null}], [{"text": "a b c d e f g h i j k l m n o p", "tr": "", "ok": false}]], [{"by": "letters", "phrase": "a"}, "a", "Нужно слово хотя бы из 2 букв", [{"text": "a", "tr": "", "kind": "word", "ok": true}], [{"text": "a", "tr": "", "kind": "word", "ok": false}], [{"text": "a", "tr": "", "kind": "word", "ok": null}], [{"text": "a", "tr": "", "kind": "word", "ok": false}]], [{"by": "letters", "phrase": "ab"}, "ab", "", [{"text": "ab", "tr": "", "kind": "word", "ok": true}], [{"text": "ab", "tr": "", "kind": "word", "ok": false}], [{"text": "ab", "tr": "", "kind": "word", "ok": null}], [{"text": "ab", "tr": "", "kind": "word", "ok": false}]], [{"by": "letters", "phrase": "a b c d e f g h i j k l m n o p q r s"}, "a b c d e f g h i j k l m n o p q r s", "", [{"text": "abcdefghijklmn", "tr": "", "kind": "word", "ok": true}], [{"text": "abcdefghijklmn", "tr": "", "kind": "word", "ok": false}], [{"text": "abcdefghijklmn", "tr": "", "kind": "word", "ok": null}], [{"text": "abcdefghijklmn", "tr": "", "kind": "word", "ok": false}]], [{"phrase": "See you", "tr": "x", "audio": "a"}, "See you", "", [{"text": "See you", "tr": "x", "audio": "a", "ok": true}], [{"text": "See you", "tr": "x", "audio": "a", "ok": false}], [{"text": "See you", "tr": "x", "audio": "a", "ok": null}], [{"text": "See you", "tr": "x", "audio": "a", "ok": false}]]]
// [id плитки, название, описание, bk, навыки, книжное задание] — в порядке меню
const TPLS: [string, string, string, string | null, string[], any][] = [["order", "Собери фразу", "Слова по порядку на слух", null, ["W"], null]]

describe('order: описание', () => {
  it('экран → подпись, issue и слова в Review — как до переноса', () => {
    for (const [c, title, issue, h1, h0, hn, hw] of ROWS) {
      const s = { id: 'a', kind: 'order', ...c } as any
      expect([stepTitle(s), stepIssue(s)], JSON.stringify(c)).toEqual([title, issue])
      expect([hitsOf(s, { ok: true }), hitsOf(s, { ok: false }), hitsOf(s, { ok: null }), hitsOf(s, { ok: false, wrong: [0, 2] })], JSON.stringify(c)).toEqual([h1, h0, hn, hw])
    }
  })
  it('образец проходим и со словами; пустой экран — «пустой»', () => {
    expect(stepTitle(fishStep('order'))).toBe("See you later!"); expect(stepIssue(fishStep('order'))).toBe("")
    expect(hitsOf(fishStep('order'), { ok: true })).toEqual([{"text": "See you later!", "tr": "Увидимся!", "audio": "https://maiklshetinin.github.io/fish/see-you-later.mp3", "ok": true}])
    expect(stepTitle(newStep('order'))).toBe(def.title); expect(newStep('order').kind).toBe('order'); expect(fishStep('order').kind).toBe('order')
    expect(stepIssue(newStep('order'))).toBe(def.issue!(newStep('order')))
  })
  it('плитки меню: порядок, названия, навыки, книжные задания, тип по образцу', () => {
    expect(def.templates.map((t) => t.id)).toEqual(TPLS.map((t) => t[0]))
    for (const [id, t, d, bk, skills, book] of TPLS) {
      const tpl = TEMPLATES.find((x) => x.id === id)!, made: any = tpl.make()
      expect([tpl.kind, tpl.t, tpl.d, made.bk ?? null, SKILLS[id] ?? []]).toEqual(['order', t, d, bk, skills]); expect(tplOf(made)).toBe(id)
      expect(BOOK[id]).toEqual(book ?? undefined); expect(def.templates.find((x) => x.id === id)!.book).toEqual(book ?? undefined)
    }
    expect(KINDS['order']).toEqual({ t: def.title, d: def.ui.d, c: def.ui.c, dk: def.ui.dk, ic: def.ui.ic, head: def.head }); expect(KIND_MIN['order']).toBe(def.min)
  })
  it('play: с оценкой; в просмотре — наоборот, в уроке — вразброс и никогда не «уже собрано»; ответ — собранная фраза', () => {
    const s: any = { id: 'a', kind: 'order', phrase: 'See you later' }, init = def.play!.init!
    expect(isGraded('order')).toBe(true)
    expect(init(s, { keep: false, single: false, mini: true })).toEqual({ pool: [2, 1, 0] })
    for (let i = 0; i < 60; i++) { const p = init(s, { keep: false, single: false, mini: false }).pool; expect([...p].sort()).toEqual([0, 1, 2]); expect(p.every((v: number, k: number) => v === k)).toBe(false) }
    expect(init({ ...s, phrase: 'a' }, { keep: false, single: false, mini: false }).pool).toHaveLength(1)
    expect(def.play!.answer!(s, { built: [2, 0, 1] })).toBe('later See you'); expect(def.play!.answer!({ ...s, phrase: 'abc', by: 'letters' }, { built: [2, 0, 1] })).toBe('cab')
  })
  it('def.ts не тянет lesson.ts (иначе круг: lesson.ts → defs.ts → def.ts → lesson.ts)', () => {
    expect(defSrc).not.toMatch(/^import (?!type\b).*utils\/lesson/m)
  })
})
