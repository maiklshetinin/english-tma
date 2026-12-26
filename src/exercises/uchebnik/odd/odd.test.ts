// «Найди лишнее»: описание типа (def.ts) — без монтирования компонентов, быстро.
import { describe, it, expect } from 'vitest'
import def from './def'
import J from './odd.json'

const st = (picked: number | null) => ({ picked })
const step = (opts: string[], ans = 0, extra: any = {}) => ({ id: 'x', kind: 'odd', opts: opts.map((w) => ({ w })), ans, ...extra }) as any

describe('odd: описание', () => {
  it('совпадает с odd.json', () => {
    expect(def.kind).toBe(J.kind); expect(def.title).toBe(J.title); expect(def.head).toBe(J.head); expect(def.min).toBe(J.min)
    expect(def.templates.map((t) => t.id).sort()).toEqual(J.templates.filter((t) => !t.startsWith('pg_')).sort())
  })
  it('пустой экран и образец: образец проходим, пустой — нет', () => {
    expect(def.blank()).toEqual({ opts: [], ans: 0 })
    expect(def.issue!({ ...def.fish!() } as any)).toBe('')
    expect(def.issue!({ ...def.blank() } as any)).toBe('Нужно хотя бы 3 слова')
  })
  it('issue: мало слов / лишнее не отмечено / пустое слово', () => {
    expect(def.issue!(step(['a', 'b']))).toBe('Нужно хотя бы 3 слова')
    expect(def.issue!(step(['a', 'b', 'c'], 1))).toBe('')
    expect(def.issue!(step(['a', 'b', ''], 2))).toBe('Нужно хотя бы 3 слова')
    expect(def.issue!(step(['a', 'b', 'c'], 5))).toBe('Не отмечено лишнее')
  })
  it('label: лишнее слово, иначе пусто (название типа подставит lesson.ts)', () => {
    expect(def.label!(step(['a', ' b ', 'c'], 1))).toBe('b'); expect(def.label!(step([], 0))).toBe('')
  })
})

describe('odd: как идёт в плеере', () => {
  const play = def.play!
  it('есть оценка и кнопка «Проверить»', () => { expect(play.graded).toBe(true); expect(play.button).toBe(true) })
  it('init: keep или mix:false — порядок как есть; иначе — тот же набор', () => {
    const s = step(['a', 'b', 'c', 'd'])
    expect(play.init!(s, { keep: true, single: true, mini: false })).toEqual({ order: [0, 1, 2, 3] })
    expect(play.init!(step(['a', 'b', 'c'], 0, { mix: false }), { keep: false, single: false, mini: false })).toEqual({ order: [0, 1, 2] })
    expect((play.init!(s, { keep: false, single: false, mini: false }).order as number[]).slice().sort()).toEqual([0, 1, 2, 3])
  })
  it('canCheck / verdict / answer', () => {
    const s = step(['tea', 'coffee', 'bread'], 2)
    expect(play.canCheck!(s, st(null))).toBe(false); expect(play.canCheck!(s, st(0))).toBe(true)
    expect(play.verdict!(s, st(2))).toBe(true); expect(play.verdict!(s, st(1))).toBe(false)
    expect(play.answer!(s, st(1))).toBe('coffee'); expect(play.answer!(s, st(null))).toBe('')
  })
})
