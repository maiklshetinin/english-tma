import { describe, it, expect } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { nextTick } from 'vue'
import { createPinia } from 'pinia'
import { createRouter, createMemoryHistory } from 'vue-router'
import CourseViewer from './CourseViewer.vue'
import { review, addWord } from '../../review/store'

;(Element.prototype as any).scrollIntoView ??= () => {}
const course = { id: 'c1', title: 'C', items: [{ id: 'u1', type: 'unit', title: 'U' }, { id: 'L1', type: 'lesson', title: 'Урок A', steps: [{ id: 's1', kind: 'tip', text: 'x' }] }] }
const mountCourse = () => mount(CourseViewer, { props: { id: 'c1' }, global: { plugins: [createPinia(), createRouter({ history: createMemoryHistory(), routes: [{ path: '/:p(.*)*', component: { template: '<div/>' } }] })] } })

describe('«Повторение» главы: слова, выбранные учеником', () => {
  it('слово из урока главы попадает карточкой, чужого курса — нет; после оценки уходит до срока', async () => {
    localStorage.clear(); localStorage.setItem('tma.courseRail.v1', JSON.stringify(course))
    const w = mountCourse(); await flushPromises(); await nextTick()
    addWord({ text: 'prezent', tr: 'подарок' }, { lessonId: 'L1', courseId: 'c1' })
    addWord({ text: 'pies', tr: 'собака' }, { lessonId: 'L1', courseId: 'other' })
    await nextTick()
    const st = (w.vm as any).$.setupState
    const rv = () => st.repeats.u1
    expect(rv().steps[0].id).toMatch(/^wd-[a-z0-9]+$/)
    expect(rv().steps).toMatchObject([{ kind: 'card', key: 'prezent', word: 'prezent', tr: 'подарок' }])
    st.onAnswer({ step: rv().steps[0], ok: true, grade: 4 }); await nextTick()
    expect(review.items.prezent.f).toBeTruthy()
    expect(rv().steps).toHaveLength(0)
    expect(rv().next).toBeGreaterThan(Date.now())
    w.unmount()
  })
})
