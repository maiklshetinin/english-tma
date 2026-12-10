// «Как собирается» (21.11.2026): что именно уйдёт в модели из JSON экрана — по форме упражнения (ответ по смыслу, разговор, рация). Те же функции, что и при проверке (kpCfg, fill, talkCfg, talkSystem), — показ не расходится с отправкой.
// Вместо ответа ученика и т. п. — метки ‹…›. warn — чего не хватает, чтобы работало как задумано.
import { defOf } from './defs'
import { editorOf } from './editorTools'

export interface Part { to: string; text: string }

/** own — какие настройки у экрана свои (исключения); остальные — общие упражнения курса (плитка меню) или умолчания кода */
export function assemble(raw: any): { parts: Part[]; warn: string[]; own: string[] } {
  const parts: Part[] = [], warn: string[] = []
  if (!raw || typeof raw !== 'object') return { parts, warn, own: [] }
  const keys = Object.keys(defOf(raw.kind)?.ai?.cfg(raw) ?? {})
  const own = keys.filter((k) => raw[k] !== undefined)
  const r = editorOf(raw.kind)?.assemble?.(raw)          // у типа свой разбор — в <тип>/editor.ts
  if (r) { parts.push(...r.parts); warn.push(...r.warn) }
  return { parts, warn, own }
}
