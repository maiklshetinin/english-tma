// Настройки упражнений курса (21.11.2026): «{ }» на плитке меню Exercise — промпты и настройки этого упражнения для всего курса.
// Экран хранит только свои отличия, поэтому настройки курса сразу действуют на все его экраны этого упражнения, где поле не меняли
// вручную, и на новые. Порядок: умолчания в коде (их видно в JSON) ← настройки курса ← свои поля экрана. Других текстов нет.
// Ключ — id шаблона (src/utils/lesson.ts TEMPLATES): все плитки типов с `ai` в def.ts (сейчас «Ответ по смыслу» — kp, «Разговор» и «Рация с персонажем»: talk / en_talk / es_talk, talkptt / …)
import { reactive } from 'vue'
import { DEFS } from './defs'

/** id плиток, у которых есть общие настройки курса. Список считается по описаниям (def.ts) при вызове, а не при загрузке: defs.ts и presets.ts зависят друг от друга по кругу (defaults.ts → presets.ts) */
export const presetTpls = (): string[] => DEFS.filter((d) => d.ai).flatMap((d) => d.templates.map((t) => t.id))
export type PresetTpl = string
export type Presets = Record<string, Record<string, unknown>>

/** настройки упражнений открытого курса (редактор или просмотр курса ставят их при загрузке) */
export const presets = reactive<Presets>({})
// Пресеты (24.11.2026): у типа может быть несколько вариантов настроек — ключ «talkptt-1», «talkptt-2»… (номер 1–99).
// Вариант хранит только свои отличия от базового (talkptt) и имя (name); экран с полем pv: 2 берёт базовый, поверх — talkptt-2.
// Варианта нет (удалили) — экран тихо берёт базовый. В JSON урока — «"type": "pl-talkptt-2"» (utils/lesson.ts → fromType)
const keyRe = () => new RegExp('^(' + presetTpls().join('|') + ')(?:-([1-9]\\d?))?$')
/** «talkptt-2» → { base: talkptt, n: 2 }; не пресет — null */
export function splitKey(k: string): { base: PresetTpl; n: number } | null { const m = keyRe().exec(String(k)); return m ? { base: m[1] as PresetTpl, n: m[2] ? +m[2] : 0 } : null }
export const presetKey = (base: string, n?: number) => (n ? `${base}-${n}` : base)
/** ключи по ID плиток: прежние имена → нынешние (def.ai.legacyKey); менять нечего — тот же объект. Есть и новое имя, и старое — главнее новое */
export function renameKeys<T>(all: T): T {
  if (!all || typeof all !== 'object') return all
  const now = (k: string) => DEFS.reduce((a, d) => d.ai?.legacyKey?.(a) ?? a, k)
  const list = Object.entries(all as object)
  if (list.every(([k]) => now(k) === k)) return all
  return Object.fromEntries(list.filter(([k]) => now(k) === k || !(now(k) in (all as object))).map(([k, v]) => [now(k), v])) as T
}
export function setPresets(p: unknown) {
  for (const k of Object.keys(presets)) delete (presets as any)[k]
  if (!p || typeof p !== 'object') return
  for (const [k, v] of Object.entries(renameKeys(p) as object)) { if (splitKey(k) && v && typeof v === 'object') (presets as any)[k] = { ...v } }
}
/** настройки типа для экрана: базовые, поверх — пресет pv (без имени) */
export function presetFor(tpl: string, pv?: unknown): Record<string, unknown> {
  const base = (presets as any)[tpl] ?? {}, n = Number(pv)
  if (!(Number.isInteger(n) && n > 0)) return base
  const { name: _n, ...v } = (presets as any)[`${tpl}-${n}`] ?? {}
  return { ...base, ...v }
}
/** пресеты типа из настроек курса: [{ n, name, fields }] по номеру */
export function variantsOf(all: Record<string, any> | undefined, tpl: string): { n: number; name: string; fields: Record<string, unknown> }[] {
  return Object.entries(all ?? {}).map(([k, v]) => ({ s: splitKey(k), v })).filter((x) => x.s && x.s.base === tpl && x.s.n > 0)
    .map(({ s, v }) => { const { name, ...fields } = (v ?? {}) as any; return { n: s!.n, name: typeof name === 'string' && name.trim() ? name : `Пресет ${s!.n}`, fields } })
    .sort((a, b) => a.n - b.n)
}
