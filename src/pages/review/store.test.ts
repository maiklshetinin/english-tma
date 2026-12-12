// «Твой словарь» с сервером: ответы уходят пачкой, неотправленное не затирается загрузкой, чужой словарь не уезжает.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const apiRequest = vi.fn()
const toast = vi.hoisted(() => vi.fn())
vi.mock('../../composables/useToast', () => ({ showToast: toast }))
vi.mock('../../firebase', () => ({ isDemo: false, API: 'https://api', fb: 'key', apiRequest: (...a: unknown[]) => apiRequest(...a) }))
const ok = (body: unknown) => Promise.resolve({ ok: true, status: 200, json: async () => body } as Response)
const choice = { id: 's1', kind: 'choice', opts: [{ w: 'no problem', t: 'без проблем' }, { w: 'go ahead' }], ans: 0 } as any

describe('pages/review/store', () => {
  beforeEach(() => { vi.resetModules(); localStorage.clear(); apiRequest.mockReset(); vi.useFakeTimers() })

  it('ответ → через пару секунд POST /review только с изменённой записью', async () => {
    apiRequest.mockImplementation(() => ok({ items: {} }))
    const { recordStep, review } = await import('./store')
    recordStep(choice, { ok: true })
    expect(review.items['no problem'].f?.n).toBe(1)
    await vi.advanceTimersByTimeAsync(2500)
    const post = apiRequest.mock.calls.find((c) => c[0] === '/review' && c[1]?.method === 'POST')
    expect(Object.keys(JSON.parse(post![1].body).items)).toEqual(['no problem', 'skill:listening'])
  })

  it('загрузка с сервера: серверное + ещё не отправленное (оно новее)', async () => {
    apiRequest.mockImplementation((p: string, o?: RequestInit) => (o?.method === 'POST' ? new Promise(() => {}) : ok({ items: { hello: { key: 'hello', kind: 'word', text: 'Hello', tr: '', s: 50, due: 0, seen: 0, ok: 2, bad: 0, hist: [] } } })))
    const { recordStep, syncReview, review } = await import('./store')
    localStorage.setItem('tma.review.owner.v1', JSON.stringify('1'))
    recordStep(choice, { ok: false })
    await syncReview(1)
    expect(Object.keys(review.items).sort()).toEqual(['hello', 'no problem', 'skill:listening'])
    expect(review.sync).toBe('synced')
  })

  it('в браузере был другой пользователь — его словарь не отправляем', async () => {
    localStorage.setItem('tma.review.owner.v1', JSON.stringify('2'))
    localStorage.setItem('tma.review.v1', JSON.stringify({ x: { key: 'x', kind: 'word', text: 'x', tr: '', s: 20, due: 0, seen: 0, ok: 0, bad: 0, hist: [] } }))
    localStorage.setItem('tma.review.pending.v1', JSON.stringify(['x']))
    apiRequest.mockImplementation(() => ok({ items: {} }))
    const { syncReview, review } = await import('./store')
    await syncReview(1)
    await vi.advanceTimersByTimeAsync(3000)
    expect(review.items).toEqual({})
    expect(apiRequest.mock.calls.some((c) => c[1]?.method === 'POST')).toBe(false)
  })

  it('первый раз с сервером — словарь из браузера переезжает в базу', async () => {
    localStorage.setItem('tma.review.v1', JSON.stringify({ x: { key: 'x', kind: 'word', text: 'x', tr: '', s: 20, due: 0, seen: 0, ok: 0, bad: 0, hist: [] } }))
    apiRequest.mockImplementation(() => ok({ items: {} }))
    const { syncReview, review } = await import('./store')
    await syncReview(1)
    await vi.advanceTimersByTimeAsync(100)
    expect(review.items.x).toBeTruthy()
    const post = apiRequest.mock.calls.find((c) => c[1]?.method === 'POST')
    expect(Object.keys(JSON.parse(post![1].body).items)).toEqual(['x'])
  })

  it('«Очистить»: сначала дожидается отправки в пути, потом сброс на сервере — слова не возвращаются', async () => {
    const order: string[] = []
    let release!: () => void
    apiRequest.mockImplementation((p: string, o?: RequestInit) => {
      if (p === '/review' && o?.method === 'POST') { order.push('save'); return new Promise((r) => { release = () => r({ ok: true, status: 200, json: async () => ({}) } as Response) }) }
      if (p === '/review/reset') { order.push('reset'); return ok({ ok: true }) }
      return ok({ items: {} })
    })
    const { recordStep, resetReview, review } = await import('./store')
    recordStep(choice, { ok: true })
    await vi.advanceTimersByTimeAsync(2500)                    // отправка ушла и висит
    const done = resetReview()
    await vi.advanceTimersByTimeAsync(10)
    expect(order).toEqual(['save'])                            // сброс ждёт
    release(); expect(await done).toBe(true)
    expect(order).toEqual(['save', 'reset']); expect(review.items).toEqual({})
  })
  it('словарь, прочитанный меньше минуты назад, заново не читается (Review и курс подряд); force и время — читают', async () => {
    apiRequest.mockImplementation(() => ok({ items: {} }))
    const { syncReview } = await import('./store')
    const gets = () => apiRequest.mock.calls.filter((c) => c[0] === '/review' && !c[1]?.method).length
    await syncReview(1); await syncReview(1)
    expect(gets()).toBe(1)
    await syncReview(1, { force: true }); expect(gets()).toBe(2)
    await vi.advanceTimersByTimeAsync(61_000)
    await syncReview(1); expect(gets()).toBe(3)
  })
})

describe('pages/review/store — правка слова и звук', () => {
  beforeEach(() => { vi.resetModules(); localStorage.clear(); apiRequest.mockReset(); vi.useFakeTimers() })
  const mine = 'https://api/media/f/t/tg_1/d/words/a1.wav', fromCourse = 't/tg_1/c/k1/v.mp3'
  const seed = async (audio: string) => {
    apiRequest.mockImplementation(() => ok({ items: {} }))
    const st = await import('./store')
    st.review.items.cat = { key: 'cat', kind: 'word', text: 'kot', tr: 'кошка', audio, s: 0, due: 0, seen: 0, ok: 0, bad: 0, hist: [] } as any
    return st
  }
  const deletes = () => apiRequest.mock.calls.filter((c) => c[0] === '/media/delete').map((c) => JSON.parse(c[1].body).key)

  it('editWord: текст и перевод меняются, ключ остаётся, запись уходит на сервер', async () => {
    const { editWord, review } = await seed('')
    expect(editWord('cat', { text: ' kota ', tr: 'кошку' })).toBe(true)
    expect(review.items.cat).toMatchObject({ key: 'cat', text: 'kota', tr: 'кошку' })
    await vi.advanceTimersByTimeAsync(1000)
    const post = apiRequest.mock.calls.find((c) => c[0] === '/review' && c[1]?.method === 'POST')
    expect(JSON.parse(post![1].body).items.cat.text).toBe('kota')
  })
  it('замена звука удаляет старый файл (наш), звук из курса не трогает', async () => {
    const a = await seed(mine)
    a.editWord('cat', { audio: 'https://api/media/f/t/tg_1/d/words/b2.wav' })
    expect(deletes()).toEqual(['t/tg_1/d/words/a1.wav'])
    apiRequest.mockClear()
    const b = await seed(fromCourse)
    b.editWord('cat', { audio: '' })
    expect(deletes()).toEqual([])
  })
  it('удаление слова из словаря — после ответа сервера удаляется и его звук', async () => {
    const { removeReview } = await seed(mine)
    apiRequest.mockImplementation(() => ok({ count: 0 }))
    expect(await removeReview(['cat'])).toBe(true)
    expect(deletes()).toEqual(['t/tg_1/d/words/a1.wav'])
  })
  it('сервер отказал — звук остаётся', async () => {
    const { removeReview } = await seed(mine)
    apiRequest.mockImplementation(() => Promise.resolve({ ok: false, status: 500 } as Response))
    expect(await removeReview(['cat'])).toBe(false)
    expect(deletes()).toEqual([])
  })
  it('после удаления файла — тост «Звук удалён»; не удалился — тост с ошибкой', async () => {
    toast.mockClear()
    const a = await seed(mine)
    a.editWord('cat', { audio: '' })
    await vi.advanceTimersByTimeAsync(0)
    expect(toast).toHaveBeenCalledWith('Звук удалён')
    toast.mockClear(); apiRequest.mockClear()
    const b = await seed(mine)
    apiRequest.mockImplementation((u: string) => (u === '/media/delete' ? Promise.resolve({ ok: false, status: 500 } as Response) : ok({ items: {} })))
    b.editWord('cat', { audio: '' })
    await vi.advanceTimersByTimeAsync(0)
    expect(toast).toHaveBeenCalledWith(expect.stringContaining('не удалился'), null, 'bad')
    expect(toast).not.toHaveBeenCalledWith('Звук удалён')
  })
  it('«Очистить» удаляет звук всех слов', async () => {
    const { resetReview } = await seed(mine)
    apiRequest.mockImplementation(() => ok({ ok: true }))
    expect(await resetReview()).toBe(true)
    expect(deletes()).toEqual(['t/tg_1/d/words/a1.wav'])
  })
})
