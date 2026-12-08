<script setup>
// Кто сейчас в приложении — кружки вверху, как во Figma / Google Таблицах: у каждого своё фото из Telegram и свой цвет
// (тем же цветом в редакторе курсов — его курсор и выделение). Нажатие — список: кто и где сейчас (вкладка, курс).
// inline — внутри панели редактора курсов; иначе — на компьютере плавает в правом верхнем углу, на телефоне — тонкая строка
// над страницей (и только если в приложении есть кто-то ещё). Без соединения (демо) — не видно.
import { ref, computed, watchEffect } from 'vue'
import { devtools } from '../composables/useNetLog'
import { live, people, WHERE, shared, setSharedCursors, setHidden } from '../composables/useLive'
import AppIcon from './AppIcon.vue'
import ThemeToggle from './ThemeToggle.vue'
import { lg } from '../composables/useLessonGraphs'          // «Графики» урока — круглая кнопка в этом ряду (08.12.2026)
import { notesState, unreadCount, toggleChat } from '../composables/useNotes'
import { useAuthStore } from '../stores/auth'
import { isOldVer, versOf } from '../composables/useUpdate'
const auth = useAuthStore()
const props = defineProps({ inline: Boolean, presence: { type: Boolean, default: true }, theme: Boolean })      // theme — кнопка темы первой (вверху справа)
const has = computed(() => props.presence && live.on && people.value.length > 0)
const open = ref(false)
const shown = computed(() => people.value.slice(-5))                 // больше пяти — «+N»
const more = computed(() => Math.max(0, people.value.length - 5))
const bad = ref({})
const ini = (n) => (n || '?').trim()[0]?.toUpperCase() || '?'
// Заметки на экране: список (новые сверху), нажатие — перейти к месту и открыть; «Новая заметка» — нажать на экран
const chatOn = computed(() => !!(notesState.open || notesState.draft))          // общий чат открыт
// Разработчику: «</>» — панель разработчика (вместо жука в углу, 19.11.2026). Пока кнопка видна — жук не показывается (devtools.tags)
const rootOn = computed(() => has.value || (props.theme && !props.inline))
watchEffect((onCleanup) => { if (auth.isDev && rootOn.value && !props.inline) {          // в панели редактора курсов «</>» нет — там жук в углу
  devtools.tags++; onCleanup(() => { devtools.tags-- }) } })
// Старая версия (20.11.2026): та же логика, что в «Профиле → Версии в приложении» (useUpdate.js) — у кого во вкладке открыта
// сборка не та, что свежая, — оранжевый ↻ на кружке и «старая версия» в списке. Своих запросов нет: версии вкладок сервер и так
// присылает в presence (ver), а свежая — версия на сайте, если её уже узнал «Профиль», иначе — сборка этой вкладки
const verOld = (p) => isOldVer(versOf(live.users, p.uid))
const verTitle = (p) => (verOld(p) ? ' · старая версия, нужно обновить страницу' : '')
const label = (p) => (p.where === 'courses' ? 'в редакторе курсов' : WHERE[p.where] ? `«${WHERE[p.where]}»` : 'в приложении')
</script>
<template>
  <div v-if="has || (theme && !inline)" class="pb" :class="{ inline, solo: people.length < 2, has, lpo: lg.open && !inline }" :style="lg.open && lg.cy != null && !inline ? { '--lpt': (lg.cy - 18) + 'px' } : null">
    <ThemeToggle v-if="theme && !inline" />
    <button v-if="lg.avail && !inline" class="cur gr" :class="{ on: lg.on }" :aria-pressed="lg.on" :title="lg.on ? 'Скрыть графики' : 'Графики Review: куда ушло слово после ответа'" aria-label="Графики" @click="lg.on = !lg.on"><svg viewBox="0 0 24 24"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></svg></button>
    <button v-if="auth.isDev && !has" class="cur tag" :class="{ on: devtools.open }" :aria-pressed="devtools.open" title="Панель разработчика (Ctrl + `)" aria-label="Панель разработчика" @click="devtools.open = !devtools.open">&lt;/&gt;</button>
    <template v-if="has">
    <!-- Разработчику: общие курсоры на всех экранах — вкл/выкл сразу у всех (то же, что переключатель в «Профиле») -->
    <button v-if="auth.isDev && !inline" class="cur" :class="{ on: shared.cursors }" :aria-pressed="shared.cursors"
      :title="shared.cursors ? 'Общие курсоры включены — нажмите, чтобы выключить у всех' : 'Включить общие курсоры: все увидят курсоры друг друга'" @click="setSharedCursors(!shared.cursors)">
      <svg viewBox="0 0 16 16"><path d="M2 1.5l5 13 1.9-5.4L14.5 7z" /></svg></button>
    <!-- Разработчику: невидимка — другие не видят, что вы в приложении (ваш кружок, курсор, «печатает…») -->
    <button v-if="auth.isDev && !inline" class="cur inv" :class="{ on: shared.hidden }" :aria-pressed="shared.hidden"
      :title="shared.hidden ? 'Невидимка: вас никто не видит. Нажмите, чтобы снова стать видимым' : 'Стать невидимкой: другие не увидят, что вы в приложении'" @click="setHidden(!shared.hidden)">
      <svg viewBox="0 0 24 24"><path v-if="shared.hidden" d="M3 3l18 18M10.6 6.2A9.7 9.7 0 0 1 12 6c5 0 9 6 9 6a16 16 0 0 1-2.6 3.2M6.4 7.6C4.3 9.2 3 12 3 12s4 6 9 6c1.6 0 3-.4 4.3-1.1M9.9 10a3 3 0 0 0 4.1 4.1" /><path v-else d="M3 12s4-6 9-6 9 6 9 6-4 6-9 6-9-6-9-6zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z" /></svg></button>
    <button v-if="!inline" class="nt" :class="{ on: chatOn }" :aria-pressed="chatOn" :title="`Чат${unreadCount ? ' — новых: ' + unreadCount : ''}`" aria-label="Чат" @click="toggleChat(); open = false">
      <AppIcon name="chat" :size="16" /><em v-if="unreadCount">{{ unreadCount }}</em></button>
    <button v-if="auth.isDev && !inline" class="cur tag" :class="{ on: devtools.open }" :aria-pressed="devtools.open" title="Панель разработчика (Ctrl + `)" aria-label="Панель разработчика" @click="devtools.open = !devtools.open">&lt;/&gt;</button>
    <button class="row" :title="people.map(p => (p.me ? 'Вы' : p.name) + ' — ' + label(p) + verTitle(p)).join('\n')" @click="open = !open">
      <span v-for="p in shown" :key="p.uid" class="aw"><span class="av" :class="{ ghost: p.me && shared.hidden }" :style="{ '--c': p.color }">
        <img v-if="p.photo && !bad[p.uid]" :src="p.photo" alt="" referrerpolicy="no-referrer" @error="bad[p.uid] = true" />
        <b v-else :style="{ background: p.color }">{{ ini(p.name) }}</b>
      </span><i v-if="verOld(p)" class="ob">↻</i></span>
      <span v-if="more" class="av more">+{{ more }}</span>
    </button>
    </template>
    <div v-if="open" class="bg" @click="open = false" />
    <div v-if="open" class="menu" role="dialog" aria-label="Кто сейчас в приложении">
      <div class="mh">Сейчас в приложении</div>
      <div v-for="p in people" :key="p.uid" class="mi">
        <span class="aw"><span class="av sm" :style="{ '--c': p.color }"><img v-if="p.photo && !bad[p.uid]" :src="p.photo" alt="" referrerpolicy="no-referrer" /><b v-else :style="{ background: p.color }">{{ ini(p.name) }}</b></span><i v-if="verOld(p)" class="ob">↻</i></span>
        <span class="tx"><b>{{ p.name }}<i v-if="p.me"> (вы{{ shared.hidden ? ', невидимка' : '' }})</i><em v-if="p.dev" class="dv">разработчик</em></b><small>{{ label(p) }}<template v-if="p.cids.length > 1"> · {{ p.cids.length }} окна</template><template v-if="verOld(p)"> · <em class="ov" title="Открыта не та сборка, что сейчас на сайте — нужно обновить страницу">старая версия</em></template></small></span>
      </div>
    </div>
  </div>
</template>
<style scoped>
.pb { position: fixed; top: calc(var(--tg-safe-area-inset-top, 0px) + var(--tg-content-safe-area-inset-top, 0px) + 12px); right: 14px; z-index: 25 }
/* урок открыт (≥1024): ряд опущен на линию кружков урока — центр 44px от верха, как у «назад» и кружков (LessonPlayer) */
@media (min-width: 1024px) { .pb.lpo:not(.inline) { top: calc(var(--tg-safe-area-inset-top, 0px) + var(--tg-content-safe-area-inset-top, 0px) + 26px); top: var(--lpt, calc(var(--tg-safe-area-inset-top, 0px) + var(--tg-content-safe-area-inset-top, 0px) + 26px)); height: 36px } }
.pb.inline { position: relative; top: auto; right: auto; z-index: 6 }
.pb:not(.inline) { display: flex; align-items: center; gap: 6px }
.cur { display: grid; place-items: center; width: 36px; height: 36px; padding: 0; border: 0; border-radius: 50%; background: var(--card); color: var(--hint); box-shadow: 0 2px 10px rgba(0, 0, 0, .1), 0 0 0 1px rgba(0, 0, 0, .04); cursor: pointer; transition: background .12s, color .12s }
.cur svg { width: 16px; height: 16px; fill: currentColor; stroke: currentColor; stroke-width: 1.2; stroke-linejoin: round }
.cur.gr svg { fill: none; stroke-width: 2.2; stroke-linecap: round } .cur.gr.on { background: #1cb0f6 }
.cur:hover { color: var(--text) } .cur.on { background: #0d99ff; color: #fff }
.cur.tag { background: #3c4043; color: #fff; font: 700 11.5px/1 ui-monospace, Menlo, Consolas, monospace; letter-spacing: -.5px } .cur.tag:hover { background: #202124; color: #fff } .cur.tag.on { background: #0d99ff }          /* «</>» — тёмная, видно, что для разработчика */
.cur.inv svg { fill: none; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round } .cur.inv.on { background: #5f6368; color: #fff }      /* невидимка — серым */
.av.ghost { opacity: .45; filter: grayscale(1) }      /* вы — невидимка: свой кружок бледный */
.nt { position: relative; display: grid; place-items: center; width: 36px; height: 36px; padding: 0; border: 0; border-radius: 50%; background: var(--card); color: var(--hint); box-shadow: 0 2px 10px rgba(0, 0, 0, .1), 0 0 0 1px rgba(0, 0, 0, .04); cursor: pointer }
.nt:hover, .nt.on { color: var(--blue) }
.nt em { position: absolute; right: -4px; top: -4px; min-width: 17px; height: 17px; padding: 0 4px; box-sizing: border-box; border-radius: 99px; background: var(--red); color: #fff; font-style: normal; font-size: 10px; font-weight: 900; line-height: 17px; text-align: center; box-shadow: 0 0 0 2px var(--card) }
.nl { width: 320px; max-height: 70vh; overflow: auto; display: grid }
.ni { display: flex; align-items: center; gap: 10px; width: 100%; padding: 8px; border: 0; border-radius: 10px; background: none; font: inherit; text-align: left; cursor: pointer } .ni:hover { background: var(--surface) }
.ni .tx { flex: 1; min-width: 0 } .ni .tx b { font-size: 13px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis }
.ni .dot { flex: none; width: 9px; height: 9px; border-radius: 50%; background: var(--blue) }
.empty { margin: 4px 8px 8px; font-size: 12px; font-weight: 700; color: var(--hint); line-height: 1.4 }
.add { display: flex; align-items: center; gap: 8px; margin-top: 4px; padding: 9px 8px; border: 0; border-top: 1px solid var(--border); border-radius: 0 0 10px 10px; background: none; font: inherit; font-size: 14px; font-weight: 800; color: var(--blue); cursor: pointer }
.row { display: flex; align-items: center; padding: 3px 4px 3px 8px; border: 0; border-radius: 999px; background: var(--card); box-shadow: 0 2px 10px rgba(0, 0, 0, .1), 0 0 0 1px rgba(0, 0, 0, .04); cursor: pointer }
.inline .row { padding: 0; background: none; box-shadow: none }
.av { position: relative; display: grid; place-items: center; width: 30px; height: 30px; margin-left: -6px; border-radius: 50%; box-shadow: 0 0 0 2px var(--card), 0 0 0 4px var(--c); overflow: hidden; background: var(--surface); flex: none }
.av:first-child { margin-left: 0 } .av + .av { margin-left: 2px }
.av img { width: 100%; height: 100%; object-fit: cover } .av b { display: grid; place-items: center; width: 100%; height: 100%; color: #fff; font-size: 13px; font-weight: 900 }
.av.more { --c: var(--border); font-size: 11px; font-weight: 800; color: var(--hint) }
.aw { position: relative; display: grid; flex: none } .aw + .aw, .aw + .av { margin-left: 2px }          /* кружок + значок версии (значок — снаружи круга, его не обрезает) */
.ob { position: absolute; right: -5px; bottom: -5px; z-index: 1; width: 15px; height: 15px; display: grid; place-items: center; border-radius: 50%; background: var(--orange-d, #e08a00); color: #fff; font-size: 10px; font-style: normal; font-weight: 900; line-height: 1; box-shadow: 0 0 0 2px var(--card) }
.ov { font-style: normal; font-weight: 800; color: var(--orange-d, #c26a00) }
.bg { position: fixed; inset: 0; z-index: 1 }
.menu { position: absolute; right: 0; top: calc(100% + 8px); z-index: 2; min-width: 220px; padding: 6px; border-radius: 14px; background: var(--card); box-shadow: 0 10px 30px rgba(0, 0, 0, .16), 0 0 0 1px rgba(0, 0, 0, .04) }
.mh { padding: 6px 8px; font-size: 11px; font-weight: 900; color: var(--hint); text-transform: uppercase; letter-spacing: .3px }
.mi { display: flex; align-items: center; gap: 10px; padding: 6px 8px } .av.sm { width: 28px; height: 28px; margin: 0 }
.tx { display: grid; line-height: 1.2 } .tx b { font-size: 14px } .tx i { font-style: normal; color: var(--hint); font-weight: 700 } .dv { margin-left: 6px; padding: 1px 6px; border-radius: 5px; background: #f1e6ff; color: var(--purple-d); font-size: 10px; font-style: normal; font-weight: 800; vertical-align: 2px }
.tx small { font-size: 12px; color: var(--hint); font-weight: 600 }
/* Телефон: экран узкий — кружки показываем, только когда в приложении есть кто-то ещё, и помельче */
@media (max-width: 719px) {
  /* в потоке страницы, тонкой строкой сверху (а не поверх содержимого) */
  .pb:not(.inline) { position: relative; top: auto; right: auto; display: flex; justify-content: flex-end; align-items: center; gap: 8px; padding: 8px 10px 0 }
  .pb.has:not(.inline)::before { content: 'Сейчас здесь'; font-size: 12px; font-weight: 800; color: var(--hint); order: -1 }
  /* один в приложении — кружки не показываем (остаётся кнопка темы) */
  .pb.solo:not(.inline) .cur, .pb.solo:not(.inline) .nt, .pb.solo:not(.inline) .row { display: none } .pb.solo.has:not(.inline)::before { content: none }
  .av { width: 24px; height: 24px } .av b { font-size: 11px } .cur { width: 30px; height: 30px }
}
</style>
