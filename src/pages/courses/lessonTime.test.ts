import { describe, it, expect, beforeEach } from 'vitest'
import { readLT, addLT, viewLT, dayLT, allLT, repeatSecs, runWord, LT_KEY } from './lessonTime'

const D1 = new Date(2026, 11, 7, 12).getTime(), D2 = new Date(2026, 11, 8, 9).getTime()
const body = (run: string, sec: number, steps: Record<string, object>, fin = false, at = D1) => ({ run, at, sec, fin, steps })

describe('время по урокам за сегодня', () => {
  beforeEach(() => localStorage.clear())

  it('пачка одного захода перезаписывает, а не плюсуется', () => {
    addLT('c', 'l1', body('r1', 20, { a: { ok: true, sec: 20, t: 1 } }), {}, D1)
    addLT('c', 'l1', body('r1', 50, { a: { ok: true, sec: 20, t: 1 }, b: { ok: null, sec: 30, t: 0 } }), {}, D1)
    const v = viewLT(readLT('c', D1), 'l1', D1)!
    expect(v.total).toBe(20); expect(v.passes).toEqual([20]); expect(v.steps.a).toEqual({ sec: 20, done: true, n: 1 }); expect(v.steps.b).toEqual({ sec: 0, done: false, n: 0 })
  })

  it('повторное прохождение — отдельный заход, время экрана суммируется', () => {
    addLT('c', 'l1', body('r1', 20, { a: { ok: true, sec: 20, t: 1 } }, true, D1), {}, D1)
    addLT('c', 'l1', body('r2', 15, { a: { ok: false, sec: 15, t: 1 } }, true, D1 + 1000), {}, D1)
    const v = viewLT(readLT('c', D1), 'l1', D1)!
    expect(v.passes.length).toBe(2); expect(v.total).toBe(35); expect(v.steps.a.sec).toBe(35)
  })

  it('×N: ошибка → экран вернулся (t = 2) и повторный заход суммируются; старые записи без счётчика — 1 раз', () => {
    addLT('c', 'l1', body('r1', 30, { a: { ok: true, sec: 30, t: 2 }, b: { ok: true, sec: 5, t: 1 } }, true, D1), {}, D1)
    addLT('c', 'l1', body('r2', 20, { a: { ok: true, sec: 20, t: 1 }, b: { ok: null, sec: 4, t: 0 } }, true, D1 + 1000), {}, D1)
    let v = viewLT(readLT('c', D1), 'l1', D1)!
    expect(v.steps.a.n).toBe(3); expect(v.steps.b.n).toBe(1)          // a: 2 + 1; b: ответил в первом заходе, во втором только открыл
    localStorage.setItem(LT_KEY('c'), JSON.stringify({ d: '2026-12-07', items: { l9: { runs: { r: { at: D1, sec: 9, fin: true, steps: { z: [9, 1] } } } } } }))
    v = viewLT(readLT('c', D1), 'l9', D1)!; expect(v.steps.z.n).toBe(1)
  })

  it('на следующий день объект пустой', () => {
    addLT('c', 'l1', body('r1', 20, { a: { ok: true, sec: 20, t: 1 } }), {}, D1)
    expect(readLT('c', D2).items).toEqual({}); expect(viewLT(readLT('c', D1), 'l1', D2)).toBeNull()
  })

  it('открыл и сразу ушёл — не пишется; битый json не ломает', () => {
    addLT('c', 'l1', body('r1', 0, { a: { ok: null, sec: 0, t: 0 } }), {}, D1)
    expect(localStorage.getItem(LT_KEY('c'))).toBeNull()
    localStorage.setItem(LT_KEY('c'), '{oops'); expect(readLT('c', D1).items).toEqual({})
  })

  it('считается время выполнения (took), а не время на экране', () => {
    addLT('c', 'l1', body('r1', 500, { a: { ok: true, sec: 175, t: 2 }, b: { ok: null, sec: 300, t: 0 } }), { a: { 0: 100, 3: 12 } }, D1)
    const v = viewLT(readLT('c', D1), 'l1', D1)!
    expect(v.total).toBe(112); expect(v.steps.a.sec).toBe(112); expect(v.steps.b.sec).toBe(0)
  })

  it('сумма по Chapter и слово «заход»', () => {
    addLT('c', 'l1', body('r1', 20, { a: { ok: true, sec: 20, t: 1 } }), {}, D1)
    addLT('c', 'l2', body('r2', 40, { a: { ok: true, sec: 40, t: 1 } }), {}, D1)
    expect(dayLT(readLT('c', D1), ['l1', 'l2', 'zz'], D1)).toBe(60)
    expect([1, 2, 5, 11, 22].map(runWord)).toEqual(['заход', 'захода', 'заходов', 'заходов', 'захода'])
  })

  it('повторения (rv-…, sk-…) входят в «всего за сегодня» и разбираются по экранам', () => {
    addLT('c', 'l1', body('r1', 20, { a: { ok: true, sec: 20, t: 1 } }), {}, D1)
    addLT('c', 'rv-all', body('r2', 30, { a: { ok: true, sec: 30, t: 1 }, b: { ok: true, sec: 10, t: 1 } }), {}, D1)
    addLT('c', 'sk-l1', body('r3', 7, { a: { ok: true, sec: 7, t: 1 } }), {}, D1)
    const lt = readLT('c', D1)
    expect(dayLT(lt, ['l1'], D1)).toBe(20)          // главa по своим урокам — как раньше
    expect(allLT(lt, D1)).toBe(20 + 40 + 7)         // всего — уроки + повторения
    expect(repeatSecs(lt, D1)).toEqual({ a: 37, b: 10 })
    expect(allLT(lt, D2)).toBe(0); expect(repeatSecs(lt, D2)).toEqual({})
  })
})
