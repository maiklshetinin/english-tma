// Новые сообщения чата — на вкладке браузера (17.11.2026): «(3) Tutor TMA» и красный кружок с числом на значке вкладки.
// Блокирующее сообщение разработчика — «🔒 Нужно ответить · Tutor TMA». Нет новых — как было.
import { watch } from 'vue'
import { unreadCount, pendingBlocks } from './useNotes'

let base = '', icons = [], orig = [], img = null
const icoLinks = () => [...document.querySelectorAll('link[rel~="icon"]')]

// 3.12.2026: в dev-режиме (npm run dev) на значке вкладки всегда — фиолетовая плашка «</>» справа внизу: сразу видно, где локалка, а где боевой сайт.
// Красный кружок с числом — сверху справа, плашка — снизу: не перекрываются. В боевой сборке плашки нет.
const DEV = !!import.meta.env?.DEV

function badgeIcon(n) {
  if (!icons.length) {
    icons = icoLinks()
    if (!icons.length && DEV) { const l = document.createElement('link'); l.rel = 'icon'; document.head.appendChild(l); icons = [l] }
    orig = icons.map((l) => l.href)
  }
  if (!n && !DEV) { icons.forEach((l, i) => { l.href = orig[i] }); return }
  const draw = () => {
    const c = document.createElement('canvas'); c.width = c.height = 64
    const x = c.getContext('2d')
    if (img?.complete && img.naturalWidth) x.drawImage(img, 0, 0, 64, 64); else { x.fillStyle = '#1cb0f6'; x.beginPath(); x.roundRect(4, 4, 56, 56, 14); x.fill() }
    if (n) {
      x.beginPath(); x.arc(44, 20, 19, 0, Math.PI * 2); x.fillStyle = '#ff4b4b'; x.fill(); x.lineWidth = 4; x.strokeStyle = '#fff'; x.stroke()
      x.fillStyle = '#fff'; x.font = '900 26px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(n > 9 ? '9+' : String(n), 44, 21)
    }
    if (DEV) {
      x.beginPath(); x.roundRect(12, 38, 52, 26, 8); x.fillStyle = '#6d28d9'; x.fill(); x.lineWidth = 3; x.strokeStyle = '#fff'; x.stroke()
      x.fillStyle = '#fff'; x.font = '900 20px ui-monospace, Menlo, Consolas, monospace'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('</>', 38, 52)
    }
    const url = c.toDataURL('image/png'); icons.forEach((l) => { l.type = 'image/png'; l.href = url })
  }
  if (!orig[0]) return draw()
  if (img?.complete && img.naturalWidth) return draw()
  img = new Image(); img.onload = draw; img.onerror = draw; img.src = orig[0]
}

export function useTabBadge() {
  base = document.title || 'Tutor TMA'
  watch([unreadCount, () => pendingBlocks.value.length], ([n, b]) => {
    try {
      document.title = b ? `🔒 Нужно ответить · ${base}` : n ? `(${n}) ${base}` : base
      badgeIcon(b ? Math.max(1, n) : n)
    } catch { /* нет документа (тесты) */ }
  }, { immediate: true })
}
