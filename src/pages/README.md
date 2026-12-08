# `src/pages/` — один раздел меню = одна папка

Всё, что нужно разделу (страницы, куски интерфейса, стор, расчёты, тесты), лежит в его папке. Хочешь понять или переделать раздел — открываешь одну папку.

## Какой раздел где

| Вкладка меню | Папка | Заметки |
|---|---|---|
| Главная (преподаватель) | `main/` | расписание-сетка, ученики на панели, деньги недели |
| Курсы / Путь | `courses/` | `TeacherPath` и `StudentPath`, просмотр курса, стор пути (`stores/path.ts`) |
| Редактор курсов (`/courses`, открывается из «Курсы») | `course-editor/` | холст глав и уроков, ветка урока, окно JSON; свой `README.md` внутри |
| Review | `review/` | словарь ученика, алгоритм повторений (`/review/algo`), навыки, журнал |
| Ученики (преподаватель) | `students/` | список и карточка ученика, редактор пути ученика, стор учеников |
| Слова (у ученика «cards») | `words/` | колоды и карточки, повторения (FSRS), `CardStudio` (`/cards-studio`), сторы `decks` и `srs` |
| Уроки (ученик) | `lessons/` | календарь, чеки, стор расписания (`stores/schedule.ts`) |
| Инфо (преподаватель) | `info/` | доходы по месяцам |
| Профиль | `profile/` | `TeacherProfile`, `StudentProfile`, «Как работает курс» (`/profile/course-how`) |
| Панель разработчика (оверлей, подключается в `App.vue`) | `dev/` | `DevTools` и вкладки: активность, ИИ, консоль, сервер, расход, визиты |

Вкладки и маршруты — `src/store/app.ts` (`TABS`) и `src/router.ts`.

## Как устроена папка раздела

```
<раздел>/
├── <Страница>.vue        страницы-маршруты (то, что подключает router.ts)
├── components/           куски интерфейса, нужные только этому разделу
├── stores/               сторы раздела (Pinia) и их тесты
└── *.ts / *.js           расчёты и композаблы раздела; рядом их *.test.ts
```

Тесты лежат рядом с кодом, который проверяют.

## Куда класть новое

- Нужно **одному разделу** — в его папку.
- Нужно **нескольким** — остаётся в общих `components/`, `composables/`, `utils/`, `stores/` (вход, сеть, синхронизация, `AppIcon`, `useToast` и т. п.).
- Файл стал нужен второму разделу — не тащить обратно: пусть второй раздел импортирует из папки первого (так уже сделано: `main` берёт `StudentDetail` из `students`, `students` берёт `TaskSheet` из `courses`).
- Перед переносом проверь, кто импортирует файл, — если только свой раздел, переносить.

## Что пока вне `pages/`

- `exercises/` — типы упражнений, у них своя схема «одна папка — один тип» (см. `exercises/README.md` и `exercises/MIGRATION.md`).
- общие `components/`, `composables/`, `utils/`, `stores/`, `store/`, `App.vue`, `router.ts`.

## Дерево

Строится командой, руками не править:

```
node src/pages/update-tree.mjs            # без тестов
node src/pages/update-tree.mjs --tests    # вместе с тестами
```

(или просто `tree src/pages -I node_modules`)

<!-- tree:start -->
```
pages/
├── course-editor/
│   ├── CourseEditor.vue
│   ├── ExerciseMini.vue
│   ├── JsonEdit.vue
│   ├── JsonModal.vue
│   ├── jsonTheme.js
│   └── LessonRail.vue
├── courses/
│   ├── components/
│   │   ├── CourseList.vue
│   │   ├── CourseViewer.vue
│   │   ├── MyCourses.vue
│   │   ├── PaymentAlert.vue
│   │   ├── TaskPath.vue
│   │   ├── TaskSheet.vue
│   │   └── WordNow.vue
│   ├── stores/
│   │   └── path.ts
│   ├── lessonTime.js
│   ├── path.ts
│   ├── StudentPath.vue
│   └── TeacherPath.vue
├── dev/
│   ├── components/
│   │   ├── DevActivity.vue
│   │   ├── DevAi.vue
│   │   ├── DevConsole.vue
│   │   ├── DevDeploy.vue
│   │   ├── DevServer.vue
│   │   ├── DevUsage.vue
│   │   ├── DevVisits.vue
│   │   └── MiniChart.vue
│   └── DevTools.vue
├── info/
│   └── TeacherInfo.vue
├── lessons/
│   ├── components/
│   │   ├── LessonCalendar.vue
│   │   ├── LessonsList.vue
│   │   └── ReceiptSheet.vue
│   ├── stores/
│   │   └── schedule.ts
│   ├── receipt.ts
│   └── Schedule.vue
├── main/
│   ├── components/
│   │   ├── GhostIcon.vue
│   │   ├── GridStyleButton.vue
│   │   ├── LessonSheet.vue
│   │   ├── MonthPicker.vue
│   │   ├── StudentGrid.vue
│   │   ├── StudentsPanel.vue
│   │   ├── TrialSticker.vue
│   │   ├── WeekGrid.vue
│   │   ├── WeekLoad.vue
│   │   ├── WeekMoney.vue
│   │   └── WeekMoneyPair.vue
│   ├── TeacherHome.vue
│   ├── useCelebrate.js
│   └── useScheduleUndo.js
├── profile/
│   ├── components/
│   │   ├── AppVersion.vue
│   │   ├── DemoSwitch.vue
│   │   ├── GeminiKeys.vue
│   │   ├── HapticSwitch.vue
│   │   ├── LogoutButton.vue
│   │   ├── SoundSwitch.vue
│   │   └── SwipeSwitch.vue
│   ├── CourseSandbox.vue
│   ├── StudentProfile.vue
│   └── TeacherProfile.vue
├── review/
│   ├── components/
│   │   ├── ExerciseCharts.vue
│   │   ├── LessonLog.vue
│   │   ├── ReviewChart.vue
│   │   ├── ReviewPanel.vue
│   │   ├── SkillsPanel.vue
│   │   └── StudentReview.vue
│   ├── AlgoSettings.vue
│   ├── progress.ts
│   ├── ReviewView.vue
│   ├── store.ts
│   └── utils.ts
├── students/
│   ├── components/
│   │   ├── AddStudent.vue
│   │   ├── ArchivePanel.vue
│   │   ├── NodeEditor.vue
│   │   ├── PathEditor.vue
│   │   ├── PhotoZoom.vue
│   │   └── StudentCourses.vue
│   ├── stores/
│   │   └── students.ts
│   ├── StudentDetail.vue
│   ├── TeacherStudents.vue
│   └── useShare.ts
└── words/
    ├── components/
    │   ├── AudioWave.vue
    │   ├── CardBrowser.vue
    │   ├── CardEditModal.vue
    │   ├── CardImport.vue
    │   ├── DeckChart.vue
    │   ├── DeckSheet.vue
    │   ├── KeyTable.vue
    │   ├── SheetLink.vue
    │   ├── StudentDecks.vue
    │   ├── StudySession.vue
    │   ├── TtsBatch.vue
    │   ├── VoicePicker.vue
    │   ├── WordsApp.vue
    │   └── WordsRing.vue
    ├── stores/
    │   ├── decks.ts
    │   └── srs.ts
    ├── cardsJson.js
    ├── CardStudio.vue
    ├── StudentCards.vue
    ├── TeacherWords.vue
    ├── ttssplit.js
    ├── useSheetImport.js
    └── useSrs.ts
```
<!-- tree:end -->
