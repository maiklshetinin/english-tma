import { describe, it, expect } from 'vitest'
import { avgLevel } from './speechLevel'

describe('avgLevel', () => {
  it('среднее по проверкам', () => {
    expect(avgLevel([{ level: 'B1' }, { level: 'B1', plus: true }, { level: 'B2' }])).toBe('B1+')
    expect(avgLevel([{ level: 'A2', plus: true }])).toBe('A2+')
  })
  it('пустые и незаконченные проверки не считаются', () => {
    expect(avgLevel([null, { level: 'B2' }, undefined, { level: '?' }])).toBe('B2')
    expect(avgLevel([])).toBe('')
  })
})
