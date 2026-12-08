import { describe, it, expect } from 'vitest'
import { bars } from './sttfile'

describe('волна голосового', () => {
  it('36 столбиков, нормированы, тихое — не ниже 0.08', () => {
    const b = bars([0, 0.1, 0.5, 1, 0.2, 0.05, 0.3, 0.9])
    expect(b.length).toBe(36); expect(Math.max(...b)).toBe(1); expect(Math.min(...b)).toBeGreaterThanOrEqual(0.08)
    expect(bars([]).every((v) => v === 0.08)).toBe(true)
  })
})
