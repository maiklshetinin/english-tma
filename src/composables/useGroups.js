// Группы учеников для экрана: отдельная сущность (stores/groups → server/groups.ts) + подпись по расписанию —
// день и время ближайшего урока группы («Пт 20:00»), уроков нет — «без урока». Общая для панели учеников,
// окна «Кого назначить?» и выбора учеников колоды.
// Урок группы — урок, где 2+ ученика из этой группы (может быть и без кого-то из группы, и с разовым гостем — его добавили
// только в этот урок из карточки урока).
import { computed } from 'vue'
import { DAYS, hh, todayYmd } from '../store/app'
import { useStudentsStore } from '../pages/students/stores/students'
import { useScheduleStore } from '../pages/lessons/stores/schedule'
import { useGroupsStore } from '../stores/groups'
import { byName } from '../utils/order'

/** Уроки группы: 2+ живых ученика из группы (гости не мешают). future — только непроведённые с сегодняшнего дня. */
export function lessonsOfGroup(memberIds, lessons, alive, future = false) {
  const ids = new Set(memberIds), today = todayYmd()
  return lessons.filter((l) => {
    return l.studentIds.filter((id) => alive(id) && ids.has(id)).length > 1 && (!future || (!l.done && l.date >= today))
  })
}

export function useGroups() {
  const studentStore = useStudentsStore(), scheduleStore = useScheduleStore(), groupsStore = useGroupsStore()
  return computed(() => {
    const alive = (id) => !!studentStore.byId(id), today = todayYmd()
    return groupsStore.list.map((g) => {
      const members = g.studentIds.map((id) => studentStore.byId(id)).filter(Boolean).sort((a, b) => byName(a.name, b.name))
      const ls = lessonsOfGroup(g.studentIds, scheduleStore.lessons, alive).sort((a, b) => a.date.localeCompare(b.date) || a.hour - b.hour)
      const next = ls.find((l) => l.date >= today) ?? ls[ls.length - 1]
      const label = next ? `${DAYS[(new Date(next.date + 'T12:00:00Z').getUTCDay() + 6) % 7]} ${hh(next.hour, next.minute)}` : 'без урока'
      return { key: g.id, id: g.id, label, members }
    }).filter((g) => g.members.length).sort((a, b) => a.label.localeCompare(b.label))
  })
}
