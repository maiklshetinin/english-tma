// «Ответь на вопрос»: описание типа (def.ts) — без монтирования компонентов, быстро. Вид — Answer.vue; общее для всех типов — ../defs.test.ts.
// Таблицы ниже сняты с поведения ДО переноса типа в свою папку (lesson.ts / review.ts) — перенос ничего не изменил.
import { describe, it, expect } from 'vitest'
import defRaw from './def'
import type { ExerciseDef } from '../../_core/define'
import defSrc from './def.ts?raw'          // текст def.ts — для проверки, что он не тянет lesson.ts
import { stepTitle, stepIssue, fishStep, newStep, tplOf, isGraded, isAuto, TEMPLATES, BOOK, SKILLS, KINDS, KIND_MIN } from '../../../utils/lesson'
import { hitsOf } from '../../../pages/review/utils'

const def: ExerciseDef = defRaw          // тип контракта (у def — узкий, без book / button / play)

// [экран, подпись на рельсе, чего не хватает, слова в Review (ok: true / false / null), слова с wrong: [0, 2] и ok: false]
const ROWS: [any, string, string, any[], any[], any[], any[]][] = [[{}, "Ответь на вопрос", "Нет вопроса", [], [], [], []], [{"text": ""}, "Ответь на вопрос", "Нет вопроса", [], [], [], []], [{"text": " Q "}, "Q", "", [], [], [], []], [{"text": "Q", "note": "n", "tr": "t", "image": "i"}, "Q", "", [], [], [], []]]
// [id плитки, название, описание, bk, навыки, книжное задание] — в порядке меню
const TPLS: [string, string, string, string | null, string[], any][] = [["answer", "Ответь на вопрос", "Устно или письменно", null, ["S", "W"], null], ["bkfree", "Свободный ответ", "Про себя, без автопроверки", "bkfree", ["W"], {"n": 12, "en": "Answer the questions about you."}]]

describe('answer: описание', () => {
  it('экран → подпись, issue и слова в Review — как до переноса', () => {
    for (const [c, title, issue, h1, h0, hn, hw] of ROWS) {
      const s = { id: 'a', kind: 'answer', ...c } as any
      expect([stepTitle(s), stepIssue(s)], JSON.stringify(c)).toEqual([title, issue])
      expect([hitsOf(s, { ok: true }), hitsOf(s, { ok: false }), hitsOf(s, { ok: null }), hitsOf(s, { ok: false, wrong: [0, 2] })], JSON.stringify(c)).toEqual([h1, h0, hn, hw])
    }
  })
  it('образец проходим и со словами; пустой экран — «пустой»', () => {
    expect(stepTitle(fishStep('answer'))).toBe("What’s your name?"); expect(stepIssue(fishStep('answer'))).toBe("")
    expect(hitsOf(fishStep('answer'), { ok: true })).toEqual([])
    expect(stepTitle(newStep('answer'))).toBe(def.title); expect(newStep('answer').kind).toBe('answer'); expect(fishStep('answer').kind).toBe('answer')
    expect(stepIssue(newStep('answer'))).toBe(def.issue!(newStep('answer')))
  })
  it('плитки меню: порядок, названия, навыки, книжные задания, тип по образцу', () => {
    expect(def.templates.map((t) => t.id)).toEqual(TPLS.map((t) => t[0]))
    for (const [id, t, d, bk, skills, book] of TPLS) {
      const tpl = TEMPLATES.find((x) => x.id === id)!, made: any = tpl.make()
      expect([tpl.kind, tpl.t, tpl.d, made.bk ?? null, SKILLS[id] ?? []]).toEqual(['answer', t, d, bk, skills]); expect(tplOf(made)).toBe(id)
      expect(BOOK[id]).toEqual(book ?? undefined); expect(def.templates.find((x) => x.id === id)!.book).toEqual(book ?? undefined)
    }
    expect(KINDS['answer']).toEqual({ t: def.title, d: def.ui.d, c: def.ui.c, dk: def.ui.dk, ic: def.ui.ic, head: def.head }); expect(KIND_MIN['answer']).toBe(def.min)
  })
  it('play: без оценки; «Как в учебнике» сразу в режиме письма; ответ — текст ученика', () => {
    expect(isGraded('answer')).toBe(false); expect(def.play!.graded).toBeFalsy()
    const init = def.play!.init!, env = { keep: false, single: false, mini: false }
    expect(init({ id: 'a', kind: 'answer', bk: 'bkfree', bs: 'page' } as any, env)).toEqual({ mode: 'write' })
    expect(init({ id: 'a', kind: 'answer', bk: 'bkfree' } as any, env)).toEqual({}); expect(init({ id: 'a', kind: 'answer', bs: 'page' } as any, env)).toEqual({}); expect(init({ id: 'a', kind: 'answer' } as any, env)).toEqual({})
    expect(def.play!.answer!({ id: 'a', kind: 'answer' } as any, { text: 'My name is Anna' })).toBe('My name is Anna')
  })
  it('def.ts не тянет lesson.ts (иначе круг: lesson.ts → defs.ts → def.ts → lesson.ts)', () => {
    expect(defSrc).not.toMatch(/^import (?!type\b).*utils\/lesson/m)
  })
})
