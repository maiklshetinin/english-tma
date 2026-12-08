<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { BOT_USERNAME } from './firebase'
import TelegramLogin from './components/TelegramLogin.vue'
import BottomNav from './components/BottomNav.vue'
import Toast from './components/Toast.vue'
import AppDialog from './components/AppDialog.vue'
import DragGhost from './components/DragGhost.vue'
import WakeUp from './components/WakeUp.vue'
import PresenceBar from './components/PresenceBar.vue'
import GlobalCursors from './components/GlobalCursors.vue'
import ScreenNotes from './components/ScreenNotes.vue'
import BlockGate from './components/BlockGate.vue'
import UpdateBanner from './components/UpdateBanner.vue'
import DevTools from './components/DevTools.vue'
import './composables/useUpdate'      // «Обновить у всех» от разработчика
import { useTabBadge } from './composables/useTabBadge'
import { startLive, stopLive, setWhere, onLive, liveSend } from './composables/useLive'
import { active, onActive, idleFor } from './composables/useActive'
import { initActivity, activityTab } from './composables/useActivity'
import { startVisits } from './composables/useVisits'
import { isDemo } from './firebase'
import { useStudentsStore } from './pages/students/stores/students'
import { CHANGED, inLesson, loadNeeds, refresh, screenNeeds, setCurrent, startRefresh, stopRefresh, unread } from './stores/screens'
import { redirectFor, goUp } from './router'
import { useBackButton } from './composables/useBackButton'
import { useAuthStore } from './stores/auth'
const auth = useAuthStore()
useTabBadge()      // новые сообщения чата — в названии и на значке вкладки
// «Человек здесь» — серверу раз в минуту, только пока правда за приложением (вкладка на экране, за минуту было движение / нажатие):
// так разработчик видит в чате, заходил ли коллега после его сообщения (live.ts → activity). Открытая и забытая вкладка не считается
setInterval(() => { if (auth.isTeacher && document.visibilityState === 'visible' && idleFor() < 60_000) liveSend({ t: 'act' }) }, 60_000)
onActive(() => { if (auth.isTeacher) liveSend({ t: 'act' }) })

const router = useRouter(), route = useRoute()
// Роль становится известна только после входа: если адрес (закладка, обновление) не для этой роли — на первую вкладку роли
const booted = ref(false)      // вход закончен и демо-роль из адреса применена: до этого роль «временная» и адрес трогать нельзя
watch(() => [booted.value, auth.status, auth.role, route.fullPath], () => {
  if (!booted.value || auth.status !== 'ready') return
  const to = redirectFor(route, auth.role)
  if (to) router.replace(to)
}, { immediate: true })
// Открыта карточка ученика → в шапке Telegram появляется системная «Назад»
useBackButton(computed(() => auth.status === 'ready' && !!route.params.id), () => goUp(router))
// В демо-режиме роль можно задать в URL: ?demo&role=teacher (переключатель — в «Профиле»)
// Вместе в реальном времени (только преподаватели): кто где сейчас и «коллега поменял данные — перезагрузить»
watch(() => auth.status === 'ready' && auth.isTeacher, (on) => (on ? startLive() : stopLive()), { immediate: true })
watch(() => route.meta.tab, (t) => { if (t !== 'courses') setWhere(String(t || '')) }, { immediate: true })      // в редакторе он сам скажет, какой курс
// Учёт активности (useActivity.js) — если разработчик включил его для этой роли: заходы, время по вкладкам, лента
watch(() => auth.status === 'ready', (ok) => { if (ok && !isDemo) startVisits() }, { immediate: true })          // лог заходов — всегда (useVisits.js)
watch(() => auth.status === 'ready', (ok) => { if (ok && !isDemo) initActivity(auth.isTeacher ? 'teacher' : 'student', () => String(route.meta.tab || '')) }, { immediate: true })
watch(() => route.meta.tab, () => activityTab())
// Данные читаются по экрану, а не при входе (stores/screens.ts): что нужно открытой вкладке — читается при входе на неё (и один раз, пока свежее),
// внутри открытого урока (#/path?l=…) — ничего лишнего. Первый вход на вкладку ждёт данные (заставка), повторный — открывается сразу.
const gate = ref(false)
let gateSeq = 0
const screen = computed(() => [auth.role, route.name, route.meta.tab, route.params.id ? 'card' : ''].join('|'))      // «вкладка» (карточка ученика — отдельный экран)
function loadScreen(tabChanged) {
  if (!booted.value || auth.status !== 'ready') return
  const needs = screenNeeds(route, auth.role)
  setCurrent(needs)
  const p = loadNeeds(needs)
  if (!tabChanged) return                  // закрыли урок — вкладка под ним дочитывается фоном, без заставки (иначе курс пересоберётся)
  const my = ++gateSeq
  gate.value = unread(needs).length > 0
  if (gate.value) p.finally(() => { if (my === gateSeq) gate.value = false })
}
watch(() => [booted.value, auth.status, screen.value], () => loadScreen(true), { immediate: true })
watch(() => inLesson(route), () => loadScreen(false))
watch(() => auth.status === 'ready', (ok) => (ok ? startRefresh() : stopRefresh()), { immediate: true })      // вернулся в приложение → заново то, что нужно экрану
const pending = new Map(), later = new Set()
const reload = (what) => { clearTimeout(pending.get(what)); pending.set(what, setTimeout(() => refresh(CHANGED[what]), 1500)) }
onLive('changed', ({ what }) => {          // несколько правок подряд — одна перезагрузка; если никого нет за экраном — когда вернётся
  if (!CHANGED[what]) return
  if (active.value) reload(what); else later.add(what)
})
onActive(() => { for (const w of later) reload(w); later.clear() })
// «В сети» учеников — по живому соединению (сервер рассылает отметки), без перечитывания списка учеников из базы
const seen = (id, at) => { const s = useStudentsStore().byId(id); if (s && at > (s.lastSeenAt ?? 0)) s.lastSeenAt = at }
onLive('seen', ({ id, at }) => seen(id, at))
onLive('hello', ({ seen: m }) => { for (const [id, at] of Object.entries(m ?? {})) seen(id, at) })
const demo = import.meta.env.DEV || new URLSearchParams(location.search).has('demo')
onMounted(() => auth.authenticate().then(async () => {
  const r = new URLSearchParams(location.search).get('role')
  if (!(demo && (r === 'teacher' || r === 'student'))) return
  if (r === 'student' && auth.status === 'ready') await loadNeeds(['students'])      // у преподавателя список учеников теперь читается по экрану: режиму «ученик» нужно, чьими глазами смотреть
  auth.setRole(r)
}).finally(() => { booted.value = true }))
</script>

<template>
  <WakeUp v-if="auth.status === 'loading'" />
  <div v-else-if="auth.status === 'login'" class="splash card">
    <h3>Вход</h3><p class="hint">Войдите через Telegram. Ученикам сначала нужна ссылка-приглашение от преподавателя: открыв её в Telegram, вы попадёте в приложение, и дальше можно входить здесь.</p>
    <TelegramLogin v-if="BOT_USERNAME" />
  </div>
  <div v-else-if="auth.status === 'error'" class="splash card">
    <h3>Не удалось войти</h3><p class="hint">{{ auth.error }}</p><button class="btn" @click="auth.authenticate()">Повторить</button>
  </div>
  <template v-else>
    <div class="shell">
      <!-- вверху справа: кнопка темы (у всех; в редакторе курсов — своя панель) и кто сейчас здесь (преподаватель) -->
      <PresenceBar v-if="route.name !== 'courses'" :presence="auth.isTeacher" theme />
      <main>
        <div v-if="gate || !booted" class="gate"><div class="spin" aria-label="Загрузка" /></div>
        <RouterView v-else v-slot="{ Component, route: r }"><component :is="Component" :key="auth.role + r.meta.tab" /></RouterView>
      </main>
    </div>
    <BottomNav /><Toast /><DragGhost /><GlobalCursors v-if="auth.isTeacher && route.name !== 'courses'" /><ScreenNotes v-if="auth.isTeacher && route.name !== 'courses'" />
  </template>
  <AppDialog />
  <UpdateBanner />
  <DevTools v-if="auth.isDev" />      <!-- панель разработчика, как DevTools в Chrome: жучок в углу или Ctrl + ` -->
  <BlockGate v-if="auth.isTeacher" />      <!-- блокирующее сообщение разработчика: экран закрыт, пока не ответишь -->
</template>

<style>
.shell { padding-top: calc(var(--tg-safe-area-inset-top, 0px) + var(--tg-content-safe-area-inset-top, 0px)) }
.splash { min-height: 60vh; display: grid; place-content: center; justify-items: center; gap: 12px; max-width: 360px; margin: 20vh auto 0; text-align: center }
.gate { min-height: 50vh; display: grid; place-content: center }
.spin { width: 40px; height: 40px; border-radius: 50%; border: 5px solid var(--border); border-top-color: var(--green); animation: r .8s linear infinite }
@keyframes r { to { transform: rotate(360deg) } }
@media (min-width: 1024px) { .shell { padding-left: 124px } .page { padding-bottom: 40px } }
</style>
