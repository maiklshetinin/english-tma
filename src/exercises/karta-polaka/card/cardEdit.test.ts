// Правка слова и звук на карточке повторения: кнопки только у преподавателя, для слова из словаря, и только после «Показать ответ».
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { reactive } from 'vue'

const { editWord, items } = vi.hoisted(() => ({ editWord: vi.fn(), items: { kot: { key: 'kot' } } as Record<string, unknown> }))
vi.mock('../../../pages/review/store', () => ({ review: { items }, editWord }))
vi.mock('../../../composables/useCardMedia', () => ({ online: true, useCardMedia: () => ({ attach: async (c: any, k: string) => { c[k] = 'https://api/media/f/t/u/d/words/a.wav'; return true } }) }))
vi.mock('../../../components/TtsDialog.vue', () => ({ default: { props: ['text'], emits: ['close', 'save'], template: '<i class="tts" @click="$emit(\'save\', {})" />' } }))

import Card from './Card.vue'
import { providePlay } from '../../ctx'
import { useAuthStore } from '../../../stores/auth'

const host = (step: any, st: any, role = 'teacher') => {
  setActivePinia(createPinia()); useAuthStore().role = role as any
  return mount({ components: { Card }, setup() { providePlay({ edit: false, st, src: (v: string) => v }); return { step } }, template: '<Card :step="step" />' })
}
const btn = (w: any, t: RegExp) => w.findAll('button').find((b: any) => t.test(b.attributes('aria-label') ?? ''))

describe('Card — правка и звук в повторении', () => {
  beforeEach(() => { editWord.mockClear(); vi.stubGlobal('Audio', class { play() { return Promise.resolve() } }); vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('offline')))) })

  it('ученик и слово не из словаря — кнопок нет', () => {
    const w1 = host({ id: 'c', key: 'kot', word: 'kot', tr: 'x' }, reactive({ done: true }), 'student')
    expect(btn(w1, /Исправить/)).toBeUndefined(); expect(w1.find('.dock').exists()).toBe(false)
    expect(btn(host({ id: 'c', key: 'нет', word: 'kot', tr: 'x' }, reactive({ done: true })), /Исправить/)).toBeUndefined()
  })
  it('звук, сохранённый в словаре, подтягивается в карточку без звука', () => {
    items.kot = { key: 'kot', audio: 'https://api/media/f/t/u/d/words/a.wav' }
    const step = reactive({ id: 'c', key: 'kot', word: 'kot', tr: 'x' }) as any
    host(step, reactive({ done: false }))
    expect(step.audio).toBe('https://api/media/f/t/u/d/words/a.wav')
    items.kot = { key: 'kot' }
  })
  it('до ответа кнопок нет, после — есть', async () => {
    const st = reactive({ done: false }), w = host({ id: 'c', key: 'kot', word: 'kot', tr: 'x' }, st)
    expect(btn(w, /Исправить/)).toBeUndefined()
    st.done = true; await w.vm.$nextTick()
    expect(btn(w, /Исправить/)).toBeDefined()
  })
  it('правка → «Готово» сохраняет в словарь; без изменений — нет; пустое поле откатывается', async () => {
    const step = reactive({ id: 'c', key: 'kot', word: 'zbrodn', tr: 'x' }), w = host(step, reactive({ done: true }))
    await btn(w, /Исправить/).trigger('click'); await btn(w, /Готово/).trigger('click')
    expect(editWord).not.toHaveBeenCalled()
    await btn(w, /Исправить/).trigger('click'); await w.find('textarea').setValue('zzz'); await btn(w, /Отмена/).trigger('click')          // ✕ возвращает как было
    expect(step.word).toBe('zbrodn'); expect(editWord).not.toHaveBeenCalled()
    await btn(w, /Исправить/).trigger('click'); await w.find('textarea').setValue('zbrodni'); await btn(w, /Готово/).trigger('click')
    expect(editWord).toHaveBeenCalledWith('kot', { text: 'zbrodni', tr: 'x' })
    await btn(w, /Исправить/).trigger('click'); await w.find('textarea').setValue('  '); await btn(w, /Готово/).trigger('click')
    expect(step.word).toBe('zbrodni')
  })
  it('звук: озвучка Gemini, свой файл, удаление', async () => {
    const step = reactive({ id: 'c', key: 'kot', word: 'kot', tr: 'x' }) as any, w = host(step, reactive({ done: true }))
    await btn(w, /Исправить/).trigger('click')
    await btn(w, /^Озвучить/).trigger('click'); await w.find('.tts').trigger('click'); await new Promise((r) => setTimeout(r))
    expect(editWord).toHaveBeenCalledWith('kot', { audio: 'https://api/media/f/t/u/d/words/a.wav' })
    expect(step.audio).toBe('https://api/media/f/t/u/d/words/a.wav')
    await w.vm.$nextTick(); expect(w.find('.cw').exists()).toBe(true); expect(w.findAll('.cw .bars i').length).toBe(40)          // эквалайзер на месте
    const inp = w.find('input[type=file]'); Object.defineProperty(inp.element, 'files', { value: [new File(['x'], 'my.mp3')] }); await inp.trigger('change')
    await btn(w, /Убрать звук/).trigger('click')
    expect(editWord).toHaveBeenLastCalledWith('kot', { audio: '' }); expect(step.audio).toBeUndefined()
  })
})
