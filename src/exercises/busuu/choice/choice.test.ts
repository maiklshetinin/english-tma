// «Выбери ответ»: описание типа (def.ts) — без монтирования компонентов, быстро. Вид — Choice.vue; общее для всех типов — ../defs.test.ts.
// Таблицы ниже сняты с поведения ДО переноса типа в свою папку (lesson.ts / review.ts) — перенос ничего не изменил.
import { describe, it, expect } from 'vitest'
import defRaw from './def'
import type { ExerciseDef } from '../../_core/define'
import defSrc from './def.ts?raw'          // текст def.ts — для проверки, что он не тянет lesson.ts
import { stepTitle, stepIssue, fishStep, newStep, tplOf, isGraded, isAuto, TEMPLATES, BOOK, SKILLS, KINDS, KIND_MIN } from '../../../utils/lesson'
import { hitsOf } from '../../../pages/review/utils'

const def: ExerciseDef = defRaw          // тип контракта (у def — узкий, без book / button / play)

// [экран, подпись на рельсе, чего не хватает, слова в Review (ok: true / false / null), слова с wrong: [0, 2] и ok: false]
const ROWS: [any, string, string, any[], any[], any[], any[]][] = [[{}, "Выбери ответ", "Нужно хотя бы 2 варианта", [], [], [], []], [{"opts": []}, "Выбери ответ", "Нужно хотя бы 2 варианта", [], [], [], []], [{"opts": [{"w": "a"}]}, "a", "Нужно хотя бы 2 варианта", [{"text": "a", "tr": "", "ok": true}], [{"text": "a", "tr": "", "ok": false}], [{"text": "a", "tr": "", "ok": null}], [{"text": "a", "tr": "", "ok": false}]], [{"opts": [{"w": "a"}, {"w": "b"}]}, "a", "", [{"text": "a", "tr": "", "ok": true}], [{"text": "a", "tr": "", "ok": false}], [{"text": "a", "tr": "", "ok": null}], [{"text": "a", "tr": "", "ok": false}]], [{"opts": [{"w": "a"}, {"w": "b"}], "ans": 1}, "b", "", [{"text": "b", "tr": "", "ok": true}], [{"text": "b", "tr": "", "ok": false}], [{"text": "b", "tr": "", "ok": null}], [{"text": "b", "tr": "", "ok": false}]], [{"opts": [{"w": "a"}, {"w": "b"}], "ans": 5}, "Выбери ответ", "Не выбран верный ответ", [], [], [], []], [{"ask": "audio", "show": "pics", "opts": [{"w": "a"}, {"w": "b"}]}, "a", "Нет звука для вопроса", [{"text": "a", "tr": "", "ok": true}], [{"text": "a", "tr": "", "ok": false}], [{"text": "a", "tr": "", "ok": null}], [{"text": "a", "tr": "", "ok": false}]], [{"ask": "audio", "show": "pics", "audio": "q.mp3", "opts": [{"w": "a", "image": "i"}, {"w": "b", "image": "j"}]}, "a", "", [{"text": "a", "tr": "", "image": "i", "audio": "q.mp3", "ok": true}], [{"text": "a", "tr": "", "image": "i", "audio": "q.mp3", "ok": false}], [{"text": "a", "tr": "", "image": "i", "audio": "q.mp3", "ok": null}], [{"text": "a", "tr": "", "image": "i", "audio": "q.mp3", "ok": false}]], [{"ask": "audio", "show": "pics", "opts": [{"w": "a", "audio": "x", "image": "i"}, {"w": "b"}], "ans": 0}, "a", "Не у всех вариантов есть фото", [{"text": "a", "tr": "", "image": "i", "audio": "x", "ok": true}], [{"text": "a", "tr": "", "image": "i", "audio": "x", "ok": false}], [{"text": "a", "tr": "", "image": "i", "audio": "x", "ok": null}], [{"text": "a", "tr": "", "image": "i", "audio": "x", "ok": false}]], [{"ask": "audio", "show": "text", "opts": [{"w": "a"}, {"w": "b"}]}, "a", "", [{"text": "a", "tr": "", "ok": true}], [{"text": "a", "tr": "", "ok": false}], [{"text": "a", "tr": "", "ok": null}], [{"text": "a", "tr": "", "ok": false}]], [{"ask": "tr", "opts": [{"w": "a"}, {"w": "b", "t": "бэ"}], "ans": 1}, "b", "", [{"text": "b", "tr": "бэ", "ok": true}], [{"text": "b", "tr": "бэ", "ok": false}], [{"text": "b", "tr": "бэ", "ok": null}], [{"text": "b", "tr": "бэ", "ok": false}]], [{"ask": "tr", "opts": [{"w": "a"}, {"w": "b", "t": "бэ"}], "ans": 0}, "a", "Нет перевода у верного ответа", [{"text": "a", "tr": "", "ok": true}], [{"text": "a", "tr": "", "ok": false}], [{"text": "a", "tr": "", "ok": null}], [{"text": "a", "tr": "", "ok": false}]], [{"ask": "tr", "show": "text", "opts": [{"w": "a", "t": "x"}, {"w": "b"}], "ans": 0, "image": "p", "audio": "z"}, "a", "", [{"text": "a", "tr": "x", "image": "p", "audio": "z", "ok": true}], [{"text": "a", "tr": "x", "image": "p", "audio": "z", "ok": false}], [{"text": "a", "tr": "x", "image": "p", "audio": "z", "ok": null}], [{"text": "a", "tr": "x", "image": "p", "audio": "z", "ok": false}]], [{"opts": [{"w": " x "}, {"w": "y"}], "ans": 0}, "x", "", [{"text": "x", "tr": "", "ok": true}], [{"text": "x", "tr": "", "ok": false}], [{"text": "x", "tr": "", "ok": null}], [{"text": "x", "tr": "", "ok": false}]]]
// [id плитки, название, описание, bk, навыки, книжное задание] — в порядке меню
const TPLS: [string, string, string, string | null, string[], any][] = [["choice", "Выбери ответ", "На слух — ответы картинками", null, ["L"], null], ["audiotest", "Аудиотест", "Фото со звуком — ответы текстом", null, ["L"], null]]

describe('choice: описание', () => {
  it('экран → подпись, issue и слова в Review — как до переноса', () => {
    for (const [c, title, issue, h1, h0, hn, hw] of ROWS) {
      const s = { id: 'a', kind: 'choice', ...c } as any
      expect([stepTitle(s), stepIssue(s)], JSON.stringify(c)).toEqual([title, issue])
      expect([hitsOf(s, { ok: true }), hitsOf(s, { ok: false }), hitsOf(s, { ok: null }), hitsOf(s, { ok: false, wrong: [0, 2] })], JSON.stringify(c)).toEqual([h1, h0, hn, hw])
    }
  })
  it('образец проходим и со словами; пустой экран — «пустой»', () => {
    expect(stepTitle(fishStep('choice'))).toBe("no problem"); expect(stepIssue(fishStep('choice'))).toBe("")
    expect(hitsOf(fishStep('choice'), { ok: true })).toEqual([{"text": "no problem", "tr": "без проблем", "image": "https://maiklshetinin.github.io/fish/no-problem.jpg", "audio": "https://maiklshetinin.github.io/fish/no-problem.mp3", "ok": true}])
    expect(stepTitle(newStep('choice'))).toBe(def.title); expect(newStep('choice').kind).toBe('choice'); expect(fishStep('choice').kind).toBe('choice')
    expect(stepIssue(newStep('choice'))).toBe(def.issue!(newStep('choice')))
  })
  it('плитки меню: порядок, названия, навыки, книжные задания, тип по образцу', () => {
    expect(def.templates.map((t) => t.id)).toEqual(TPLS.map((t) => t[0]))
    for (const [id, t, d, bk, skills, book] of TPLS) {
      const tpl = TEMPLATES.find((x) => x.id === id)!, made: any = tpl.make()
      expect([tpl.kind, tpl.t, tpl.d, made.bk ?? null, SKILLS[id] ?? []]).toEqual(['choice', t, d, bk, skills]); expect(tplOf(made)).toBe(id)
      expect(BOOK[id]).toEqual(book ?? undefined); expect(def.templates.find((x) => x.id === id)!.book).toEqual(book ?? undefined)
    }
    expect(KINDS['choice']).toEqual({ t: def.title, d: def.ui.d, c: def.ui.c, dk: def.ui.dk, ic: def.ui.ic, head: def.head }); expect(KIND_MIN['choice']).toBe(def.min)
  })
  it('play: с оценкой, без кнопки (тап — сразу ответ); варианты вразброс, в просмотре — как есть; ответ — выбранный вариант', () => {
    const s: any = { id: 'a', kind: 'choice', opts: [{ w: 'x' }, { w: 'y' }, { w: 'z' }] }, init = def.play!.init!
    expect(isGraded('choice')).toBe(true); expect(def.play!.button).toBeFalsy()
    expect(init(s, { keep: false, single: true, mini: false })).toEqual({ order: [0, 1, 2] }); expect(init(s, { keep: false, single: false, mini: true })).toEqual({ order: [0, 1, 2] })
    for (let i = 0; i < 20; i++) expect([...init(s, { keep: false, single: false, mini: false }).order].sort()).toEqual([0, 1, 2])
    expect(def.play!.answer!(s, { picked: 1 })).toBe('y'); expect(def.play!.answer!(s, { picked: null })).toBe('')
  })
  it('def.ts не тянет lesson.ts (иначе круг: lesson.ts → defs.ts → def.ts → lesson.ts)', () => {
    expect(defSrc).not.toMatch(/^import (?!type\b).*utils\/lesson/m)
  })
})
