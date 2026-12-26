// «Новое слово»: описание типа (def.ts) — без монтирования компонентов, быстро. Вид — Intro.vue; общее для всех типов — ../defs.test.ts.
// Таблицы ниже сняты с поведения ДО переноса типа в свою папку (lesson.ts / review.ts) — перенос ничего не изменил.
import { describe, it, expect } from 'vitest'
import defRaw from './def'
import type { ExerciseDef } from '../../_core/define'
import defSrc from './def.ts?raw'          // текст def.ts — для проверки, что он не тянет lesson.ts
import { stepTitle, stepIssue, fishStep, newStep, tplOf, isGraded, isAuto, TEMPLATES, BOOK, SKILLS, KINDS, KIND_MIN } from '../../../utils/lesson'
import { hitsOf } from '../../../pages/review/utils'

const def: ExerciseDef = defRaw          // тип контракта (у def — узкий, без book / button / play)

// [экран, подпись на рельсе, чего не хватает, слова в Review (ok: true / false / null), слова с wrong: [0, 2] и ok: false]
const ROWS: [any, string, string, any[], any[], any[], any[]][] = [[{}, "Новое слово", "Нет слова и файла", [], [], [], []], [{"word": " a "}, "a", "", [{"text": "a", "tr": "", "ok": null}], [{"text": "a", "tr": "", "ok": null}], [{"text": "a", "tr": "", "ok": null}], [{"text": "a", "tr": "", "ok": null}]], [{"word": "  "}, "Новое слово", "Нет слова и файла", [], [], [], []], [{"video": "v.mp4"}, "Новое слово", "", [], [], [], []], [{"image": "i.jpg"}, "Новое слово", "", [], [], [], []], [{"word": "x", "tr": "икс", "image": "i", "audio": "a"}, "x", "", [{"text": "x", "tr": "икс", "image": "i", "audio": "a", "ok": null}], [{"text": "x", "tr": "икс", "image": "i", "audio": "a", "ok": null}], [{"text": "x", "tr": "икс", "image": "i", "audio": "a", "ok": null}], [{"text": "x", "tr": "икс", "image": "i", "audio": "a", "ok": null}]]]
// [id плитки, название, описание, bk, навыки, книжное задание] — в порядке меню
const TPLS: [string, string, string, string | null, string[], any][] = [["intro", "Новое слово", "Фото, звук, слово и пример", null, [], null]]

describe('intro: описание', () => {
  it('экран → подпись, issue и слова в Review — как до переноса', () => {
    for (const [c, title, issue, h1, h0, hn, hw] of ROWS) {
      const s = { id: 'a', kind: 'intro', ...c } as any
      expect([stepTitle(s), stepIssue(s)], JSON.stringify(c)).toEqual([title, issue])
      expect([hitsOf(s, { ok: true }), hitsOf(s, { ok: false }), hitsOf(s, { ok: null }), hitsOf(s, { ok: false, wrong: [0, 2] })], JSON.stringify(c)).toEqual([h1, h0, hn, hw])
    }
  })
  it('образец проходим и со словами; пустой экран — «пустой»', () => {
    expect(stepTitle(fishStep('intro'))).toBe("it’s fine"); expect(stepIssue(fishStep('intro'))).toBe("")
    expect(hitsOf(fishStep('intro'), { ok: true })).toEqual([{"text": "it’s fine", "tr": "всё в порядке", "image": "https://maiklshetinin.github.io/fish/its-fine.jpg", "audio": "https://maiklshetinin.github.io/fish/its-fine.mp3", "ok": null}])
    expect(stepTitle(newStep('intro'))).toBe(def.title); expect(newStep('intro').kind).toBe('intro'); expect(fishStep('intro').kind).toBe('intro')
    expect(stepIssue(newStep('intro'))).toBe(def.issue!(newStep('intro')))
  })
  it('плитки меню: порядок, названия, навыки, книжные задания, тип по образцу', () => {
    expect(def.templates.map((t) => t.id)).toEqual(TPLS.map((t) => t[0]))
    for (const [id, t, d, bk, skills, book] of TPLS) {
      const tpl = TEMPLATES.find((x) => x.id === id)!, made: any = tpl.make()
      expect([tpl.kind, tpl.t, tpl.d, made.bk ?? null, SKILLS[id] ?? []]).toEqual(['intro', t, d, bk, skills]); expect(tplOf(made)).toBe(id)
      expect(BOOK[id]).toEqual(book ?? undefined); expect(def.templates.find((x) => x.id === id)!.book).toEqual(book ?? undefined)
    }
    expect(KINDS['intro']).toEqual({ t: def.title, d: def.ui.d, c: def.ui.c, dk: def.ui.dk, ic: def.ui.ic, head: def.head }); expect(KIND_MIN['intro']).toBe(def.min)
  })
  it('play: экран «пройден» сам, оценки и кнопки нет', () => {
    expect(def.play).toEqual({ auto: true }); expect(isAuto({ kind: 'intro' })).toBe(true); expect(isGraded('intro')).toBe(false)
  })
  it('def.ts не тянет lesson.ts (иначе круг: lesson.ts → defs.ts → def.ts → lesson.ts)', () => {
    expect(defSrc).not.toMatch(/^import (?!type\b).*utils\/lesson/m)
  })
})
