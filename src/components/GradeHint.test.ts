import { describe, it, expect, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { nextTick } from 'vue'
import { forecastOf, previewOf } from '../pages/review/utils'
import LessonPlayer from '../pages/courses/components/LessonPlayer.vue'

const step = { id: 'card-0', kind: 'card', key: 'prezent', word: 'prezent', tr: 'подарок' }
const open = async () => {
  setActivePinia(createPinia())
  const w = mount(LessonPlayer, { props: { steps: [step], resolve: (v: string) => v, track: true, mem: () => undefined }, attachTo: document.body })
  await w.find('.foot .go').trigger('click')
  return w
}

describe('подсказка на кнопках оценки', () => {
  it('forecastOf: те же сроки, что на кнопках, и кнопки следующего раза', () => {
    const t = new Date('2027-01-01T11:47:00').getTime(), f = forecastOf(undefined, t), p = previewOf(undefined, t)
    expect(f.map((o) => [o.minutes, o.days])).toEqual(p.map((o) => [o.minutes, o.days]))
    expect(f[2].due).toBe(t + 10 * 60_000)
    for (const o of f) { expect(o.next).toHaveLength(4); expect(o.then).toHaveLength(3) }
  })
  it('мышь навела — окно есть, увела — нет; ответ не уходит', async () => {
    const w = await open()
    await w.find('.gb.g3').trigger('pointerenter', { pointerType: 'mouse' })
    expect(w.find('.gh').text()).toContain('Хорошо: вернётся через 10 мин')
    await w.find('.gb.g3').trigger('pointerleave', { pointerType: 'mouse' })
    expect(w.find('.gh').exists()).toBe(false)
    expect(w.emitted('answer')).toBeUndefined()
    w.unmount()
  })
  it('долгое нажатие пальцем показывает окно и не ставит оценку', async () => {
    vi.useFakeTimers()
    const w = await open(), b = w.find('.gb.g4')
    await b.trigger('pointerdown', { pointerType: 'touch' })
    vi.advanceTimersByTime(500); await nextTick()
    await b.trigger('pointerup', { pointerType: 'touch' }); await b.trigger('click')
    expect(w.find('.gh').exists()).toBe(true)
    expect(w.emitted('answer')).toBeUndefined()
    await b.trigger('pointerdown', { pointerType: 'touch' }); await b.trigger('pointerup', { pointerType: 'touch' }); await b.trigger('click')          // обычное касание — оценка
    await nextTick()
    expect(w.emitted('answer')![0][0]).toMatchObject({ grade: 4 })
    vi.useRealTimers(); w.unmount()
  })
})
