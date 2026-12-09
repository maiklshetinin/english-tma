// JSON настроек упражнения курса («{ }» на плитке меню Exercise, 21.11.2026): показать — действующие общие настройки (код ← курс),
// сохранить — только отличия от умолчаний кода (их и хранит курс, server/courses.ts → presets). Свои поля экрана — вопрос, эталон и
// исключения — остаются у экрана; «Применить ко всем экранам курса» убирает у экранов исключения по этим полям.
import { same } from '../utils/overlay'
import { kpShown, kpDefaults } from './kp/defaults'
import { DEFS, defOf } from './defs'
import { splitKey, presetFor } from './presets'

/** Форма плитки: kind и поля, которыми плитки типа отличаются (рация, язык) — те же `flags`, что кладёт на экран её make(). Нет общих настроек — undefined */
export function presetForm(tpl: string): ({ kind: string } & Record<string, unknown>) | undefined {
  if (tpl === 'kpblurtext5') return { kind: 'kp' }
  for (const d of DEFS) {
    const t = d.ai && d.templates.find((x) => x.id === tpl); if (!t) continue
    const m: any = t.make()
    return { kind: d.kind, ...Object.fromEntries((d.flags ?? []).filter((k) => m[k] !== undefined).map((k) => [k, m[k]])) }
  }
}
/** действующие настройки и умолчания по форме: у kp — свои, у остальных — из описания типа (def.ai) */
const shownOf = (kind: string, form: any) => (kind === 'kp' ? kpShown(form) : defOf(kind)!.ai!.cfg(form))          // form — без kind: настройки не должны получить лишний ключ
const defaultsOf = (kind: string, form: any) => (kind === 'kp' ? kpDefaults(form) : defOf(kind)!.ai!.defaults(form))
// key — тип (talkptt) или его пресет (talkptt-2, 24.11.2026): пресет показывается целиком (базовый + свои отличия), хранит — только отличия от базового
const baseOf = (key: string) => splitKey(key)?.base ?? key
const nOf = (key: string) => splitKey(key)?.n ?? 0
const kindOf = (key: string) => presetForm(baseOf(key))!.kind
const formOnly = (key: string) => { const { kind: _k, ...f } = presetForm(baseOf(key))!; return nOf(key) ? { ...f, pv: nOf(key) } : f }

/** действующие общие настройки упражнения (или его пресета) в курсе — то, что показываем на плитке */
export function presetJson(key: string): Record<string, unknown> {
  const o: Record<string, unknown> = { ...shownOf(kindOf(key), formOnly(key)) }
  delete o.pv
  delete o.lang; delete o.lock; delete o.guard          // язык и замок — из типа, в JSON их нет (24.11.2026)
  return o
}
/** поля настроек упражнения — их же «Применить ко всем экранам» убирает у экранов */
export const presetKeys = (key: string) => Object.keys(presetJson(key))

const eq = same
/** текст JSON → отличия от умолчаний кода (для курса) или ошибка строкой */
export function presetFromJson(tpl: string, text: string): { fields?: Record<string, unknown>; error?: string } {
  let raw: any
  try { raw = JSON.parse(text) } catch { return { error: 'Не JSON — проверьте кавычки, запятые и скобки' } }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { error: 'Нужен объект { … }' }
  const form = formOnly(tpl)
  const { pv: _pv, ...bare } = form as any
  const kind = kindOf(tpl)
  const x: any = defaultsOf(kind, { ...bare, ...raw })
  // пресет: отличия — от действующего базового (код + общие настройки типа), не от кода
  const b = nOf(tpl) ? { ...bare, ...presetFor(baseOf(tpl)) } : bare
  const d: any = defaultsOf(kind, b)
  const o: Record<string, unknown> = {}
  for (const k of presetKeys(tpl)) {
    if (raw[k] === undefined) continue
    if (k === 'temperature' && raw.temperature === null && d.temperature === null) continue
    if (!eq(x[k], d[k])) o[k] = x[k]
  }
  return { fields: o }
}
