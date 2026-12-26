// «Распредели по колонкам»: описание типа (def.ts) — без монтирования компонентов, быстро. Вид — Sort.vue; общее для всех типов — ../defs.test.ts.
// Таблицы ниже сняты с поведения ДО переноса типа в свою папку (lesson.ts / review.ts) — перенос ничего не изменил.
import { describe, it, expect } from 'vitest'
import defRaw from './def'
import type { ExerciseDef } from '../../_core/define'
import defSrc from './def.ts?raw'          // текст def.ts — для проверки, что он не тянет lesson.ts
import { stepTitle, stepIssue, fishStep, newStep, tplOf, isGraded, isAuto, TEMPLATES, BOOK, SKILLS, KINDS, KIND_MIN } from '../../../utils/lesson'
import { hitsOf } from '../../../pages/review/utils'

const def: ExerciseDef = defRaw          // тип контракта (у def — узкий, без book / button / play)

// [экран, подпись на рельсе, чего не хватает, слова в Review (ok: true / false / null), слова с wrong: [0, 2] и ok: false]
const ROWS: [any, string, string, any[], any[], any[], any[]][] = [[{}, "Распредели по колонкам", "Подпишите колонки", [], [], [], []], [{"cols": [], "items": []}, "Распредели по колонкам", "Подпишите колонки", [], [], [], []], [{"cols": [{"t": "a"}, {"t": ""}], "items": []}, "a", "Подпишите колонки", [], [], [], []], [{"cols": [{"t": "a"}, {"t": "b"}], "items": []}, "a / b", "Нужно хотя бы 2 фразы", [], [], [], []], [{"cols": [{"t": "a"}, {"t": "b"}], "items": [{"w": "x", "c": 0}]}, "a / b", "Нужно хотя бы 2 фразы", [], [], [], []], [{"cols": [{"t": "a"}, {"t": "b"}], "items": [{"w": "x", "c": 0}, {"w": "y", "c": 1}]}, "a / b", "", [], [], [], []], [{"tw": true, "cols": [{"t": "a"}, {"t": "b"}], "items": []}, "a / b", "Нужен хотя бы один ответ", [], [], [], []], [{"tw": true, "cols": [{"t": "a"}, {"t": "b"}], "items": [{"w": "x", "a": "xs", "c": 0}]}, "a / b", "", [], [], [], []], [{"tw": true, "cols": [{"t": "a"}, {"t": "b"}], "items": [{"w": "x", "a": "xs", "c": 0, "ex": true}]}, "a / b", "Нужен хотя бы один ответ", [], [], [], []], [{"tw": true, "noEx": true, "cols": [{"t": "a"}, {"t": "b"}], "items": [{"w": "x", "a": "xs", "c": 0, "ex": true}]}, "a / b", "", [], [], [], []], [{"tw": true, "cols": [{"t": "a"}, {"t": "b"}], "items": [{"w": "", "a": "xs", "c": 0}]}, "a / b", "У каждого ответа — слово для банка", [], [], [], []], [{"tw": true, "cols": [{"t": "a"}, {"t": "b"}], "items": [{"a": "xs", "c": 0}, {"w": "y", "a": "ys", "c": 1}]}, "a / b", "У каждого ответа — слово для банка", [], [], [], []]]
// [id плитки, название, описание, bk, навыки, книжное задание] — в порядке меню
const TPLS: [string, string, string, string | null, string[], any][] = [["sort", "Заполни таблицу", "Распредели слова по колонкам", "sort", ["W"], {"n": 7, "en": "Complete the table. Listen and check."}]]

describe('sort: описание', () => {
  it('экран → подпись, issue и слова в Review — как до переноса', () => {
    for (const [c, title, issue, h1, h0, hn, hw] of ROWS) {
      const s = { id: 'a', kind: 'sort', ...c } as any
      expect([stepTitle(s), stepIssue(s)], JSON.stringify(c)).toEqual([title, issue])
      expect([hitsOf(s, { ok: true }), hitsOf(s, { ok: false }), hitsOf(s, { ok: null }), hitsOf(s, { ok: false, wrong: [0, 2] })], JSON.stringify(c)).toEqual([h1, h0, hn, hw])
    }
  })
  it('образец проходим и со словами; пустой экран — «пустой»', () => {
    expect(stepTitle(fishStep('sort'))).toBe("Active voice / Passive voice"); expect(stepIssue(fishStep('sort'))).toBe("")
    expect(hitsOf(fishStep('sort'), { ok: true })).toEqual([])
    expect(stepTitle(newStep('sort'))).toBe(def.title); expect(newStep('sort').kind).toBe('sort'); expect(fishStep('sort').kind).toBe('sort')
    expect(stepIssue(newStep('sort'))).toBe(def.issue!(newStep('sort')))
  })
  it('плитки меню: порядок, названия, навыки, книжные задания, тип по образцу', () => {
    expect(def.templates.map((t) => t.id)).toEqual(TPLS.map((t) => t[0]))
    for (const [id, t, d, bk, skills, book] of TPLS) {
      const tpl = TEMPLATES.find((x) => x.id === id)!, made: any = tpl.make()
      expect([tpl.kind, tpl.t, tpl.d, made.bk ?? null, SKILLS[id] ?? []]).toEqual(['sort', t, d, bk, skills]); expect(tplOf(made)).toBe(id)
      expect(BOOK[id]).toEqual(book ?? undefined); expect(def.templates.find((x) => x.id === id)!.book).toEqual(book ?? undefined)
    }
    expect(KINDS['sort']).toEqual({ t: def.title, d: def.ui.d, c: def.ui.c, dk: def.ui.dk, ic: def.ui.ic, head: def.head }); expect(KIND_MIN['sort']).toBe(def.min)
  })
  it('play: с оценкой и кнопкой «Проверить»; таблица — пустые клетки по колонкам; фразы вразброс, mix: false и просмотр — как есть', () => {
    const items = [{ w: 'a', c: 0 }, { w: 'b', c: 1 }, { w: 'c', c: 0 }], init = def.play!.init!
    expect(isGraded('sort')).toBe(true); expect(def.play!.button).toBe(true)
    const s: any = { id: 'a', kind: 'sort', cols: [{ t: 'x' }, { t: 'y' }], items }
    expect(init(s, { keep: true, single: false, mini: false })).toEqual({ order: [0, 1, 2] }); expect(init({ ...s, mix: false }, { keep: false, single: false, mini: false })).toEqual({ order: [0, 1, 2] })
    for (let i = 0; i < 20; i++) expect([...init(s, { keep: false, single: false, mini: false }).order].sort()).toEqual([0, 1, 2])
    const tw: any = { id: 'a', kind: 'sort', tw: true, cols: [{ t: 'x' }, { t: 'y' }], items: [{ w: 'w1', a: 'a1', c: 0 }, { w: 'w2', a: 'a2', c: 0 }, { w: 'w3', a: 'a3', c: 1, ex: true }, { w: 'w4', a: 'a4', c: 1 }] }
    expect(init(tw, { keep: true, single: false, mini: false })).toEqual({ tw: [['', ''], ['']], order: [0, 1, 2, 3] })
  })
  it('def.ts не тянет lesson.ts (иначе круг: lesson.ts → defs.ts → def.ts → lesson.ts)', () => {
    expect(defSrc).not.toMatch(/^import (?!type\b).*utils\/lesson/m)
  })
})
