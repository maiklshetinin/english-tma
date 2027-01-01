import { describe, it, expect, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { nextTick } from 'vue'
import { forecastOf, previewOf, rate } from '../pages/review/utils'
import LessonPlayer from '../pages/courses/components/LessonPlayer.vue'

const step = { id: 'card-0', kind: 'card', key: 'prezent', word: 'prezent', tr: 'подарок' }
const open = async () => {
  setActivePinia(createPinia())
  const w = mount(LessonPlayer, { props: { steps: [step], resolve: (v: string) => v, track: true, mem: () => undefined }, attachTo: document.body })
  await w.find('.foot .go').trigger('click')
  return w
}

describe('подсказка на кнопках оценки', () => {
  it('forecastOf: кнопки следующего раза — те, что будут в срок после оценки', () => {
    const t = new Date('2027-01-01T11:47:00').getTime(), f = forecastOf(undefined, t), x = rate(undefined, 3, t, undefined, true)
    expect(f).toHaveLength(4)
    expect(f[2].next).toEqual(previewOf(x, x.due!))
  })
  it('мышь навела — окно есть, увела — нет; ответ не уходит', async () => {
    const w = await open()
    await w.find('.gb.g3').trigger('pointerenter', { pointerType: 'mouse' })
    expect(w.find('.gh').text()).toContain('в следующий раз')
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
