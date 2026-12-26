# Перенос упражнений на контракт `def.ts` — план и журнал

> Этот файл — инструкция и для человека, и для нейросети. В новой сессии давай нейросети **`README.md` + этот файл** (и пусть она сама откроет `odd/def.ts`, `odd/odd.test.ts`, `defs.ts`, `_core/define.ts` — это образец).
> После каждого захода нейросеть **обновляет этот файл**: таблицу статуса и журнал внизу.

> **Состояние этой сборки (08.12.2026).** Перенос из снимка от 05.12.2026 наложен на `src` от 06.12.2026 (там уже другая раскладка папок: `course-editor/`, `pages/…`, `kpblurtext5`, `en_talk`). Перенесены **10 простых типов**: `odd`, `tip`, `intro`, `speak`, `pairs`, `choice`, `order`, `gap`, `answer`, `sort`. **`kp`, `talk`, `mf` и слоты `sanitize` / `flags` / `lang` сюда не вошли** — их ветки остались в `lesson.ts` и `LessonPlayer.vue` как были (поэтому `isGraded` / `isAuto` ещё помнят `kp`, `talk`, `stt`, `mf info`). Записи журнала про эти типы в этой копии убраны — они относятся к другому снимку.

> **Раскладка папок проекта (08.12.2026).** Разделы меню переехали в `src/pages/<раздел>/` (см. `pages/README.md`), поэтому пути ниже — по новой раскладке: `CourseViewer.vue` → `pages/courses/components/`, `CourseSandbox.vue` → `pages/profile/`, редактор курсов → `pages/course-editor/`, `review.ts` (`hitsOf`, `exName`) → `pages/review/utils.ts`. В `exercises/` добавились файлы, которые раньше лежали снаружи: `parts/SpeechReport.vue`, `parts/VoiceNote.vue`, `kp/kpstt.js` (+тест), `stt/sttfile.js` (+тест). Записи журнала ниже написаны до переезда — там встречаются старые пути (`components/…`, `utils/…`, `views/…`): ищи файл по имени.

> **Разговор подключён одним описанием (09.12.2026).** `talk` — перенесён: `talk/def.ts` (логика; слоты `tpl`, `flags`, `sanitize`, `ai`, у плиток `tab` / `group`) + `talk/editor.ts` («Как собирается», «Запрос в API» — подхватывается сам по имени папки, см. `editorTools.ts`). Вне папки он упомянут только в `defs.ts` и `index.js`; это проверяет `isolation.test.ts`. Удалить тип: убрать папку и эти две строки — больше ничего чистить не надо. Тексты «Оценивать речь» лежат в `utils/evalText.ts`.
>
> **Разговор (09.12.2026).** В `exercises/talk/` осталось два типа: `talk` (разговор) и `talkptt` (рация с персонажем, `ptt: true`), по три языка — префикс `pl-` / `en-` / `es-` в ID типа задаёт `lang` экрана (`pl-PL` не хранится, `en-US`, `es-ES`) и настройки курса (`talk`, `en_talk`, `es_talk`, `talkptt`, `en_talkptt`, `es_talkptt`). Удалены `talkava`, `talkvn`, `talkexam`, `talkptt2`, `stt` и поля `avatar`, `busuu`, `vn`, `exam`. Старые данные читаются: `busuu` / `en-GB` → `en-US`, `vn` / `exam` → рация, `avatar` без рации — обычный разговор; настройки курса `talkptt2` → `en_talkptt`. Сервер — `server/courses.ts` (те же правила).

## Зачем
Раньше всё про упражнение было размазано по `utils/lesson.ts`, `LessonPlayer.vue`, `review.ts`, `schema.ts`, `requests.ts`, `utils/kp*.js`… Цель: **одна папка = одно упражнение**, скопировал папку — получил независимую копию; подключается строкой в `defs.ts` (описание) и `index.js` (вид). Остальной код про конкретные типы не знает: спрашивает реестр `defOf(kind)`.

## Правила (не нарушать)
1. **Поведение не меняется.** Это перенос, не переделка. Формат JSON экранов, `kind` и id шаблонов — те же: сохранённые курсы не мигрируют.
2. **Один тип (или несколько простых) за заход.** После каждого — всё работает, тесты зелёные. Не переносить всё сразу.
3. **Искать все места грепом по всему `src`, а не по списку ниже**: `grep -rnE "'<kind>'|kind === |ТИП_MAX"` (в пилоте нашлась вторая копия списка в `pages/profile/CourseSandbox.vue`, которой не было в списке).
4. **`def.ts` не импортирует `utils/lesson.ts`** (только `import type`) и ничего, что его тянет, — иначе круг: `lesson.ts` → `defs.ts` → `def.ts` → `lesson.ts`. Нужную функцию кладут в папку типа или в `_core/util.ts`, а `lesson.ts` её заново экспортирует (как `shuffle` и `fish` — адрес файла-образца для «рыбы»).
5. **Порядок меню не менять.** В `lesson.ts` на месте перенесённых строк остаются однострочники (`kindUi('…')`, `...tplsOf('…')`, `...bookOf('…')`, `...defOf('…')!.skills`) — так сохраняется порядок плиток. Убираем их в самом конце (поле `order`).
6. **`lesson.ts` — с переносами CRLF**: правки точечные, окончания строк не менять (иначе весь файл в диффе).
7. **Контракт расширять только по необходимости**, в трёх местах сразу: `_core/define.ts` (поле), таблица в `README.md`, проверка в `defs.test.ts`.
8. **Не трогать сервер** (`server/courses.ts`), если его нет перед глазами: он хранит список типов и полей, и его надо менять отдельно.

## Как перенести один тип
1. Открой образец: `odd/def.ts`, `odd/odd.test.ts`.
2. Найди все ветки типа (правило 3). Обычно это:
   - `utils/lesson.ts`: `KINDS`, `KIND_MIN`, `newStep`, `fishStep`, `TEMPLATES`, `BOOK`, `SKILLS`, `stepTitle`, `stepIssue`, `tplOf` (определение шаблона по экрану), `stepFrom` (чистка полей при загрузке JSON), `*_MAX`, `PL_TPL`/`tplLang`;
   - `pages/courses/components/LessonPlayer.vue`: `setup()`, `checks`, `later`, список в `watch(() => st.done)`, `answerText`, `needCheck`, `canCheck`, `checkAny`, `favKey`, `fbState`;
   - `pages/review/utils.ts` (`hitsOf`, `exName`), `utils/skills.ts`;
   - `exercises/schema.ts`, `requests.ts`, `presets.ts`, `presetJson.ts` — читают `ai` из def.ts (у `kp` и `talk`); своё — в `<тип>/def.ts` и `editor.ts`;
   - `pages/courses/components/CourseViewer.vue`, `pages/profile/CourseSandbox.vue` (списки типов — уже через `isGraded`).
3. Создай `<тип>/def.ts`, перенеси туда ветки. Логику, которая сейчас лежит в `lesson.ts` и нужна и виду, и описанию (например `gapParts`, `orderParts`, `twCheck`), вынеси в `<тип>/model.ts`, а в `lesson.ts` оставь `export { … } from '../exercises/<тип>/model'`.
4. Добавь import и строку в `DEFS` (`defs.ts`).
5. В `lesson.ts` оставь однострочники (правило 5), в плеере удали ветки типа.
6. Допиши `<тип>/<тип>.test.ts` по образцу `odd.test.ts`. `defs.test.ts` проверит новое описание сам.
7. Проверь (ниже), обнови таблицу и журнал.

## Проверка
- `npm test` — особенно `exercises.test.ts` (вид, правка, значок), `lesson.test.ts`, `defs.test.ts`.
- `npm run build` — типы (`vue-tsc`).
- Если есть только `src` без проекта (как в архиве 05.12.2026): в пустой папке `npm i -D vitest@2 vue pinia @vue/test-utils jsdom @vitejs/plugin-vue@5 vue-router ts-fsrs firebase lottie-web typescript vue-tsc`; `vitest.config.ts` с `plugins: [vue()]`, `define: { __APP_COMMIT__: '"test"' }`, `environment: 'jsdom'`; для `vue-tsc` — свой `tsconfig` (`resolveJsonModule: true`, `moduleResolution: Bundler`, `strict`). Без `server/`, `public/`, `talk.test.ts` (в архиве с синтаксической ошибкой) падают 11 тестов и 138 строк `vue-tsc` — это **база**, сравнивай «до» и «после», а не с нулём.
- Если в архиве есть `package.json` и `package-lock.json` (так было 05.12.2026, второй заход): достаточно `npm ci` (vitest 5, jsdom 30) — собирать окружение из пустой папки не нужно. **База тогда:** 379 тестов, **10 красных** (3 — `assemble` / `review`, 5 — `kp.test.ts`, 2 — `sticker.test.ts`), плюс **9 файлов не загружаются** (нет `server/`, `public/`; `talk.test.ts` с синтаксической ошибкой). `vue-tsc` останавливается на `talk.test.ts` — для счёта: временный `tsconfig` с `"exclude": ["src/exercises/talk/talk.test.ts"]` и `vue-tsc --noEmit -p …`: **106 ошибок** до переноса `kp` (не 138 — другой набор файлов, сравнивай со своим «до»).
- `npm run dev` и руками, **в трёх местах**: ученик проходит; правка на ветке (карандаш — окно не должно менять высоту); значок в меню «Exercise» (и «Как в учебнике», если тип книжный).
- Если нет `node_modules` / нет сети: честно написать, что НЕ запускалось. Можно снять снимок `lesson.ts` (KINDS, TEMPLATES, newStep, fishStep, stepTitle, stepIssue, `stepsFromJson` на пограничных входах) до и после и сравнить — в пилоте так найдено, что `lesson.ts`-часть не изменилась.

## Что контракт пока НЕ умеет (расширять при первой надобности)
- ~~**Слова в Review**~~ — есть слот `words(s, res)` (05.12.2026, `tip`); у `intro`, `choice`, `pairs`, `order`, `gap`, `speak` ветки в `pages/review/utils.ts` → `hitsOf` пока старые — переносить в `words`.
- ~~**Чистка полей при загрузке JSON** — `stepFrom`~~ — **сделано 05.12.2026**: слот `sanitize(o, s)` (см. журнал «второй этап, шаг 2»). **Остаётся открытым вопрос про `tip`:** `tip` — в правке строк ≤ 6 (`limits.opts`), а при загрузке JSON их **не режут** (в `stepFrom` осталось `o.kind === 'tip' ? opts : …`); поэтому у `tip/def.ts` поле `limits` не подключено. Теперь это решается одной строкой в `tip/def.ts` (`sanitize` или `limits`), но это уже смена поведения — отдельное решение.
- ~~**Экран «пройден» сразу при открытии**~~ — есть `play.auto` + `isAuto(s)` в `lesson.ts` (05.12.2026, `tip`); у `intro`, `talk`, `mf` info пока в списке `AUTO_OLD` — переносить по ходу.
- ~~**Асинхронная проверка ответа**~~ — снято (09.12.2026): у `kp` проверки по мосту и по сети больше нет, «Готово» сразу подводит итог по раскрытым словам (`kp/check.js → kpResult`, результат — `st.kp`); слот `play.check` не нужен.
- **«Вернёмся один раз»** — `kpBack` в плеере: ошибочный `kp` возвращается в конец урока только один раз (остальные типы — по общему правилу `later`).
- ~~**Какой шаблон у экрана** (`tplOf`)~~ — **сделано 05.12.2026**: слот `tpl(s)` (см. журнал «второй этап: слот `tpl`»).
- **Действия ученика** — `pick`, `tap`, `put` / `back`, `fill` / `check`, `sortPick` / `sortPut` / `sortBack`, `recToggle` и `verdict()` лежат в `LessonPlayer.vue`; вьюхи зовут их у плеера. Описание типа их не знает. Нужен слот вроде `play.actions` (или вынос в `<тип>/play.ts`) — отдельный крупный шаг.
- **Состояние `st`**: общий объект с полями всех типов (`st.mf`, `st.tw`, `st.place`…). Пока каждый тип кладёт свои поля через `play.init`; разнести по типам — позже.
- **Свои ключи окна JSON** (`schema.ts` → `EXTRA`/`REQ`), **пресеты**, **запросы в API**.
- **Звук вопроса / автоплей** (`autoplay` в плеере), **запись голоса** (`rec`), **закладка** (`favKey`) — сидят в плеере для `choice`, `speak`, `intro`.

## Порядок и статус

Рекомендуемый порядок: от простого к тяжёлому — после каждого контракт проверяется на новом.

| # | Тип | Статус | Заметки (что известно заранее) |
|---|---|---|---|
| 0 | ядро (`_core/`, `defs.ts`) | ✅ 05.12.2026 | контракт, реестр, защита от дублей |
| 1 | `odd` | ✅ 05.12.2026 | пилот |
| 2 | `tip` | 🔶 05.12.2026 | тесты и типы зелёные, снимок `lesson.ts` без расхождений; **руками в браузере не смотрено** (ученик, правка, значок) |
| 3 | `intro` | 🔶 05.12.2026 | **описание перенесено** (`intro/def.ts`: плитка, «рыба», `label` / `issue` / `words`, `play.auto`). **В плеере осталось:** закладка `favKey`, звук слова (`autoplay`); исключение `intro` / `tip` из навыков в `skills.ts` и `skillsOf`. Руками в браузере не смотрено |
| 4 | `speak` | 🔶 05.12.2026 | **описание перенесено** (плитка `sayword`, «рыба», `label` / `issue` / `words`; `play` нет — без оценки). **В плеере осталось:** запись голоса и распознавание (`recToggle`, `decide`, `speechMatch` в `lesson.ts`), зелёный подвал (`fbState`). Не в браузере |
| 5 | `pairs` | 🔶 05.12.2026 | **описание перенесено** (`play.graded`, `play.init` — столбцы `L` / `R`, `words` с `wrong`). **В плеере осталось:** тапы `tap()`, `cardToPair`, `PAIRS_MAX` в `lesson.ts`. `limits` не подключены (контракт знает только `opts`). Не в браузере |
| 6 | `choice` | 🔶 05.12.2026 | **описание перенесено** (плитки `choice` / `audiotest`, `OPT` → `choice/model.ts`, `limits.opts`, `play.graded` / `init` / `answer`). **В плеере осталось:** `pick`, особый `right` (по `picked`), `qAudio`, автозвук. Не в браузере |
| 7 | `order` | 🔶 05.12.2026 | **описание перенесено**; `orderParts` / `phraseWords` → `order/model.ts` (`lesson.ts` экспортирует заново); `play.graded` / `init` / `answer`. **В плеере осталось:** `put` / `back`; алиас `spell` в `ExerciseMini` не трогал. Не в браузере |
| 8 | `answer` | 🔶 05.12.2026 | **описание перенесено** (плитки `answer` / `bkfree`, `book`, `play.init` — режим письма для «Как в учебнике», `play.answer`). Без оценки — поэтому в `watch(st.done)` плеера осталась особая ветка `answer` (ответ в журнал без оценки). **В плеере осталось:** режимы `mode` / `text`, запись голоса. Не в браузере |
| 9 | `gap` | 🔶 05.12.2026 | **описание перенесено**: восемь плиток (3 обычные + 5 книжных — в меню в двух местах: `tplsOf('gap', false)` / `tplsOf('gap', true)`), `gapParts` / `gapList` / `gapOk` / `GAPS_MAX` / `sameAnswer` → `gap/model.ts` (`lesson.ts` экспортирует заново), `limits.opts`, `play.graded` / `init` / `answer`. **В плеере осталось:** `fill`, `check`, `typedAll`, `gapOkAt`, условие «кнопка только без вариантов» (`needCheck`). `hasHint` / `hintParts` / `isWhole` / `gapFull` переехали в `gap/model.ts`. **`mf/data.ts` всё ещё импортирует хелперы из `lesson.ts`** — теперь можно из `gap/model.ts` (разрыв круга для `mf`). Не в браузере |
| 10 | `sort` | 🔶 05.12.2026 | **описание перенесено** (плитка `sort` с `book`, «рыба», `issue`, `play.graded` / `button` / `init`), `twLayout` / `twCheck` → `sort/model.ts` (`lesson.ts` экспортирует заново). **В плеере осталось:** `canCheck`, разбор в `checkAny` (пишет `st.twr`), `sortPick` / `sortPut` / `sortBack`; константы `SORT_MAX`, `SORT_COLS_MAX`, `TW_ROWS_MAX` в `lesson.ts`. Не в браузере |
| 11 | `mf` | ⬜ | в этой сборке не перенесён: ветки `mf` остались в `lesson.ts` / `LessonPlayer.vue` (в снимке от 05.12.2026 был 🔶) |
| 12 | `stt` | ❌ | удалён 09.12.2026 вместе с папкой `stt/`: экраны `stt` при загрузке JSON отбрасываются, сервер тихо пропускает их при сохранении курса |
| 13 | `talk` | ⬜ | в этой сборке не перенесён: ветки `talk` остались в `lesson.ts` / `LessonPlayer.vue` (в снимке от 05.12.2026 был 🔶) |
| 14 | `kp` | ✅ (10.12.2026: `kp/def.ts` + `kp/editor.ts`; плеер пока знает `kp` поимённо — уйдёт с новым интерфейсом плеера) | **08.12.2026: упражнение сведено к одному — `kpblurtext5` (все остальные варианты и флаги `ball*`, `engine`, `dic`, `look`, `plain`, `keys` удалены; всё в `exercises/karta-polaka/kp/`: `Kp.vue`, `KpText.vue`, `session.js`, `cover.js`, `defaults.ts`, `kp.json`).** Перенос на `def.ts` теперь проще. До переноса: ветки `kp` остались в `lesson.ts` / `LessonPlayer.vue` (в снимке от 05.12.2026 был 🔶) |
| 15 | общее | ⬜ | `schema.ts`, `requests.ts`, `presets.ts`, `server/courses.ts` берут данные из `DEFS`; убрать однострочники из `lesson.ts`; `StepKind` и `Step` разбить по типам; регистрация через `import.meta.glob` + поле `order`; ленивая загрузка тяжёлых видов |

Статусы: ⬜ не начато · 🔶 в работе · ✅ готово (тесты зелёные, смотрено руками).

## Открытые вопросы
- `server/courses.ts` не просматривался: белый список полей хранится там. Можно ли ему импортировать `fields` из `<тип>.json` (один репозиторий)?
- `resolveJsonModule` в `tsconfig` — `def.ts` импортирует `.json`. С моим `tsconfig` (`resolveJsonModule: true`, `Bundler`) `vue-tsc` не ругается на `odd` и `tip`; настоящего `tsconfig` проекта в архиве не было — прогнать `npm run build` у себя.
- Пилот: вид, правка и значок `odd` руками не смотрены (тесты с монтированием `exercises.test.ts` прошли 05.12.2026 — это не замена браузеру). То же у `tip`.
- `tipParts` в `lesson.ts` нигде не используется (мёртвый код) — убрать в пункте 15 или раньше, если подтвердится, что и сервер/скрипты его не зовут.

## Журнал

Формат записи — дата, тип, что сделано, что проверено, что НЕ проверено, замечания для следующего.

### 05.12.2026 — ядро + `odd` (пилот)
- **Сделано.** `_core/define.ts` (контракт), `_core/util.ts` (`shuffle`), `defs.ts` (реестр, защита от дублей), `odd/def.ts`, тесты `odd/odd.test.ts` и `defs.test.ts`. В `lesson.ts`, `LessonPlayer.vue`, `CourseViewer.vue`, `CourseSandbox.vue` убраны ветки `odd`; общий `isGraded` в `lesson.ts` вместо двух копий списка.
- **Проверено** (без `node_modules`): снимок `lesson.ts` до/после — 0 расхождений из 14 блоков; 31 тест на заглушке vitest (мои 17 + `lesson.test.ts` 14); 5 мутаций — все пойманы; синтаксис `<script>` трёх `.vue`.
- **Не проверено:** тесты с монтированием (`exercises.test.ts`), `vue-tsc`, браузер.
- **Замечания.** В `lesson.ts` для `odd` остались 6 однострочных мест (`StepKind`, `KINDS`, `KIND_MIN`, `TEMPLATES`, `BOOK`, `SKILLS`) — убрать в пункте 15. Вторая копия списка проверяемых типов нашлась в `CourseSandbox.vue`.

### 05.12.2026 — `tip`
- **Сделано.** `tip/def.ts` (оформление, шаблон «Подсказка» с «рыбой», `blank`, `fish`, `issue`, `words`, `play.auto`), `tip/tip.test.ts` (10 тестов). **Контракт расширен** (в трёх местах: `_core/define.ts`, таблица README, `defs.test.ts`): `play.auto` — экран «пройден» сам при открытии; `words(s, res)` — слова для Review. `_core/util.ts`: туда переехал `fish` (нужен «рыбе» в `def.ts`; `lesson.ts` его заново экспортирует). `lesson.ts`: `isAuto(s)` рядом с `isGraded` (две копии списка `intro|tip|talk|stt|mf info` в плеере — одна функция); `stepTitle` / `stepIssue` для перенесённого типа без `label` / `issue` берут название типа / «готов» (раньше такой тип провалился бы в ветку `pairs`); `review.ts` → `hitsOf` вызывает `words` из реестра; плеер — `isAuto`. Однострочники `tip` в `lesson.ts`: `KINDS`, `KIND_MIN`, `TEMPLATES`; ветки `newStep`, `fishStep`, `stepTitle`, `stepIssue` удалены. Тест с монтированием в `exercises.test.ts`: `tip` и `intro` под `track` сразу шлют `answer` (`ok: null`) и не шлют `passed`.
- **Проверено** (окружение собрано из пустой папки, см. «Проверка»): снимок `lesson.ts` + `hitsOf` + `skillsOf` до/после — 0 расхождений из 13 блоков (все типы, все 60 шаблонов, порядок меню, 10 пограничных входов `tip`, `stepsFromJson`, `applyStepJson`); полный набор — **ни одной регрессии** (было 348 из 359 зелёных, стало 368 из 379: +20 новых, те же 11 падений от окружения); `vue-tsc` — 138 → 138 ошибок, новых нет; мутации (10 штук: auto, words, review, подпись, issue, лимит загрузки, образец, blank…) — пойманы 9, непойманная — путь «у типа нет `issue`» (пока им никто не пользуется; добавлена проверка на будущее).
- **Не проверено.** Браузер: ученик проходит `tip` (звук строк, «Продолжить» сразу), правка на ветке (карандаш — высота окна), значок в меню «Exercise». `npm run build` проекта целиком, `CourseViewer.resume.kinds.test.ts` и `kp.test.ts` (не запускаются без `server/` и `public/`). Сервер не трогал (правило 8).
- **Замечания для следующего.** (1) `limits` у `tip` не подключён — см. «чистка полей при загрузке JSON». (2) В `skills.ts` и `skillsOf` (`lesson.ts`) остались `intro`/`tip` — решить вместе с `intro` (нужен слот, например `play.noSkills`, или `auto` + «без навыков»; `talk`/`stt`/`mf info` тоже авто, но навыки у них есть — одного `auto` недостаточно). (3) `CourseEditor.vue` строка `ids: ['intro', 'tip']` — раскладка меню по id шаблонов, не логика типа; уйдёт с полем `order`. (4) `StepKind`, `fishLesson` и `stepFrom` по-прежнему называют `tip` — пункт 15.

### 05.12.2026 — простые типы: `intro`, `speak`, `pairs`, `choice`, `order`, `gap`, `answer`, `sort` — описание
- **Сделано.** В каждой из 8 папок — `def.ts`: оформление, плитки меню в прежнем порядке (у `gap` и `answer` — и обычные, и книжные), «рыба» и пустой экран, `label`, `issue`, `words` (кроме `answer` и `sort` — у них в Review слов нет), `play` (`graded` / `button` / `auto` / `init` / `answer` — то, что вмещает контракт). **Контракт не расширялся.** Общая логика вынесена по правилу 3: `order/model.ts` (`orderParts`, `phraseWords`), `gap/model.ts` (`gapParts`, `gapList`, `gapAlts`, `gapOk`, `sameAnswer`, `GAPS_MAX`, приватный `norm`), `sort/model.ts` (`twLayout`, `twCheck`), `choice/model.ts` (`OPT` — им пользуется и `fishLesson`); `lesson.ts` экспортирует их заново, старые импорты (`Gap.vue`, `Sort.vue`, `Order.vue`, плеер) не менялись. `lesson.ts` (CRLF сохранён): в `KINDS`, `KIND_MIN`, `SKILLS`, `TEMPLATES`, `BOOK` остались однострочники; хелпер `tplsOf(kind, book?)` получил необязательный фильтр «книжные / обычные» — плитки `gap` и `answer` стоят в меню в двух разных местах. `LessonPlayer.vue`: убраны ветки `setup()` для `choice` / `pairs` / `order` / `gap` / `sort` / `answer`, списки `['choice', 'order', 'gap', 'sort']` (теперь `graded`), `answerText` для четырёх типов, `sort` из `needCheck`; из `import` ушли `shuffle` и `twLayout`. `review.ts`: убраны 6 веток `hitsOf` (+ лишние импорты). Удалены `GRADED_OLD` (все старые «с оценкой» типы описаны) и неиспользуемая `fishBrackets`. В `defs.test.ts` «пример неперенесённого типа» теперь `mf`. Тесты: `<тип>/<тип>.test.ts` ×8 (по 5) — таблицы «экран → подпись / `issue` / слова в Review» **сняты с поведения до переноса**, плюс плитки, навыки, `book`, `play`-слоты.
- **Проверено** (окружение — `npm ci`): снимок поведения до/после — **17 блоков** (все 60 плиток, `BOOK` с порядком, `KINDS`, `SKILLS`, `newStep` / `fishStep` всех типов, `fishLesson`, 16 наборов экранов × подпись / `issue` / `tplOf` / навыки / `hitsOf`, 28 разборов JSON с краевыми случаями) — **0 расхождений**; снимок поймал мою ошибку на полпути — слова `speak` дублировались (в `review.ts` осталась старая ветка), исправлено. Полный набор: было 386 из 396 зелёных, стало **474 из 484** (+88: 8 × 6 общих проверок из `defs.test.ts` и 8 × 5 новых), **те же 10 красных, новых падений нет**; `vue-tsc` **106 → 106**; ненайденных относительных импортов — те же 28 (отсутствующий `server/`). **Мутации: 29 из 29 пойманы** (`label`, `issue`, `init`, `answer`, `button`, `graded`, `auto`, порядок и `book` плиток, `tplsOf`, `KIND_MIN`, `BOOK`, `SKILLS`, `isGraded`, а также три мутации в плеере: `play.init` не вызывается, `answerText` без `play.answer`, `needCheck` без `play.button`). **Случай, о котором стоит знать:** первый запуск мутаций оборвал `timeout`, откат не выполнился, в `intro/def.ts` остался `auto: false`; нашёл по подозрительному выводу, вернул и перепроверил снимком, мутациями и полным набором — следов мутаций в `src` нет (проверено поиском по маркерам).
- **Не проверено.** Браузер: ученик проходит каждый из 8 типов (особенно запись голоса в `speak` / `answer`, пары, «собери фразу», таблица `sort`), правка на ветке, значки в меню, **порядок плиток в меню «Exercise» и книжных групп** (проверен только данными). `npm run build` целиком.
- **Что поведение всё-таки сменило (на неиспользуемых краях).** (1) Для **неизвестного** `kind` (которого в `StepKind` нет) `stepTitle` теперь отдаёт название из `KINDS` или `''`, а `stepIssue` — `''` (раньше такой экран считался «Парами»). (2) `newStep` / `fishStep` для неизвестного типа теперь `{ id, kind }`. (3) Лимит вариантов `choice` / `gap` при загрузке JSON берётся из `limits.opts` (`4` / `8`), а не из `OPTS_MAX` / `GAP_OPTS_MAX` — значения те же, константы остались для видов и `LessonRail`. Снимок JSON-случаев это подтверждает.
- **Что осталось.** (1) Всё из столбца «В плеере осталось» таблицы. (2) Слоты контракта `tpl`, `sanitize`, действия ученика и асинхронная проверка (см. «Что контракт пока НЕ умеет»). (3) `mf` (11) теперь свободен от круга: его `data.ts` можно перевести на `gap/model.ts`. (4) Дальше по плану — `mf`, `stt`, `talk`, потом пункт 15.

### 08.12.2026 — перенос 10 простых типов на `src` от 06.12.2026
- **Сделано.** В `exercises/`: `_core/define.ts`, `_core/util.ts`, `defs.ts` (10 типов), `def.ts` + тесты у `odd`, `tip`, `intro`, `speak`, `pairs`, `choice`, `order`, `gap`, `answer`, `sort`, `model.ts` у `choice`, `gap`, `order`, `sort`; общие `defs.test.ts` и `tpl.test.ts` (сжатый: только перенесённые типы). Правки общих файлов: `utils/lesson.ts` (`KINDS`, `KIND_MIN`, `newStep`, `fishStep`, `TEMPLATES`, `BOOK`, `SKILLS`, `tplOf`, `stepTitle`, `stepIssue`, лимит вариантов в `stepFrom`, модели вынесены, `isGraded` / `isAuto`), `pages/courses/components/LessonPlayer.vue`, `pages/review/utils.ts` (`hitsOf` → `words`), `pages/courses/components/CourseViewer.vue`, `pages/profile/CourseSandbox.vue` (`GRADED` → `isGraded`), `exercises/exercises.test.ts` (+1 тест про `tip` / `intro`), `exercises/README.md`.
- **Что в `lesson.ts` осталось по-старому:** ветки `kp`, `talk`, `mf`; `fallback` у `newStep` / `fishStep` для неизвестного kind; убраны неиспользуемые `fishAudiotest`, `fishSayWord`, `fishTranslate`, `fishBrackets`, `fishFill` (вне `lesson.ts` их никто не звал).
- **Расхождение с исходной миграцией (исправлено здесь).** `pairs` помечен `play.graded: true` — по нему плеер раньше считал «верно / неверно» и для подвала, и для «вернёмся в конце», а у «Пар» этого не было. Чтобы поведение не изменилось, в плеере `checks` / `later` берут `scored` = `graded` без `pairs` (или `kp`); в `isGraded` (чекпоинты) `pairs` остаётся, как в старом `GRADED`.
- **Проверено** (без `npm` и `vitest`: нет сети): `lesson.ts` и `pages/review/utils.ts` до / после загружены в Node; снимок **26 блоков по 6061 экрану** (`KINDS`, `TEMPLATES` с `make()`, `BOOK`, `SKILLS`, `newStep` / `fishStep`, `tplOf` / `tplTitle` / `skillsOf` / `stepTitle` / `stepIssue` / `stepMin`, `hitsOf`, `stepJson`, `stepsFromJson`, `applyStepJson`, помощники `gap` / `order` / `sort`) — **расхождение одно: порядок ключей в `SKILLS`** (набор тот же). Слоты плеера (`init`, `answer`, `verdict`, `canCheck`, списки graded / button / watch) против старого кода — 8776 проверок, 0 расхождений. Синтаксис всех TS и скриптов `.vue` — разбирается.
- **Не проверено.** `npm test` и `vue-tsc` (в этой сборке не запускались — нет `node_modules` и сети); браузер: ученик проходит каждый из 10 типов, правка на ветке, значки в меню. Тест `talk/talk.test.ts` из твоего архива содержит синтаксическую ошибку (строка 11, два `it` склеены) — он такой и до переноса.
- **Дальше.** `kp`, `talk`, `mf` и слоты `sanitize` / `flags` / `lang`; `limits` у `tip` (смена поведения — решить отдельно).

<!-- Следующая запись — сюда, сверху вниз по времени. -->

## Запрос для нейросети (скопируй)

```
Проект: Vue 3, Vite, Pinia. Идёт перенос упражнений из src/exercises на контракт def.ts (по одному типу).
Прочитай src/exercises/README.md (раздел «Описание типа») и src/exercises/MIGRATION.md целиком.
Образец — src/exercises/uchebnik/odd/ (def.ts, odd.test.ts), реестр src/exercises/defs.ts, контракт src/exercises/_core/define.ts.
Задача: перенеси следующий ⬜ тип из таблицы статуса (или: <тип>). Следуй «Правилам» и «Как перенести один тип».
Поведение не менять. Найди ВСЕ упоминания типа грепом. Если контракту не хватает слота — расширь его
(define.ts + таблица в README + defs.test.ts) и опиши в журнале.
Что не можешь запустить — скажи прямо. В конце обнови MIGRATION.md: статус в таблице и запись в журнале.
```


## 10.12.2026 — `kp` перенесён
- `kp/def.ts`: плитка `kpblurtext5`, поля экрана (`ideal`, `star`, `n`, `autoplay`, `pass`, `ballPrompt`, `ballTool`, `topic`), `sanitize`, `issue`/`label`/`tpl`, `ai` (cfg, defaults, extra, req), `play: { graded, button }`.
- Новый слот `parseJson` — тип сам узнаёт «чужой» JSON (вопросы Karta Polaka `{ questions: [...] }`); `kpFromHtml` переехал туда из `lesson.ts`.
- `kp/editor.ts`: «Как собирается» и «Запрос в API» (подхватывается по имени папки).
- Осталось вне папки: `LessonPlayer.vue` (ветки kp, `kpResult`, `BY_PRESS`) и подпись слова в `CourseViewer.vue` — их уберёт новый интерфейс плеера (проверяет `isolation.test.ts`).
- `ideal` больше не читается у чужих типов при загрузке JSON.
