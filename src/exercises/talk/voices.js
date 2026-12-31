// Голоса Gemini — из Google (GET /v1beta/voices), а не из кода. Кэш на сутки.
// Фильтра по модели у Google нет, поэтому: новые модели берут библиотеку на языке урока + классические,
// старые (2.5, 3.x) и Duplex — только классические. VOICES — запас на случай, если Google не ответил.
import { ref } from 'vue'
import { VOICES } from '../../utils/tts'

const API = 'https://generativelanguage.googleapis.com/v1beta/voices'
const CK = 'tma.talk.voices'
const rd = () => { try { return JSON.parse(localStorage.getItem(CK)) ?? { at: 0, list: [] } } catch { return { at: 0, list: [] } } }
export const catalog = ref(rd().list)

// голос из расширенной библиотеки: имя начинается с локали («pl-pl-…»), у классических — просто имя («Kore»)
export const isLibrary = (id) => /^[a-z]{2,3}-[a-z0-9]{2,3}-/i.test(id)
// библиотеку умеют Gemini Live 1, Gemini 4 и новее
export const hasLibrary = (m) => /^gemini-(live-\d+$|([4-9]|\d{2,})(\.\d+)?-)/.test(m)
export const fitVoice = (m, v) => (!hasLibrary(m) && isLibrary(v) ? 'Kore' : v)

const SEX = { female: 'женский', male: 'мужской' }
let busy = null
export function loadVoices(key, fetcher = fetch) {
  const c = rd()
  if (!key || (c.list.length && Date.now() - c.at < 864e5)) return Promise.resolve()
  return (busy ??= (async () => {
    const list = []
    let page = ''
    do {
      const r = await fetcher(`${API}?type=prebuilt&page_size=1000${page ? '&page_token=' + encodeURIComponent(page) : ''}`, { headers: { 'x-goog-api-key': key } })
      if (!r.ok) throw new Error('voices ' + r.status)
      const j = await r.json()
      for (const v of j.voices ?? []) list.push({ id: v.id, sex: SEX[String(v.gender).toLowerCase()] ?? '', lang: String(v.language_code ?? v.languageCode ?? '').toLowerCase(), about: v.persona ?? v.description ?? '' })
      page = j.next_page_token ?? j.nextPageToken ?? ''
    } while (page)
    if (!list.length) return
    catalog.value = list
    try { localStorage.setItem(CK, JSON.stringify({ at: Date.now(), list })) } catch { /* приватный режим */ }
  })().catch((e) => console.warn(e)).finally(() => { busy = null }))
}

const ru = (id) => VOICES.find((x) => x[0] === id)
export const sexOf = (id) => ru(id)?.[1] ?? catalog.value.find((v) => v.id === id)?.sex ?? ''
const row = (v) => [v.id, v.sex, ru(v.id)?.[2] ?? String(v.about).slice(0, 40)]

/** Группы для выпадающего списка: [{ label, items: [[id, пол, описание]] }] */
export function voiceGroups(model, lang) {
  const all = catalog.value, l = String(lang).toLowerCase()
  const classic = all.filter((v) => !isLibrary(v.id))
  const sets = [['', classic.length ? classic.map(row) : VOICES]]
  if (hasLibrary(model)) sets.unshift([`Новые (${lang}) · `, all.filter((v) => isLibrary(v.id) && v.lang === l).map(row)])
  return sets.flatMap(([head, list]) => [['женский', 'Женские'], ['мужской', 'Мужские'], ['', 'Другие']]
    .map(([sex, name]) => ({ label: head + name, items: list.filter((v) => v[1] === sex) })).filter((g) => g.items.length))
}
