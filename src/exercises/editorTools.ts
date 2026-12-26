// Инструменты редактора, которые у типа свои (необязательно): <тип>/editor.ts (или <группа>/<тип>/editor.ts) → export default { assemble?, requests? }.
// Подхватываются сами — по имени папки (= kind): регистрировать нигде не нужно, а удалили папку — исчезли и они.
// Здесь, а не в def.ts: им нужны живые модули (utils/speech…, свой live.js у каждого упражнения), а def.ts импортирует lesson.ts и должен оставаться лёгким.
import type { Part } from './assemble'
import type { Req } from './_core/api'

export interface EditorTools {
  assemble?(raw: any): { parts: Part[]; warn: string[] }          // «Как собирается»: что уйдёт в модели из JSON экрана
  requests?(raw: any): Req[]                                      // «Запрос в API»: какие объекты уйдут по сети
}
const FILES = import.meta.glob(['./*/editor.ts', './*/*/editor.ts'], { eager: true }) as Record<string, { default?: EditorTools }>
export const editorOf = (kind: unknown): EditorTools | undefined => Object.entries(FILES).find(([p]) => p.endsWith(`/${String(kind)}/editor.ts`))?.[1].default
