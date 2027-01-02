import { describe, it, expect } from 'vitest'
import { directCover } from './cover'

const text = 'Babcia\n1. Moja babcia.\n2. Urodziła się 24 maja.\n3. Praca.\n4. Dzieci.\nOjciec\n1. Mój ojciec.\n2. Urodził się w drugim domu.\n3. Rodzina.\n4. Synowie.'
const open = (said: string) => { const r = directCover(text, said); return r.words.flatMap((w: any, i: number) => (r.hit[i] ? [w.w] : [])) }

describe('номера пунктов и числа: одно сказанное — одно место', () => {
  it('цифрой или словом — по одному номеру, с начала', () => {
    expect(open('dwa trzy cztery')).toEqual(['2.', '3.', '4.'])
    expect(open('pierwszy')).toEqual(['1.'])
    expect(open('drugiej')).toEqual(['2.'])
    expect(open('2')).toEqual(['2.'])
  })
  it('сказал ещё раз — следующий такой же пункт', () => {
    const r = directCover(text, 'jeden jeden')
    expect(r.hit.filter(Boolean)).toHaveLength(2)
  })
  it('число из даты номер пункта не открывает', () => {
    expect(open('dwudziestego czwartego maja')).toEqual(['24', 'maja.'])
    expect(open('czwartek')).toEqual([])
  })
})
