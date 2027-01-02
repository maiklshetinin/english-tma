import { describe, it, expect } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { createRouter, createMemoryHistory } from 'vue-router'
import { nextTick } from 'vue'
import CourseViewer from './CourseViewer.vue'
import { review, addWord } from '../../review/store'

;(Element.prototype as any).scrollIntoView ??= () => {}
const course = { id: 'c1', title: 'C', items: [{ id: 'u1', type: 'unit', title: 'U' }, { id: 'L1', type: 'lesson', title: 'Урок A', steps: [{ id: 's1', kind: 'tip', text: 'x' }] }] }
const mountCourse = () => mount(CourseViewer, { props: { id: 'c1' }, global: { plugins: [createPinia(), createRouter({ history: createMemoryHistory(), routes: [{ path: '/:p(.*)*', component: { template: '<div/>' } }] })] }, attachTo: document.body })
const open = async () => { const w = mountCourse(); await flushPromises(); await nextTick(); return w }

describe('«Повторю позже»', () => {
  it('луна откладывает, «вернуть» возвращает, «Позже» в упражнении — без оценки', async () => {
    localStorage.clear(); localStorage.setItem('tma.courseRail.v1', JSON.stringify(course))
    for (const k in review.items) delete review.items[k]
    let w = await open()
    addWord({ text: 'prezent', tr: 'подарок' }, { course: 'C' }); addWord({ text: 'choinka', tr: 'ёлка' }, { course: 'C' })
    await nextTick(); await w.find('.rpt.all').trigger('click')
    expect(w.findAll('.rpl li')).toHaveLength(2)
    await w.find('.rpl .lb').trigger('click')
    expect(w.findAll('.rpl li')).toHaveLength(1)
    expect(w.find('.pk').text()).toContain('Повторю позже · 1')
    expect(w.find('.rpn').text()).toBe('1')
    w.unmount()
    w = await open(); await w.find('.rpt.all').trigger('click')          // после перезагрузки лежит там же
    expect(w.findAll('.pk li')).toHaveLength(1)
    await w.find('.pkr').trigger('click')
    expect(w.find('.pk').exists()).toBe(false)
    expect(w.findAll('.rpl li')).toHaveLength(2)
    await w.find('.rpv > .pgo').trigger('click'); await nextTick()
    const lat = document.querySelector<HTMLElement>('.lat')!          // урок во весь экран — вне обёртки
    lat.click(); await nextTick()
    expect(Object.keys(JSON.parse(localStorage.getItem('tma.later.c1')!))).toHaveLength(1)
    expect(Object.values(review.items).every((x: any) => !x.hist.some((h: any) => h.ok !== null))).toBe(true)
    w.unmount()
  })
})
