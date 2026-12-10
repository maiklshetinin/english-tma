// Экран на доске редактора рисуется, только когда он в окне (с запасом). Вне окна — пустой блок той же высоты.
// Экран, в котором нажимали или печатали, остаётся живым, чтобы не потерять ответ и ввод.
import { h, mergeProps, defineComponent, getCurrentInstance, ref, onMounted, onUpdated, onBeforeUnmount } from 'vue'
import LessonPlayer from '../courses/components/LessonPlayer.vue'

const MARGIN = '400px'          // запас вокруг окна, чтобы экран успел нарисоваться до появления
const GUESS_H = 560             // высота, пока экран ни разу не рисовали

export default defineComponent({
  name: 'LazyPlayer',
  inheritAttrs: false,
  setup(_, { attrs, slots }) {
    const can = typeof IntersectionObserver !== 'undefined'          // нет наблюдателя — всё живое, как раньше
    const seen = ref(!can), pinned = ref(false)
    const me = getCurrentInstance()
    let io = null, el = null, height = 0

    const pin = () => { pinned.value = true }
    const onSee = (entries) => {
      const e = entries[entries.length - 1]
      if (e.target !== el) return
      if (!e.isIntersecting && el.offsetHeight) height = el.offsetHeight          // offsetHeight не зависит от зума доски
      seen.value = e.isIntersecting
    }
    const watchRoot = () => {          // корень меняется при подмене «пустой блок ↔ экран»
      const next = me.proxy.$el
      if (!io || next === el || !(next instanceof Element)) return
      if (el) io.unobserve(el)
      el = next
      io.observe(el)
    }

    onMounted(() => {
      if (!can) return
      // корень — сама доска: иначе её overflow: hidden обрезает запас
      io = new IntersectionObserver(onSee, { root: me.proxy.$el.closest?.('.board') ?? null, rootMargin: MARGIN })
      watchRoot()
    })
    onUpdated(watchRoot)
    onBeforeUnmount(() => io?.disconnect())

    return () => (seen.value || pinned.value
      ? h(LessonPlayer, mergeProps(attrs, { onPointerdownCapture: pin, onFocusin: pin }), slots)
      : h('div', { class: 'lp-off', style: { flex: 'none', alignSelf: 'stretch', height: (height || GUESS_H) + 'px' } }))
  },
})
