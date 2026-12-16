import '@testing-library/jest-dom';
import { collectTagOptions, filterByTags, sortStations } from '../utils/stationList';
import StationInterface from '@/types/StationInterface';

// фабрика станций фикстур: slug обязателен, остальное — типичные значения
const mk = (slug: string, title?: string, tags: string[] = [], stat?: { count?: number; lastPlayed?: number }): StationInterface => ({
  slug,
  title: title || slug,
  dateAdded: '2026-11-28',
  dateUpdated: '2026-11-28',
  bitrate: '128',
  tags,
  stream: `https://example.com/${slug}.mp3`,
  ...(stat ? {} : {}),
});
// статистика проигрываний хранится отдельно (localStorage) — здесь мокаем через
// поля, которые sortStations читает из playStats: подменяем getPlayStats? Нет —
// модуль читает localStorage напрямую, поэтому пишем туда.
import { setLocalStorage } from '../api/localStorage';

const setStats = (stats: Record<string, { count?: number; playCount?: number; lastPlayed?: number; lastAdded?: number; playTimeMin?: number }>) =>
  setLocalStorage('playStats', stats);

beforeEach(() => {
  window.localStorage.clear();
});

describe('filterByTags', () => {
  const list = [
    mk('a', 'A', ['rock']),
    mk('b', 'B', ['jazz', 'soul']),
    mk('c', 'C', ['pop']),
  ];

  it('пустой выбор ничего не фильтрует', () => {
    expect(filterByTags(list, [])).toHaveLength(3);
  });

  it('остаётся станция с хоть одним выбранным тегом (мультивыбор = OR)', () => {
    expect(filterByTags(list, ['jazz']).map((s) => s.slug)).toEqual(['b']);
    expect(filterByTags(list, ['rock', 'pop']).map((s) => s.slug)).toEqual(['a', 'c']);
  });

  it('станции без тегов скрываются при активном фильтре', () => {
    const noTags = [...list, mk('d', 'D', [])];
    expect(filterByTags(noTags, ['rock']).map((s) => s.slug)).toEqual(['a']);
  });
});

describe('collectTagOptions', () => {
  it('считает станции по тегам и сортирует по алфавиту', () => {
    const options = collectTagOptions([
      mk('a', 'A', ['zeta', 'alpha']),
      mk('b', 'B', ['zeta']),
    ]);
    expect(options).toEqual([
      { tag: 'alpha', count: 1 },
      { tag: 'zeta', count: 2 },
    ]);
  });
});

describe('sortStations', () => {
  const list = [
    mk('drum', 'Drum & Bass'),
    mk('acid', 'Acid Jazz'),
    mk('old', 'Oldies'),
  ];

  it('default — исходный порядок каталога', () => {
    expect(sortStations(list, 'default').map((s) => s.slug)).toEqual(['drum', 'acid', 'old']);
  });

  it('alpha — по названию', () => {
    expect(sortStations(list, 'alpha').map((s) => s.slug)).toEqual(['acid', 'drum', 'old']);
  });

  it('tags — по первому тегу, tiebreak по названию', () => {
    const withTags = [mk('d1', 'D1', ['rock']), mk('j1', 'J1', ['jazz']), mk('r1', 'R1', ['rock', 'z'])];
    expect(sortStations(withTags, 'tags').map((s) => s.slug)).toEqual(['j1', 'd1', 'r1']);
  });

  it('last — по последнему проигрыванию (свежие сверху), tiebreak по названию', () => {
    setStats({
      old: { count: 5, lastPlayed: 100 },
      acid: { count: 1, lastPlayed: 300 },
    });
    // old играл давно, acid свежее, drum не играл вовсе (0 — в конец)
    expect(sortStations(list, 'last').map((s) => s.slug)).toEqual(['acid', 'old', 'drum']);
  });

  it('most — по числу проигрываний', () => {
    setStats({
      old: { count: 2, lastPlayed: 100 },
      acid: { count: 9, lastPlayed: 50 },
    });
    expect(sortStations(list, 'most').map((s) => s.slug)).toEqual(['acid', 'old', 'drum']);
  });

  it('time — по времени эфира (playTimeMin), без статистики — в конец', () => {
    setStats({
      old: { playTimeMin: 12 },
      acid: { playTimeMin: 95 },
    });
    // acid слушали дольше всех, old меньше, drum не слушали вовсе (0 — в конец)
    expect(sortStations(list, 'time').map((s) => s.slug)).toEqual(['acid', 'old', 'drum']);
  });

  it('lastAdded — по времени добавления в favorites, без даты — в конец', () => {
    setStats({
      old: { lastAdded: 100 },
      acid: { lastAdded: 300 },
    });
    expect(sortStations(list, 'lastAdded').map((s) => s.slug)).toEqual(['acid', 'old', 'drum']);
  });

  it('исходный список не мутирует', () => {
    sortStations(list, 'alpha');
    expect(list.map((s) => s.slug)).toEqual(['drum', 'acid', 'old']);
  });
});
