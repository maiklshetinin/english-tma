// Когда показывать подсказку на кнопках оценки (components/GradeHint.vue):
//  • мышь — пока курсор на кнопке; клавиатура — пока кнопка в фокусе;
//  • палец — долгое нажатие (кнопка при этом не срабатывает). Где нажатие только выбирает оценку («по смыслу»),
//    подсказка открывается и от обычного касания.
import { shallowRef, watch, onUnmounted, type Ref } from 'vue'

export const HOLD_MS = 450

export function useGradeHint(visible: Ref<boolean>) {
  const at = shallowRef<{ g: 1 | 2 | 3 | 4; el: HTMLElement } | null>(null)
  let timer: ReturnType<typeof setTimeout> | undefined, held = false, touch = false

  const show = (g: 1 | 2 | 3 | 4, e: Event) => { at.value = { g, el: e.currentTarget as HTMLElement } }
  const stop = () => clearTimeout(timer)
  const hide = () => { stop(); at.value = null }
  // касание в стороне закрывает подсказку, открытую пальцем
  const outside = (e: Event) => { if (at.value && !(e.target as Element | null)?.closest?.('.gb')) hide() }
  document.addEventListener('pointerdown', outside, true)
  onUnmounted(() => { stop(); document.removeEventListener('pointerdown', outside, true) })
  watch(visible, (v) => { if (!v) hide() })

  return {
    at, hide,
    enter(g: 1 | 2 | 3 | 4, e: PointerEvent) { if (e.pointerType !== 'touch') show(g, e) },
    leave(e: PointerEvent) { if (e.pointerType !== 'touch') hide() },
    down(g: 1 | 2 | 3 | 4, e: PointerEvent) {
      held = false; touch = e.pointerType === 'touch'; stop()
      if (!touch) return
      const el = e.currentTarget as HTMLElement
      timer = setTimeout(() => { held = true; at.value = { g, el } }, HOLD_MS)
    },
    up: stop,
    focus(g: 1 | 2 | 3 | 4, e: FocusEvent) { if ((e.target as Element).matches(':focus-visible')) show(g, e) },
    /** true — нажатие настоящее, оценку ставим; false — это было долгое нажатие ради подсказки */
    click(g: 1 | 2 | 3 | 4, e: MouseEvent, advances: boolean) {
      const wasHeld = held, wasTouch = touch; held = touch = false
      if (wasHeld) return false
      if (wasTouch && !advances) show(g, e)
      return true
    },
  }
}
