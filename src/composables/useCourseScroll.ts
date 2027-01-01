// Где ученик остановил прокрутку ленты курса — там курс и откроется в следующий раз (у каждого курса своё место).
// Храним урок у верхнего края и его отступ, а не только пиксели: если выше что-то добавили или убрали, место не съедет.
import { onMounted, onUnmounted, type Ref } from 'vue'

const KEY = (id: string) => 'tma.courseScroll.' + id
interface Pos { t: string; d: number; y: number }          // урок, его отступ от верха окна, прокрутка окна

export function useCourseScroll(root: Ref<HTMLElement | null>) {
  let id = '', frame = 0          // id — курс, чью прокрутку сейчас запоминаем; пусто — не запоминаем (курс грузится, чужой путь)
  const rows = () => [...(root.value?.querySelectorAll<HTMLElement>('.vrow[data-tid]') ?? [])]

  function save() {
    frame = 0
    if (!id || document.documentElement.style.overflow === 'hidden') return          // урок открыт во весь экран — лента под ним не считается
    const row = rows().find((r) => r.getBoundingClientRect().bottom > 0); if (!row) return
    const pos: Pos = { t: row.dataset.tid!, d: Math.round(row.getBoundingClientRect().top), y: Math.round(window.scrollY) }
    try { localStorage.setItem(KEY(id), JSON.stringify(pos)) } catch { /* приватный режим */ }
  }
  const onScroll = () => { if (!frame) frame = requestAnimationFrame(save) }
  onMounted(() => addEventListener('scroll', onScroll, { passive: true }))
  onUnmounted(() => { removeEventListener('scroll', onScroll); cancelAnimationFrame(frame); id = '' })

  return {
    /** Курс меняется или грузится заново — пока не встали на место, не запоминаем */
    pause() { id = '' },
    /** Лента курса нарисована: встать, где были, и дальше запоминать. first — куда встать, если курс тут ещё не прокручивали */
    resume(courseId: string, first?: string) {
      let pos: Pos | null = null
      try { pos = JSON.parse(localStorage.getItem(KEY(courseId)) ?? 'null') } catch { /* приватный режим или мусор */ }
      requestAnimationFrame(() => {          // после раскладки — иначе высота рядов выше ещё не известна
        const row = rows().find((r) => r.dataset.tid === (pos ? pos.t : first))
        if (pos && row) window.scrollBy(0, row.getBoundingClientRect().top - pos.d)
        else if (pos) window.scrollTo(0, pos.y)
        else row?.scrollIntoView?.({ block: 'center', behavior: 'auto' })
        id = courseId
      })
    },
  }
}
