import { describe, it, expect, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { nextTick } from 'vue'
import { createPinia } from 'pinia'
import { createRouter, createMemoryHistory } from 'vue-router'
import CourseViewer from './CourseViewer.vue'
import LessonPlayer from '../../../components/LessonPlayer.vue'
;(Element.prototype as any).scrollIntoView ??= () => {}
const kp = (i: number) => ({ id: 'k' + i, kind: 'kp', text: 'Pytanie ' + i, ideal: 'Odpowiedz ' + i, n: i + 1 })
const mk = (first: any) => ({ id: 'c1', title: 'C', items: [{ id: 'u1', type: 'unit', title: 'U' }, { id: 'L1', type: 'lesson', title: 'A', steps: [first, kp(1), kp(2)] }] })
const mountCourse = () => mount(CourseViewer, { props: { id: 'c1' }, global: { plugins: [createPinia(), createRouter({ history: createMemoryHistory(), routes: [{ path: '/:p(.*)*', component: { template: '<div/>' } }] })] } })
const cases: Record<string, [any, (pv: any) => Promise<void> | void]> = {
  choice: [{ id: 's0', kind: 'choice', text: 'Q?', opts: [{ w: 'a', t: 'a' }, { w: 'b', t: 'b' }], ans: 0 }, (pv) => pv.pick(0)],
  answerWrite: [{ id: 's0', kind: 'answer', text: 'Tell me' }, (pv) => { pv.st.mode = 'write'; pv.st.text = 'hello'; pv.sendText() }],
  answerSayNoText: [{ id: 's0', kind: 'answer', text: 'Tell me' }, (pv) => { pv.st.mode = 'say'; pv.st.done = true }],
  pairs: [{ id: 's0', kind: 'pairs', pairs: [{ a: 'x', b: 'y' }, { a: 'z', b: 'w' }] }, (pv) => { pv.tap('left', 0); pv.tap('right', 0); pv.tap('left', 1); pv.tap('right', 1) }],
  tip: [{ id: 's0', kind: 'tip', text: 'Tip' }, () => {}],
  intro: [{ id: 's0', kind: 'intro', word: 'cat', tr: 'kot' }, () => {}],
  speakDone: [{ id: 's0', kind: 'speak', phrase: 'Hello there', tr: 'x' }, (pv) => { pv.st.done = true }],
}
// «С места» для любого первого упражнения (05.12.2026): ответил / прошёл → «К курсу» → «Остановились: упражнение 2 из 3»
describe('CourseViewer: «С места» для разных типов упражнений', () => {
  for (const [name, [first, act]] of Object.entries(cases)) it(name + (name==='tip'||name==='intro' ? ': ничего не сделал — не показываем' : ''), async () => {
    localStorage.clear(); localStorage.setItem('tma.courseRail.v1', JSON.stringify(mk(first)))
    const w = mountCourse(); await flushPromises(); await nextTick()
    const vm: any = w.vm, L1 = vm.units[0].tasks[0]
    vm.go(L1); await flushPromises(); await nextTick()
    const lp = w.findComponent(LessonPlayer), pv: any = lp.vm
    await act(pv); await flushPromises(); await new Promise(r => setTimeout(r, 30))
    lp.vm.$emit('close'); await flushPromises(); await nextTick()
    const r = vm.resumeOf(L1, vm.units[0])
    if (name === 'tip' || name === 'intro') expect(r).toBeNull(); else expect(r).toMatchObject({ at: 1, n: 3 })
  })
})
