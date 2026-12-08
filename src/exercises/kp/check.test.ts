import { describe, it, expect } from 'vitest'
import { kpResult } from './check'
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
