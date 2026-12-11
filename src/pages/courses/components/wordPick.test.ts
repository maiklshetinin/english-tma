import { describe, expect, it } from 'vitest'
import { cleanPick } from './wordPick'

describe('wordPick', () => {
  it('чистит знаки по краям', () => {
    expect(cleanPick(' „(biskupa),” ')).toBe('biskupa')
    expect(cleanPick('— ')).toBe('')
    expect(cleanPick('a'.repeat(81))).toBe('')
  })
})
