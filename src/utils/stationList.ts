import StationInterface from '@/types/StationInterface';
import { getPlayStats } from '@/api/playStats';
import { isStationNew, partitionNew } from './newStations';

// режимы сортировки списков станций (см. StationSelectorList / SortMenu):
// default — исходный порядок каталога, tags — по первому тегу,
// last — по последнему проигрыванию, most — по числу проигрываний,
// time — по времени эфира (Listening time), alpha — по названию
export type SortMode = 'default' | 'tags' | 'last' | 'lastAdded' | 'most' | 'time' | 'alpha';

// сравнение по названию — общий tiebreak всех сортировок
const byTitle = (a: StationInterface, b: StationInterface) => a.title.localeCompare(b.title);

// применяет режим сортировки к КОПИИ списка (default — как есть);
// статистика проигрываний читается один раз на сортировку
export const sortStations = (
  list: StationInterface[],
  mode: SortMode,
  // первый клиентский рендер обязан совпасть с SSR: сервер не знает
  // localStorage — до гидрации статистику игнорируем (пустой порядок)
  options?: { ignoreStats?: boolean },
): StationInterface[] => {
  if (mode === 'default') return list;

  const stats = options?.ignoreStats ? {} : getPlayStats();
  const last = (s: StationInterface) => stats[s.slug]?.lastPlayed || 0;
  const count = (s: StationInterface) => stats[s.slug]?.playCount || 0;

  return [...list].sort((a, b) => {
    if (mode === 'tags') {
      const ta = (a.tags?.[0] || '').toLowerCase();
      const tb = (b.tags?.[0] || '').toLowerCase();
      if (ta !== tb) return ta.localeCompare(tb);
      return byTitle(a, b);
    }
    if (mode === 'last') return (last(b) - last(a)) || byTitle(a, b);
    // время эфира (Listening time): накопленные минуты + НЕЗАКРЫТЫЙ
    // отрезок текущей сессии (listeningSince) — иначе список двигается
    // только раз в минуту, когда таймер пишет в хранилище
    if (mode === 'time') {
      const mins = (s: StationInterface) => {
        const stat = stats[s.slug];
        if (!stat) return 0;
        const live = stat.listeningSince
          ? Math.max(0, (Date.now() - stat.listeningSince) / 60000)
          : 0;
        return (stat.playTimeMin || 0) + live;
      };
      return (mins(b) - mins(a)) || byTitle(a, b);
    }
    // «недавно добавленные» в favorites: по lastAdded, без даты — в конец
    if (mode === 'lastAdded') {
      const added = (s: StationInterface) => stats[s.slug]?.lastAdded || 0;
      return (added(b) - added(a)) || byTitle(a, b);
    }
    if (mode === 'most') return (count(b) - count(a)) || byTitle(a, b);
    return byTitle(a, b);
  });
};

// фильтр по тегам: станция остаётся, если у неё есть хоть один выбранный
// тег; пустой выбор ничего не отфильтровывает
export const filterByTags = (
  list: StationInterface[],
  selectedTags: string[],
): StationInterface[] => {
  if (selectedTags.length === 0) return list;
  return list.filter((station) => (station.tags || []).some((tag) => selectedTags.includes(tag)));
};

// каталог тегов списка: [{ tag, count }], по алфавиту — для попапа фильтра
export const collectTagOptions = (
  list: StationInterface[],
): Array<{ tag: string; count: number }> => {
  const counts = new Map<string, number>();
  list.forEach((station) => (station.tags || []).forEach((tag) => {
    counts.set(tag, (counts.get(tag) || 0) + 1);
  }));
  return Array.from(counts, ([tag, count]) => ({ tag, count }))
    .sort((a, b) => a.tag.localeCompare(b.tag));
};
