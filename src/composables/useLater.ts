// «Повторю позже»: что ученик отложил из «Повторить сейчас». Лежит в кармашке, пока сам не откроет или не вернёт.
// Это только порядок на экране: память (FSRS) не меняется. Хранится в этом браузере, у каждого курса своё.
import { ref, watch, type Ref } from 'vue'

const KEY = (id: string) => 'tma.later.' + id

export function useLater(courseId: Ref<string | null | undefined>) {
  const map = ref<Record<string, string>>({})          // ключ отложенного → номер экрана, которым оно открывается
  const read = (id?: string | null) => { try { return id ? JSON.parse(localStorage.getItem(KEY(id)) ?? '{}') ?? {} : {} } catch { return {} } }
  watch(courseId, (id) => { map.value = read(id) }, { immediate: true })
  const write = (next: Record<string, string>) => {
    map.value = next
    try { if (courseId.value) localStorage.setItem(KEY(courseId.value), JSON.stringify(next)) } catch { /* приватный режим */ }
  }
  return {
    has: (key: string) => key in map.value,
    park(key: string, stepId: string) { write({ ...map.value, [key]: stepId }) },
    unpark(key: string) { const next = { ...map.value }; delete next[key]; write(next) },
    /** Ответили — из кармашка долой: в следующий срок это снова обычное повторение */
    answered(stepId: string, words: string[]) {
      const left = Object.entries(map.value).filter(([k, id]) => id !== stepId && !words.some((w) => k === 'w:' + w))
      if (left.length !== Object.keys(map.value).length) write(Object.fromEntries(left))
    },
  }
}
