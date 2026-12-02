import { describe, it, expect } from 'vitest'
import { sortedByName } from './order'

describe('sortedByName', () => {
  it('одна и та же группа даёт один порядок, как бы ни были записаны id в уроке', () => {
    const name = (id: string) => ({ a: 'Марат', b: 'Даша' } as Record<string, string>)[id]
    expect(sortedByName(['a', 'b'], name)).toEqual(['b', 'a'])
    expect(sortedByName(['b', 'a'], name)).toEqual(['b', 'a'])
  })
  it('не меняет исходный массив', () => {
    const src = ['Марат', 'Даша']; sortedByName(src, n => n); expect(src).toEqual(['Марат', 'Даша'])
  })
})
