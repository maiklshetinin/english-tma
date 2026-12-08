// Навигация: где сейчас пользователь, хранится в адресе (#/students/42), поэтому обновление страницы не бросает на главную,
// а «Назад» в браузере и системная кнопка Telegram работают как положено.
//  • Режим hash: GitHub Pages не умеет отдавать index.html на любой путь, а с # обновление страницы безопасно.
//  • Telegram открывает приложение с данными запуска в hash (#tgWebAppData=…): они не совпадают ни с одним маршрутом и
//    уходят на «посадочный» маршрут (landing) → первая вкладка роли. Сами данные SDK Telegram уже прочитал и сохранил.
//  • Вкладки и права: у каждого маршрута есть meta.tab (подсветка в нижней панели) и meta.roles (кому можно); чужие маршруты
//    ведут на первую вкладку роли — это проверяет и сам роутер, и App.vue (когда роль становится известна после входа или меняется демо-переключателем).
import { createRouter, createWebHashHistory } from 'vue-router'
import type { RouteMeta, RouteRecordRaw, Router, RouterHistory } from 'vue-router'
import { defineComponent, h } from 'vue'
import type { Component } from 'vue'
import type { Role } from '../server/types'
import { TABS } from './store/app'
import { useAuthStore } from './stores/auth'
import StudentPath from './pages/courses/StudentPath.vue'
import StudentCards from './pages/words/StudentCards.vue'
import StudentProfile from './pages/profile/StudentProfile.vue'
import Schedule from './pages/lessons/Schedule.vue'
import TeacherHome from './pages/main/TeacherHome.vue'
import TeacherProfile from './pages/profile/TeacherProfile.vue'
import TeacherPath from './pages/courses/TeacherPath.vue'
import TeacherStudents from './pages/students/TeacherStudents.vue'
import TeacherWords from './pages/words/TeacherWords.vue'

declare module 'vue-router' {
  interface RouteMeta {
    tab?: string          // какая вкладка нижней панели подсвечена
    roles?: Role[]        // кому доступен маршрут (нет — всем)
    landing?: boolean     // «посадочный»: адрес пустой или не наш — сразу уходим на первую вкладку роли
  }
}

/** Один адрес, два экрана: что показать, решает роль (так «Путь» и «Профиль» есть и у преподавателя, и у ученика). */
const byRole = (views: Record<Role, Component>): Component => defineComponent({
  name: 'RoleView',
  setup() { const auth = useAuthStore(); return () => h(views[auth.role]) },
})
const Blank = defineComponent({ name: 'Blank', render: () => null })

// Имя маршрута = id вкладки из TABS. Необязательный :id — открытая карточка ученика (на «Главной» и в «Учениках»).
export const routes: RouteRecordRaw[] = [
  { path: '/home/:id?', name: 'home', component: TeacherHome, meta: { tab: 'home', roles: ['teacher'] } },
  { path: '/path', name: 'path', component: byRole({ teacher: TeacherPath, student: StudentPath }), meta: { tab: 'path' } },
  { path: '/students/:id?', name: 'students', component: TeacherStudents, meta: { tab: 'students', roles: ['teacher'] } },
  { path: '/courses', name: 'courses', component: () => import('./pages/course-editor/CourseEditor.vue'), meta: { tab: 'courses', roles: ['teacher'] } },      // ЭСКИЗ: редактор курсов (холст), грузится лениво
  { path: '/cards-studio', name: 'cards-studio', component: () => import('./pages/words/CardStudio.vue'), meta: { tab: 'words', roles: ['teacher'] } },      // ЭСКИЗ: редактор карточек
  { path: '/info', name: 'info', component: () => import('./pages/info/TeacherInfo.vue'), meta: { tab: 'info', roles: ['teacher'] } },      // доходы по месяцам (грузится лениво)
  { path: '/review', name: 'review', component: () => import('./pages/review/ReviewView.vue'), meta: { tab: 'review' } },      // Review: словарь ученика (слова и фразы уроков и их сила)
  { path: '/review/algo', name: 'review-algo', component: () => import('./pages/review/AlgoSettings.vue'), meta: { tab: 'review' } },      // «Алгоритм повторений»: настройки FSRS (меняет преподаватель), описание и история
  { path: '/words', name: 'words', component: TeacherWords, meta: { tab: 'words', roles: ['teacher'] } },
  { path: '/cards', name: 'cards', component: StudentCards, meta: { tab: 'cards', roles: ['student'] } },
  { path: '/lessons', name: 'lessons', component: Schedule, meta: { tab: 'lessons', roles: ['student'] } },
  { path: '/profile/course-sandbox', name: 'course-sandbox', redirect: { name: 'course-how' } },      // 18.11.2026: песочница и «Как работает курс» — одна страница
  { path: '/profile/course-how', name: 'course-how', component: () => import('./pages/profile/CourseSandbox.vue'), meta: { tab: 'profile', roles: ['teacher'] } },      // «Как работает курс»: живая схема — Review, «Повторение», чекпоинт
  { path: '/profile', name: 'profile', component: byRole({ teacher: TeacherProfile, student: StudentProfile }), meta: { tab: 'profile' } },
  { path: '/:pathMatch(.*)*', name: 'landing', component: Blank, meta: { landing: true } },      // «/» и любой чужой адрес
]

/** Первая вкладка роли — куда попадает пользователь после входа и при смене режима. */
export const homeOf = (role: Role) => ({ name: TABS[role][0].id })

/** Если маршрут этой роли не положен (или это «посадочный») — куда её отправить; иначе null. */
export const redirectFor = (to: { meta: RouteMeta }, role: Role) =>
  to.meta.landing || (to.meta.roles && !to.meta.roles.includes(role)) ? homeOf(role) : null

/** «Назад» из карточки ученика: на шаг назад по истории, а если пришли сразу на эту страницу (обновление, ссылка) — к списку. */
export function goUp(router: Router) {
  const route = router.currentRoute.value
  if (router.options.history.state.back) router.back()
  else router.replace({ name: route.name as string })
}

export function createAppRouter(history: RouterHistory = createWebHashHistory(import.meta.env.BASE_URL)): Router {
  const router = createRouter({ history, routes })
  router.beforeEach((to) => {
    const auth = useAuthStore()
    // Пока вход не закончился, роль неизвестна: пропускаем, а App.vue перепроверит, когда она появится
    return auth.status === 'ready' ? (redirectFor(to, auth.role) ?? true) : true
  })
  // 21.11.2026: после выкладки новой версии в открытом приложении (Telegram) старая страница просит куски кода, которых на сайте
  // уже нет, — вкладки, что грузятся отдельно (Review, Инфо, Курсы-редактор), молча не открывались. Такая ошибка — перезагрузить
  // страницу сразу на нужной вкладке (один раз на адрес, чтобы не крутиться, если сайт правда недоступен)
  const CHUNK = /dynamically imported module|Importing a module script failed|Loading chunk|ChunkLoadError|Unable to preload/i
  router.onError((err, to) => {
    if (!CHUNK.test(String((err as Error)?.message ?? err))) return
    try { if (sessionStorage.getItem('tma.chunkReload') === to.fullPath) return; sessionStorage.setItem('tma.chunkReload', to.fullPath) } catch { /* приватный режим */ }
    window.history.replaceState(window.history.state, '', router.resolve(to).href)          // адрес — уже нужной вкладки (#/review)
    location.reload()
  })
  router.afterEach(() => { try { sessionStorage.removeItem('tma.chunkReload') } catch { /* приватный режим */ } })
  return router
}
