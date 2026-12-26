import { describe, it, expect, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { nextTick } from 'vue'
import { createPinia } from 'pinia'
import { createRouter, createMemoryHistory } from 'vue-router'
import CourseViewer from './CourseViewer.vue'
import LessonPlayer from './LessonPlayer.vue'

// «С места»: ответил на упражнение, не нажал «Продолжить», вышел «К курсу» — под уроком «Остановились: упражнение 2 из 3», позиция переживает перезагрузку
import { netOf } from '../../../exercises/karta-polaka/kp/session'          // итог «Ответа по смыслу» уже посчитан по ходу речи — кладём его, как это делает KpText
;(Element.prototype as any).scrollIntoView ??= () => {}
const kp = (i: number) => ({ id: 'k' + i, kind: 'kp', text: 'Pytanie ' + i, ideal: 'Odpowiedz ' + i, n: i + 1 })
const course = { id: 'c1', title: 'C', items: [{ id: 'u1', type: 'unit', title: 'U' }, { id: 'L1', type: 'lesson', title: 'Урок A', steps: [kp(0), kp(1), kp(2)] }, { id: 'L2', type: 'lesson', title: 'Урок B', steps: [kp(3)] }] }
const mountCourse = () => mount(CourseViewer, { props: { id: 'c1' }, global: { plugins: [createPinia(), createRouter({ history: createMemoryHistory(), routes: [{ path: '/:p(.*)*', component: { template: '<div/>' } }] })] } })

describe('CourseViewer: «С места»', () => {
  it('ответил → «К курсу» → «Остановились», и после перезагрузки тоже', async () => {
    localStorage.clear(); localStorage.setItem('tma.courseRail.v1', JSON.stringify(course))
    const w = mountCourse(); await flushPromises(); await nextTick()
    const vm: any = w.vm, L1 = vm.units[0].tasks[0]
    vm.go(L1); await flushPromises(); await nextTick()
    const lp = w.findComponent(LessonPlayer), pv: any = lp.vm
    pv.st.text = 'Odpowiedz 0'; netOf('k0').res = { pct: 80, missed: [], total: 5, ok: 4, note: '' }; await nextTick()
    await pv.checkAny(); await flushPromises(); await new Promise((r) => setTimeout(r, 30))
    lp.vm.$emit('close'); await flushPromises(); await nextTick()
    expect(vm.resumeOf(L1, vm.units[0])).toMatchObject({ at: 1, n: 3 })
    expect(w.text()).toContain('Остановились')
    expect(JSON.parse(localStorage.getItem('tma.resume.c1')!)).toEqual({ L1: 1 })
    w.unmount()
    const w2 = mountCourse(); await flushPromises(); await nextTick()          // «перезагрузка»: память пуста, в браузере — сохранённое
    expect(w2.text()).toContain('Остановились')
  })
})

// 05.12.2026: журнал сервера помнит ответы на все экраны (прошлые заходы), в этом заходе ответили на 1-й — «Остановились: упражнение 2», а не пропадает
describe('CourseViewer: «С места» при полном журнале старых заходов', () => {
  it('srv.done = все экраны, loc = 1 → показываем с 2-го', async () => {
    localStorage.clear(); localStorage.setItem('tma.courseRail.v1', JSON.stringify(course))
    const w = mountCourse(); await flushPromises(); await nextTick()
    const vm: any = w.vm, L1 = vm.units[0].tasks[0]
    vm.resumeSrv = { L1: { at: 1, fin: false, done: ['k0', 'k1', 'k2'] } }
    ;(w.vm as any).$.setupState.resumeSrv.value = { L1: { at: 1, fin: false, done: ['k0', 'k1', 'k2'] } }
    ;(w.vm as any).$.setupState.markRs(L1, 1); await nextTick()
    expect(vm.resumeOf(L1, vm.units[0])).toMatchObject({ at: 1, n: 3 })
    ;(w.vm as any).$.setupState.markRs(L1, 3); await nextTick()          // ответил на последнее, «Готово» не нажал — урок не закончен: предлагаем последнее упражнение (09.12.2026)
    expect(vm.resumeOf(L1, vm.units[0])).toMatchObject({ at: 2, n: 3 })
    ;(w.vm as any).$.setupState.markRs(L1, -1); await nextTick()          // «Готово» нажато — больше не предлагаем
    expect(vm.resumeOf(L1, vm.units[0])).toBeNull()
  })
})
