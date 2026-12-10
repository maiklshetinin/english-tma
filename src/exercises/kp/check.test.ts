import { describe, it, expect } from 'vitest'
import { kpResult, kpGrade } from './check'
import { kpNet, netOf } from './session'
import { PASS } from './defaults'

describe('«Готово» у «Ответа по смыслу»: итог сразу, без ожидания', () => {
  it('ничего не сказано — 0 %, не зачтено', () => {
    const r = kpResult({ kind: 'kp', id: 'k-none' })
    expect(r.score).toBe(0); expect(r.ok).toBe(false); expect(r.feedback).toBe('Live ещё ничего не засчитал')
  })
  it('зачёт — от порога', () => {
    netOf('k-a').res = { pct: PASS, missed: [], total: 10, ok: 6 }
    netOf('k-b').res = { pct: PASS - 1, missed: ['x'], total: 10, ok: 5 }
    expect(kpResult({ kind: 'kp', id: 'k-a' }).ok).toBe(true)
    expect(kpResult({ kind: 'kp', id: 'k-b' }).ok).toBe(false)
    expect(kpNet['k-b'].res.missed).toEqual(['x'])
  })
})

describe('подсказка оценки FSRS по проценту (кнопки в подвале)', () => {
  it('ниже зачёта — «Снова», дальше растёт', () => {
    expect([0, 59].map(p => kpGrade(p, 60))).toEqual([1, 1])
    expect([60, 74].map(p => kpGrade(p, 60))).toEqual([2, 2])
    expect([75, 89].map(p => kpGrade(p, 60))).toEqual([3, 3])
    expect([90, 100].map(p => kpGrade(p, 60))).toEqual([4, 4])
  })
  it('при высоком зачёте «Трудно» нет: от зачёта сразу «Хорошо»', () => {
    expect(kpGrade(79, 80)).toBe(1); expect(kpGrade(80, 80)).toBe(3)
  })
  it('kpResult несёт grade, и он согласован с ok', () => {
    netOf('g-a').res = { pct: 95, missed: [], total: 10, ok: 9 }
    netOf('g-b').res = { pct: 30, missed: ['x'], total: 10, ok: 3 }
    expect(kpResult({ kind: 'kp', id: 'g-a' })).toMatchObject({ ok: true, grade: 4 })
    expect(kpResult({ kind: 'kp', id: 'g-b' })).toMatchObject({ ok: false, grade: 1 })
  })
})
