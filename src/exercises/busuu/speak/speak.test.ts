// «Повтори за диктором»: описание типа (def.ts) — без монтирования компонентов, быстро. Вид — Speak.vue; общее для всех типов — ../defs.test.ts.
// Таблицы ниже сняты с поведения ДО переноса типа в свою папку (lesson.ts / review.ts) — перенос ничего не изменил.
import { describe, it, expect } from 'vitest'
import defRaw from './def'
import type { ExerciseDef } from '../../_core/define'
import defSrc from './def.ts?raw'          // текст def.ts — для проверки, что он не тянет lesson.ts
import { stepTitle, stepIssue, fishStep, newStep, tplOf, isGraded, isAuto, TEMPLATES, BOOK, SKILLS, KINDS, KIND_MIN } from '../../../utils/lesson'
import { hitsOf } from '../../../pages/review/utils'

const def: ExerciseDef = defRaw          // тип контракта (у def — узкий, без book / button / play)

// [экран, подпись на рельсе, чего не хватает, слова в Review (ok: true / false / null), слова с wrong: [0, 2] и ok: false]
const ROWS: [any, string, string, any[], any[], any[], any[]][] = [[{}, "Повтори за диктором", "Нет фразы и видео", [], [], [], []], [{"phrase": " Hi "}, "Hi", "", [{"text": "Hi", "tr": "", "ok": null}], [{"text": "Hi", "tr": "", "ok": null}], [{"text": "Hi", "tr": "", "ok": null}], [{"text": "Hi", "tr": "", "ok": null}]], [{"video": "v"}, "Повтори за диктором", "", [], [], [], []], [{"phrase": "Hello there", "tr": "привет", "image": "i", "audio": "a"}, "Hello there", "", [{"text": "Hello there", "tr": "привет", "image": "i", "audio": "a", "ok": null}], [{"text": "Hello there", "tr": "привет", "image": "i", "audio": "a", "ok": null}], [{"text": "Hello there", "tr": "привет", "image": "i", "audio": "a", "ok": null}], [{"text": "Hello there", "tr": "привет", "image": "i", "audio": "a", "ok": null}]]]
// [id плитки, название, описание, bk, навыки, книжное задание] — в порядке меню
const TPLS: [string, string, string, string | null, string[], any][] = [["sayword", "Повтори слово", "Фото или видео, звук и запись голоса", null, ["S"], null]]

describe('speak: описание', () => {
  it('экран → подпись, issue и слова в Review — как до переноса', () => {
    for (const [c, title, issue, h1, h0, hn, hw] of ROWS) {
      const s = { id: 'a', kind: 'speak', ...c } as any
      expect([stepTitle(s), stepIssue(s)], JSON.stringify(c)).toEqual([title, issue])
      expect([hitsOf(s, { ok: true }), hitsOf(s, { ok: false }), hitsOf(s, { ok: null }), hitsOf(s, { ok: false, wrong: [0, 2] })], JSON.stringify(c)).toEqual([h1, h0, hn, hw])
    }
  })
  it('образец проходим и со словами; пустой экран — «пустой»', () => {
    expect(stepTitle(fishStep('speak'))).toBe("Hello!"); expect(stepIssue(fishStep('speak'))).toBe("")
    expect(hitsOf(fishStep('speak'), { ok: true })).toEqual([{"text": "Hello!", "tr": "Привет!", "ok": null}])
    expect(stepTitle(newStep('speak'))).toBe(def.title); expect(newStep('speak').kind).toBe('speak'); expect(fishStep('speak').kind).toBe('speak')
    expect(stepIssue(newStep('speak'))).toBe(def.issue!(newStep('speak')))
  })
  it('плитки меню: порядок, названия, навыки, книжные задания, тип по образцу', () => {
    expect(def.templates.map((t) => t.id)).toEqual(TPLS.map((t) => t[0]))
    for (const [id, t, d, bk, skills, book] of TPLS) {
      const tpl = TEMPLATES.find((x) => x.id === id)!, made: any = tpl.make()
      expect([tpl.kind, tpl.t, tpl.d, made.bk ?? null, SKILLS[id] ?? []]).toEqual(['speak', t, d, bk, skills]); expect(tplOf(made)).toBe(id)
      expect(BOOK[id]).toEqual(book ?? undefined); expect(def.templates.find((x) => x.id === id)!.book).toEqual(book ?? undefined)
    }
    expect(KINDS['speak']).toEqual({ t: def.title, d: def.ui.d, c: def.ui.c, dk: def.ui.dk, ic: def.ui.ic, head: def.head }); expect(KIND_MIN['speak']).toBe(def.min)
  })
  it('play: у «Повтори» слота нет (запись голоса — в плеере), оценки нет', () => {
    expect(def.play).toBeUndefined(); expect(isGraded('speak')).toBe(false); expect(isAuto({ kind: 'speak' })).toBe(false)
  })
  it('def.ts не тянет lesson.ts (иначе круг: lesson.ts → defs.ts → def.ts → lesson.ts)', () => {
    expect(defSrc).not.toMatch(/^import (?!type\b).*utils\/lesson/m)
  })
})
