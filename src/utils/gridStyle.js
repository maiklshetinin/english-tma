// Вид таблицы недели (кнопка с решёткой над таблицей, выбор запоминается на устройстве). С 03.11.2026 — без лишнего:
// сетка всегда «клетки» (белые ячейки с тонкой рамкой); можно убрать внешнюю рамку и закрашивать прошедшее время;
// урок — серая или голубая капсула; группа — всегда жёлтая. Линии / серые / без линий, плашка / хвостик / стикер и фон в точку убраны.
import { ref } from 'vue'

export const gridStyle = ref('cells')

// Внешняя рамка таблицы недели (обводка карточки): можно убрать — останется только сетка
const FRAME = 'tma.gridFrame'
export const gridFrame = ref((() => { try { return localStorage.getItem(FRAME) !== '0' } catch { return true } })())
export function setGridFrame(on) { gridFrame.value = !!on; try { localStorage.setItem(FRAME, on ? '1' : '0') } catch { /* приватный режим */ } }

// Как выглядит будущий урок: капсула — серая или голубая (группа — всегда жёлтая). Старый выбор (плашка / хвостик / стикер) → серая.
export const LESSON_STYLES = [
  { id: 'gray', title: 'Серый', sub: 'капсула' },
  { id: 'blue', title: 'Голубой', sub: 'капсула' },
]
const LS = 'tma.lessonStyle'
export const lessonStyle = ref((() => { try { return localStorage.getItem(LS) === 'gray' || ['plain', 'tail', 'sticker'].includes(localStorage.getItem(LS)) ? 'gray' : 'blue' } catch { return 'blue' } })())
export function setLessonStyle(id) { lessonStyle.value = id; try { localStorage.setItem(LS, id) } catch { /* приватный режим */ } }

// Значок кнопки подсказок следующей недели (привидение) — выбор в меню «Вид сетки» → «Привидение» (16.11.2026). Рисует components/GhostIcon.vue
export const GHOST_ICONS = [
  { id: 'silhouette', title: 'Силуэт' },
  { id: 'sheet', title: 'Простыня' },
  { id: 'flow', title: 'Струящийся' },
  { id: 'fade', title: 'Тающий' },
]
const GI = 'tma.ghostIcon'
export const ghostIcon = ref((() => { try { const v = localStorage.getItem(GI); return GHOST_ICONS.some(g => g.id === v) ? v : 'silhouette' } catch { return 'silhouette' } })())
export function setGhostIcon(id) { ghostIcon.value = id; try { localStorage.setItem(GI, id) } catch { /* приватный режим */ } }

// Деньги над таблицей (19.11.2026): две плашки (неделя и месяц, как было) или одна плашка в две строки — уже, шапка влезает в строку.
// Выбор в меню «Вид сетки» → «Деньги». Одна плашка — components/WeekMoneyPair.vue
export const MONEY_STYLES = [
  { id: 'two', title: 'Две плашки' },
  { id: 'one', title: 'Одна плашка' },
]
const MS = 'tma.moneyStyle'
export const moneyStyle = ref((() => { try { return localStorage.getItem(MS) === 'one' ? 'one' : 'two' } catch { return 'two' } })())
export function setMoneyStyle(id) { moneyStyle.value = id; try { localStorage.setItem(MS, id) } catch { /* приватный режим */ } }

// Закрашивать прошедшее время: прошлые часы серые, текущий час заполняется по минутам (в реальном времени)
const PAST = 'tma.pastShade'
export const pastShade = ref((() => { try { return localStorage.getItem(PAST) === '1' } catch { return false } })())
export function setPastShade(on) { pastShade.value = !!on; try { localStorage.setItem(PAST, on ? '1' : '0') } catch { /* приватный режим */ } }

// Цена урока под именем в расписании (меню «Вид сетки» → «Урок»). По умолчанию выключена
const LP = 'tma.lessonPrice'
export const lessonPrice = ref((() => { try { return localStorage.getItem(LP) === '1' } catch { return false } })())
export function setLessonPrice(on) { lessonPrice.value = !!on; try { localStorage.setItem(LP, on ? '1' : '0') } catch { /* приватный режим */ } }

// Фон в точку убран: выключаем у тех, у кого он был включён
try { localStorage.removeItem('tma.bgDots'); localStorage.removeItem('tma.gridStyle') } catch { /* приватный режим */ }


// Вид заметки-стикера больше не выбирается (всегда жёлтый листок)
try { localStorage.removeItem('tma.trialStyle') } catch { /* приватный режим */ }
