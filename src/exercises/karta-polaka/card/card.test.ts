import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { nextTick } from 'vue'
import { TEMPLATES, isGraded } from '../../../utils/lesson'
import { hitsOf } from '../../../pages/review/utils'
import LessonPlayer from '../../../pages/courses/components/LessonPlayer.vue'

const card = () => document.querySelector('.wcd')?.textContent ?? ''
const step = { id: 'card-0', kind: 'card', key: 'prezent', word: 'prezent', tr: 'подарок' }
const open = () => { setActivePinia(createPinia()); return mount(LessonPlayer, { props: { steps: [step], resolve: (v: string) => v, track: true, mem: () => undefined }, attachTo: document.body }) }

describe('карточка слова в плеере', () => {
  it('перевод по кнопке, четыре оценки, ответ уходит с оценкой', async () => {
    const w = open()
    expect(card()).not.toContain('подарок')
    await w.find('.foot .go').trigger('click')
    expect(card()).toContain('подарок')
    expect(w.findAll('.gb')).toHaveLength(4)
    expect(w.find('[data-next]').exists()).toBe(false)          // «Продолжить» нет — оценка сама ведёт дальше
    await w.find('.gb.g3').trigger('click')
    await nextTick()
    expect(w.emitted('answer')![0][0]).toMatchObject({ grade: 3, ok: true, step: { key: 'prezent' } })
    w.unmount()
  })
  it('«Снова» — карточка возвращается', async () => {
    const w = open()
    await w.find('.foot .go').trigger('click')
    await w.find('.gb.g1').trigger('click')
    await nextTick()
    expect(card()).toContain('prezent'); expect(card()).not.toContain('подарок')
    w.unmount()
  })
  it('экран на месте, когда ученик проходит урок (выбор слова не ломает разметку)', async () => {
    const w = open()
    await nextTick(); await nextTick()
    expect(card()).toContain('prezent')
    w.unmount()
  })
  it('в уроке: плитка на вкладке Karta Polaka, оценка уходит из плеера', () => {
    expect(TEMPLATES.find((x) => x.id === 'card')).toMatchObject({ kind: 'card', tab: 'kp' })
    expect(isGraded('card')).toBe(true)
    const s = { id: 'c1', kind: 'card', word: 'prezent', tr: 'подарок' }
    expect(hitsOf(s as any, { ok: true })).toMatchObject([{ text: 'prezent', tr: 'подарок', ok: true }])
  })
})
