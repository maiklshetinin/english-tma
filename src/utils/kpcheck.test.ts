import { describe, it, expect } from 'vitest'
import { checkName, limitOf, checkModels } from './kpcheck'

describe('модели Gemini для «Теста речи»', () => {
  it('подписи и лимиты', () => {
    expect(checkName('gemini-3.5-flash-lite')).toBe('Gemini 3.5 Flash Lite'); expect(limitOf('gemini-3.5-flash-lite')).toBe('500 в сутки'); expect(limitOf('gemini-3.5-flash')).toBe('20 в сутки')
  })
  it('список: Flash Lite сверху, без tts/live; кэш на сутки', async () => {
    localStorage.clear(); let n = 0
    const fetcher: any = async () => { n++; return { ok: true, text: async () => JSON.stringify({ models: ['gemini-3.5-flash', 'gemini-3.5-flash-lite', 'gemini-3.5-flash-live', 'gemini-3.5-pro'].map((name) => ({ name: 'models/' + name, supportedGenerationMethods: ['generateContent'] })) }) } }
    expect(await checkModels('k', fetcher)).toEqual(['gemini-3.5-flash-lite', 'gemini-3.5-flash'])
    await checkModels('k', fetcher); expect(n).toBe(1)
  })
})
