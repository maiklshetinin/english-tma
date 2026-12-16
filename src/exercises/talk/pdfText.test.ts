import { describe, it, expect } from 'vitest'
import { ai } from '../../utils/gemini'
import { pdfText } from './pdfText'

describe('pdfText', () => {
  const ok = (text: string) => async () => ({ ok: true, status: 200, text: async () => JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }) })
  it('читает текст и шлёт PDF inlineData', async () => {
    ai.keys = [{ key: 'K1' } as any]
    let body: any
    const f: any = async (_u: string, o: any) => { body = JSON.parse(o.body); return ok('Привет')() }
    expect(await pdfText(new Blob(['%PDF-1.4']), { fetcher: f })).toBe('Привет')
    expect(body.contents[0].parts[0].inlineData.mimeType).toBe('application/pdf')
  })
  it('429 — следующий ключ', async () => {
    ai.keys = [{ key: 'K1' } as any, { key: 'K2' } as any]
    const f: any = async (_u: string, o: any) => (o.headers['x-goog-api-key'] === 'K1' ? { ok: false, status: 429, text: async () => '{"error":{"message":"quota"}}' } : ok('Второй')())
    expect(await pdfText(new Blob(['x']), { fetcher: f })).toBe('Второй')
  })
  it('пустой ответ — ошибка по-русски', async () => {
    ai.keys = [{ key: 'K1' } as any]
    await expect(pdfText(new Blob(['x']), { fetcher: ok('  ') as any })).rejects.toThrow('В PDF не нашлось текста')
  })
  it('нет ключа', async () => { ai.keys = []; await expect(pdfText(new Blob(['x']))).rejects.toThrow('ключ Gemini') })
})
