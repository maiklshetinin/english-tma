// «Запрос в API» (24.11.2026): какие объекты уходят по сети из JSON экрана или курса — как их увидит программист.
// Собираются теми же функциями, что и при отправке (liveSetup, sttSetup, evalBody…),
// с подставленными промптами и своими полями из request — показ не расходится с отправкой.
// Вместо ответа ученика, звука и т. п. — метки ‹…›; ключ API не показываем.
import { editorOf } from './editorTools'
import type { Req } from './_core/api'

export type { Req }

export function requests(raw: any): Req[] {
  const out: Req[] = []
  if (!raw || typeof raw !== 'object') return out
  out.push(...(editorOf(raw.kind)?.requests?.(raw) ?? []))          // у типа свои — в <тип>/editor.ts
  return out
}
