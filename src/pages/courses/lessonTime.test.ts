import { describe, it, expect, beforeEach } from 'vitest'
import { readLT, addLT, viewLT, dayLT, runWord, LT_KEY } from './lessonTime'

const D1 = new Date(2026, 11, 7, 12).getTime(), D2 = new Date(2026, 11, 8, 9).getTime()
const body = (run: string, sec: number, steps: Record<string, object>, fin = false, at = D1) => ({ run, at, sec, fin, steps })

describe('время по урокам за сегодня', () => {
  beforeEach(() => localStorage.clear())

  it('пачка одного захода перезаписывает, а не плюсуется', () => {
    addLT('c', 'l1', body('r1', 20, { a: { ok: true, sec: 20, t: 1 } }), false, D1)
    addLT('c', 'l1', body('r1', 50, { a: { ok: true, sec: 20, t: 1 }, b: { ok: null, sec: 30, t: 0 } }), false, D1)
    const v = viewLT(readLT('c', D1), 'l1', D1)!
    expect(v.total).toBe(50); expect(v.passes).toEqual([50]); expect(v.steps.a).toEqual({ sec: 20, done: true }); expect(v.steps.b).toEqual({ sec: 30, done: false })
  })

  it('повторное прохождение — отдельный заход, время экрана суммируется', () => {
    addLT('c', 'l1', body('r1', 20, { a: { ok: true, sec: 20, t: 1 } }, true, D1), D1)
    addLT('c', 'l1', body('r2', 15, { a: { ok: false, sec: 15, t: 1 } }, true, D1 + 1000), D1)
    const v = viewLT(readLT('c', D1), 'l1', D1)!
    expect(v.passes.length).toBe(2); expect(v.total).toBe(35); expect(v.steps.a.sec).toBe(35)
  })

  it('на следующий день объект пустой', () => {
    addLT('c', 'l1', body('r1', 20, { a: { ok: true, sec: 20, t: 1 } }), D1)
    expect(readLT('c', D2).items).toEqual({}); expect(viewLT(readLT('c', D1), 'l1', D2)).toBeNull()
  })

  it('открыл и сразу ушёл — не пишется; битый json не ломает', () => {
    addLT('c', 'l1', body('r1', 0, { a: { ok: null, sec: 0, t: 0 } }), D1)
    expect(localStorage.getItem(LT_KEY('c'))).toBeNull()
    localStorage.setItem(LT_KEY('c'), '{oops'); expect(readLT('c', D1).items).toEqual({})
  })

  it('сумма по Chapter и слово «заход»', () => {
    addLT('c', 'l1', body('r1', 20, { a: { ok: true, sec: 20, t: 1 } }), D1)
    addLT('c', 'l2', body('r2', 40, { a: { ok: true, sec: 40, t: 1 } }), D1)
    expect(dayLT(readLT('c', D1), ['l1', 'l2', 'zz'], D1)).toBe(60)
    expect([1, 2, 5, 11, 22].map(runWord)).toEqual(['заход', 'захода', 'заходов', 'заходов', 'захода'])
  })
})
