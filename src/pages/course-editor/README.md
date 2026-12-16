# Редактор курсов (`/courses`)

Весь раздел — в этой папке. Вход: `CourseEditor.vue` (маршрут `courses` в `router.ts`, грузится лениво).

| Файл | Что это |
|---|---|
| `CourseEditor.vue` | холст: главы, уроки, меню «Exercise», курсоры соавторов |
| `LessonRail.vue` | ветка урока: экраны и их правка на месте |
| `ExerciseMini.vue` | миниатюра экрана (значки в меню «Exercise» и на ветке) |
| `JsonModal.vue`, `JsonEdit.vue`, `jsonTheme.js` | окно JSON экрана / урока / настроек, редактор кода и тема |
| `lessonJson.js` | «Скачать JSON» у урока и у Chapter: массив упражнений, собранный с экранов (type, text, ideal, star, n). Имя файла — название Chapter и диапазон номеров n: `Chapter 1-1-12.json` |

Общее с остальным приложением остаётся снаружи: `pages/courses/components/LessonPlayer.vue` (его же использует ученик),
`utils/lesson.ts`, `utils/shrink.ts` (им пользуется и упражнение `talk`), `exercises/` (свой раздел),
`components/PresenceBar.vue` и `composables/useLive.js` (присутствие по всему приложению).

Правило: код, который нужен **только** редактору, живёт здесь; если он понадобился ещё кому-то — выносим наружу.
