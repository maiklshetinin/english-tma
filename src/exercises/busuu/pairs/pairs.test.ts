// «Пары»: описание типа (def.ts) — без монтирования компонентов, быстро. Вид — Pairs.vue; общее для всех типов — ../defs.test.ts.
// Таблицы ниже сняты с поведения ДО переноса типа в свою папку (lesson.ts / review.ts) — перенос ничего не изменил.
import { describe, it, expect } from 'vitest'
import defRaw from './def'
import type { ExerciseDef } from '../../_core/define'
import defSrc from './def.ts?raw'          // текст def.ts — для проверки, что он не тянет lesson.ts
import { stepTitle, stepIssue, fishStep, newStep, tplOf, isGraded, isAuto, TEMPLATES, BOOK, SKILLS, KINDS, KIND_MIN } from '../../../utils/lesson'
import { hitsOf } from '../../../pages/review/utils'

const def: ExerciseDef = defRaw          // тип контракта (у def — узкий, без book / button / play)

// [экран, подпись на рельсе, чего не хватает, слова в Review (ok: true / false / null), слова с wrong: [0, 2] и ok: false]
const ROWS: [any, string, string, any[], any[], any[], any[]][] = [[{}, "Пары", "Нужно хотя бы 2 пары", [], [], [], []], [{"pairs": []}, "Пары", "Нужно хотя бы 2 пары", [], [], [], []], [{"pairs": [{"a": "a", "b": "б"}]}, "1 пара", "Нужно хотя бы 2 пары", [{"text": "a", "tr": "б", "ok": true}], [{"text": "a", "tr": "б", "ok": true}], [{"text": "a", "tr": "б", "ok": null}], [{"text": "a", "tr": "б", "ok": false}]], [{"pairs": [{"a": "a", "b": "б"}, {"a": " ", "b": "x"}, {"a": "c", "b": "в"}]}, "2 пары", "", [{"text": "a", "tr": "б", "ok": true}, {"text": "c", "tr": "в", "ok": true}], [{"text": "a", "tr": "б", "ok": true}, {"text": "c", "tr": "в", "ok": true}], [{"text": "a", "tr": "б", "ok": null}, {"text": "c", "tr": "в", "ok": null}], [{"text": "a", "tr": "б", "ok": false}, {"text": "c", "tr": "в", "ok": true}]], [{"pairs": [{"a": "a0", "b": "b0"}, {"a": "a1", "b": "b1"}, {"a": "a2", "b": "b2"}, {"a": "a3", "b": "b3"}, {"a": "a4", "b": "b4"}, {"a": "a5", "b": "b5"}]}, "6 пар", "", [{"text": "a0", "tr": "b0", "ok": true}, {"text": "a1", "tr": "b1", "ok": true}, {"text": "a2", "tr": "b2", "ok": true}, {"text": "a3", "tr": "b3", "ok": true}, {"text": "a4", "tr": "b4", "ok": true}, {"text": "a5", "tr": "b5", "ok": true}], [{"text": "a0", "tr": "b0", "ok": true}, {"text": "a1", "tr": "b1", "ok": true}, {"text": "a2", "tr": "b2", "ok": true}, {"text": "a3", "tr": "b3", "ok": true}, {"text": "a4", "tr": "b4", "ok": true}, {"text": "a5", "tr": "b5", "ok": true}], [{"text": "a0", "tr": "b0", "ok": null}, {"text": "a1", "tr": "b1", "ok": null}, {"text": "a2", "tr": "b2", "ok": null}, {"text": "a3", "tr": "b3", "ok": null}, {"text": "a4", "tr": "b4", "ok": null}, {"text": "a5", "tr": "b5", "ok": null}], [{"text": "a0", "tr": "b0", "ok": false}, {"text": "a1", "tr": "b1", "ok": true}, {"text": "a2", "tr": "b2", "ok": false}, {"text": "a3", "tr": "b3", "ok": true}, {"text": "a4", "tr": "b4", "ok": true}, {"text": "a5", "tr": "b5", "ok": true}]], [{"pairs": [{"a": "a", "b": "б"}, {"a": "c", "b": "в"}, {"a": "d", "b": "г"}, {"a": "e", "b": "д"}, {"a": "f", "b": "е"}]}, "5 пар", "", [{"text": "a", "tr": "б", "ok": true}, {"text": "c", "tr": "в", "ok": true}, {"text": "d", "tr": "г", "ok": true}, {"text": "e", "tr": "д", "ok": true}, {"text": "f", "tr": "е", "ok": true}], [{"text": "a", "tr": "б", "ok": true}, {"text": "c", "tr": "в", "ok": true}, {"text": "d", "tr": "г", "ok": true}, {"text": "e", "tr": "д", "ok": true}, {"text": "f", "tr": "е", "ok": true}], [{"text": "a", "tr": "б", "ok": null}, {"text": "c", "tr": "в", "ok": null}, {"text": "d", "tr": "г", "ok": null}, {"text": "e", "tr": "д", "ok": null}, {"text": "f", "tr": "е", "ok": null}], [{"text": "a", "tr": "б", "ok": false}, {"text": "c", "tr": "в", "ok": true}, {"text": "d", "tr": "г", "ok": false}, {"text": "e", "tr": "д", "ok": true}, {"text": "f", "tr": "е", "ok": true}]]]
// [id плитки, название, описание, bk, навыки, книжное задание] — в порядке меню
const TPLS: [string, string, string, string | null, string[], any][] = [["pairs", "Пары", "Слово ↔ перевод", null, ["R"], null]]

describe('pairs: описание', () => {
  it('экран → подпись, issue и слова в Review — как до переноса', () => {
    for (const [c, title, issue, h1, h0, hn, hw] of ROWS) {
      const s = { id: 'a', kind: 'pairs', ...c } as any
      expect([stepTitle(s), stepIssue(s)], JSON.stringify(c)).toEqual([title, issue])
      expect([hitsOf(s, { ok: true }), hitsOf(s, { ok: false }), hitsOf(s, { ok: null }), hitsOf(s, { ok: false, wrong: [0, 2] })], JSON.stringify(c)).toEqual([h1, h0, hn, hw])
    }
  })
  it('образец проходим и со словами; пустой экран — «пустой»', () => {
    expect(stepTitle(fishStep('pairs'))).toBe("3 пары"); expect(stepIssue(fishStep('pairs'))).toBe("")
    expect(hitsOf(fishStep('pairs'), { ok: true })).toEqual([{"text": "I approve", "tr": "одобряю", "ok": true}, {"text": "no problem", "tr": "без проблем", "ok": true}, {"text": "I have no objection", "tr": "я не возражаю", "ok": true}])
    expect(stepTitle(newStep('pairs'))).toBe(def.title); expect(newStep('pairs').kind).toBe('pairs'); expect(fishStep('pairs').kind).toBe('pairs')
    expect(stepIssue(newStep('pairs'))).toBe(def.issue!(newStep('pairs')))
  })
  it('плитки меню: порядок, названия, навыки, книжные задания, тип по образцу', () => {
    expect(def.templates.map((t) => t.id)).toEqual(TPLS.map((t) => t[0]))
    for (const [id, t, d, bk, skills, book] of TPLS) {
      const tpl = TEMPLATES.find((x) => x.id === id)!, made: any = tpl.make()
      expect([tpl.kind, tpl.t, tpl.d, made.bk ?? null, SKILLS[id] ?? []]).toEqual(['pairs', t, d, bk, skills]); expect(tplOf(made)).toBe(id)
      expect(BOOK[id]).toEqual(book ?? undefined); expect(def.templates.find((x) => x.id === id)!.book).toEqual(book ?? undefined)
    }
    expect(KINDS['pairs']).toEqual({ t: def.title, d: def.ui.d, c: def.ui.c, dk: def.ui.dk, ic: def.ui.ic, head: def.head }); expect(KIND_MIN['pairs']).toBe(def.min)
  })
  it('play: с оценкой; столбцы — как есть в просмотре, вразброс (но те же) в уроке', () => {
    const s: any = { id: 'a', kind: 'pairs', pairs: [{ a: 'a', b: 'б' }, { a: ' ', b: 'x' }, { a: 'c', b: 'в' }, { a: 'd', b: 'г' }, { a: 'e', b: 'д' }] }, init = def.play!.init!
    expect(isGraded('pairs')).toBe(true); expect(def.play!.button).toBeFalsy()
    expect(init(s, { keep: false, single: true, mini: false })).toEqual({ L: [0, 1, 2, 3], R: [3, 2, 1, 0] }); expect(init(s, { keep: false, single: false, mini: true })).toEqual({ L: [0, 1, 2, 3], R: [3, 2, 1, 0] })
    for (let i = 0; i < 20; i++) { const r = init(s, { keep: false, single: false, mini: false }); expect([...r.L].sort()).toEqual([0, 1, 2, 3]); expect([...r.R].sort()).toEqual([0, 1, 2, 3]) }
    expect(init({ id: 'a', kind: 'pairs' } as any, { keep: false, single: true, mini: false })).toEqual({ L: [], R: [] })
  })
  it('def.ts не тянет lesson.ts (иначе круг: lesson.ts → defs.ts → def.ts → lesson.ts)', () => {
    expect(defSrc).not.toMatch(/^import (?!type\b).*utils\/lesson/m)
  })
})
