import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { nextTick } from 'vue'
import WordPop from './WordPop.vue'

describe('WordPop', () => {
  it('тап по слову — сначала плашка, попап только по нажатию на неё', async () => {
    setActivePinia(createPinia())
    const root = document.createElement('div'); root.innerHTML = '<span data-word>prezenty,</span>'; document.body.append(root)
    const w = mount(WordPop, { props: { root }, attachTo: document.body })
    root.querySelector('span')!.click(); await nextTick()
    const pill = document.querySelector<HTMLButtonElement>('.wpb')!
    expect(pill.textContent).toBe('＋')          // подпись — в aria-label
    expect(document.querySelector('.wc')).toBeNull()
    document.dispatchEvent(new Event('selectionchange')); await nextTick()
    expect(document.querySelector('.wpb')).not.toBeNull()
    pill.click(); await nextTick()
    expect(document.querySelector<HTMLInputElement>('.wc input')!.value).toBe('prezenty')
    w.unmount(); root.remove()
  })
})
