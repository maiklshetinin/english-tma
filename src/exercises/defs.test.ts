// Общий договор для КАЖДОГО перенесённого упражнения (DEFS): добавил папку в реестр — эти проверки получил бесплатно.
import { describe, it, expect } from 'vitest'
import { DEFS, defOf, makeRegistry } from './defs'
import { KIND_LIST, KINDS, KIND_MIN, SKILLS, TEMPLATES, BOOK, OPTS_MAX, newStep, fishStep, stepIssue, stepTitle, tplOf, stepsFromJson, isGraded, isAuto, tplLang } from '../utils/lesson'
import { hitsOf } from '../pages/review/utils'

describe('реестр упражнений', () => {
  for (const d of DEFS) {
    describe(d.kind, () => {
      it('lesson.ts берёт оформление, время и навыки из описания', () => {
        expect(KINDS[d.kind as keyof typeof KINDS]).toEqual({ t: d.title, d: d.ui.d, c: d.ui.c, dk: d.ui.dk, ic: d.ui.ic, head: d.head })
        expect(KIND_MIN[d.kind as keyof typeof KIND_MIN]).toBe(d.min)
        for (const t of d.templates) expect(SKILLS[t.id] ?? []).toEqual(d.skills[t.id] ?? [])          // у типа без навыков (tip) записи в SKILLS нет
      })
      it('плитки меню: id, тип, образец проходим, тип по образцу определяется верно', () => {
        for (const t of d.templates) {
          const tpl = TEMPLATES.find((x) => x.id === t.id)!
          expect(tpl.kind).toBe(d.kind); expect(tpl.t).toBe(t.t)
          const s = tpl.make(); expect(s.kind).toBe(d.kind); expect(typeof s.id).toBe('string')
          expect(stepIssue(s)).toBe(''); expect(tplOf(s)).toBe(t.id)
          if (t.book) { expect(BOOK[t.id]).toEqual(t.book); expect(TEMPLATES.some((x) => x.id === 'pg_' + t.id)).toBe(true) }
        }
      })
      it('пустой экран и образец: с id и kind, подпись не пустая', () => {
        for (const s of [newStep(d.kind as any), fishStep(d.kind as any)]) { expect(s.kind).toBe(d.kind); expect(typeof s.id).toBe('string'); expect(stepTitle(s).length > 0).toBe(true) }
        expect(stepTitle(newStep(d.kind as any))).toBe(d.title)
      })
      it('нет issue у типа — образец всё равно «готов» (пока у всех типов issue есть, проверка про будущие)', () => {
        if (!d.issue) expect(stepIssue(fishStep(d.kind as any))).toBe('')
      })
      it('слова в Review: образец отдаёт слова через описание (hitsOf), без слотов — пусто', () => {
        const s = fishStep(d.kind as any), hits = hitsOf(s, { ok: null })
        if (d.words) { expect(hits).toEqual(d.words(s, { ok: null }).map((h) => ({ ...h, text: h.text.trim(), tr: (h.tr ?? '').trim() }))); expect(hits.length > 0).toBe(true) } else expect(hits).toEqual([])
      })
      it('лимит вариантов из json применяется при загрузке JSON', () => {
        if (!d.limits?.opts) return
        const r = stepsFromJson(JSON.stringify([{ kind: d.kind, opts: Array.from({ length: 20 }, (_, i) => 'w' + i) }]))!
        expect(r.steps[0].opts!.length).toBe(d.limits.opts)
      })
    })
  }
  it('isGraded: перенесённые — по описанию, старые — по списку, остальные нет', () => {
    for (const d of DEFS) expect(isGraded(d.kind)).toBe(!!d.play?.graded)
    expect(isGraded('choice')).toBe(true); expect(isGraded('pairs')).toBe(true); expect(isGraded('intro')).toBe(false); expect(isGraded('talk')).toBe(false)
    expect(isGraded('kp')).toBe(true)          // «Ответ по смыслу» ещё не перенесён — в списке isGraded
  })
  it('isAuto: перенесённые — по описанию, старые — по списку (mf info), остальные нет', () => {
    for (const d of DEFS) expect(isAuto({ kind: d.kind as any })).toBe(!!d.play?.auto)
    for (const k of ['intro', 'talk']) expect(isAuto({ kind: k as any })).toBe(true)
    expect(isAuto({ kind: 'mf', mode: 'info' })).toBe(true); expect(isAuto({ kind: 'mf', mode: 'a' })).toBe(false)
    for (const k of ['choice', 'pairs', 'order', 'speak', 'gap', 'answer', 'sort', 'kp']) expect(isAuto({ kind: k as any })).toBe(false)
  })
  it('язык плитки в описании (templates[].lang) = язык по id (tplLang): имя типа в JSON — pl-talk, en-talkptt, es-talk', () => {
    for (const d of DEFS) for (const t of d.templates) expect(t.lang ?? '', t.id).toBe(tplLang(t.id))
  })
  it('flags: поля, которые плитка кладёт на экран, перечислены в описании (иначе JSON «только данные» их не получит)', () => {
    for (const d of DEFS) for (const t of d.templates) for (const k of Object.keys(t.make())) if (['ptt', 'lang', 'ball'].includes(k)) expect(d.flags ?? [], d.kind + ' ' + t.id + ' ' + k).toContain(k)
  })
  it('каждый шаблон меню — у одного типа', () => { const ids = TEMPLATES.map((t) => t.id); expect(new Set(ids).size).toBe(ids.length) })
  it('defOf: перенесённый — описание, нет — undefined', () => { expect(defOf('odd')?.kind).toBe('odd'); expect(defOf('tip')?.kind).toBe('tip'); expect(defOf('nope')).toBeUndefined() })
})

describe('скопированная папка не затирает чужое', () => {
  const base = DEFS[0]
  it('тот же kind — ошибка с подсказкой', () => { expect(() => makeRegistry([base, { ...base }])).toThrow('поменяйте kind') })
  it('новый kind, но тот же id шаблона — ошибка с подсказкой', () => { expect(() => makeRegistry([base, { ...base, kind: 'copy' }])).toThrow('поменяйте id шаблонов') })
  it('новый kind и новые id — можно', () => { expect(makeRegistry([base, { ...base, kind: 'copy', templates: base.templates.map((t) => ({ ...t, id: t.id + '2' })) }])('copy')?.kind).toBe('copy') })
})

describe('lesson.ts берёт общие списки из описаний', () => {
  it('лимит вариантов при загрузке JSON: из описания; у типа без limits.opts — общий OPTS_MAX', () => {
    const opts = Array.from({ length: 20 }, (_, i) => 'w' + i), len = (kind: string) => (stepsFromJson(JSON.stringify([{ kind, opts, phrase: 'a [b]', text: 't', ideal: 'i' }])) as any).steps[0].opts.length
    expect(OPTS_MAX).toBe(4)
    for (const d of DEFS) expect(len(d.kind), d.kind).toBe(d.kind === 'tip' ? 20 : d.limits?.opts ?? OPTS_MAX)          // tip — особый: без лимита
    expect(len('kp')).toBe(OPTS_MAX)          // у kp (ещё не перенесён) в описании limits.opts нет — общий лимит
  })
})

describe('описаны не все типы — только перенесённые', () => {
  it('у типа из DEFS есть kind в lesson.ts; без описания — только kp, mf (они живут по-старому)', () => {
    for (const d of DEFS) expect(KIND_LIST, d.kind).toContain(d.kind)
    expect(DEFS).toHaveLength(11)
    expect(KIND_LIST.filter((k) => !defOf(k)).sort()).toEqual(['kp', 'mf'])
  })
})

describe('описания и их помощники не тянут lesson.ts', () => {
  // def.ts, model.ts, _core — всё, что lesson.ts подключает через реестр: если оно само импортирует lesson.ts, получится круг
  const files = import.meta.glob(['./**/def.ts', './**/model.ts', './_core/*.ts'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>
  it('ни один не импортирует utils/lesson (кроме «import type»)', () => {
    const names = Object.keys(files); expect(names.length).toBeGreaterThanOrEqual(16)          // 10 def.ts + 4 model.ts + 2 в _core — новые файлы только добавляют
    for (const [f, src] of Object.entries(files)) expect(src, f).not.toMatch(/^import (?!type\b)[^\n]*utils\/lesson/m)
  })
})
