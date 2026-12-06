import '@testing-library/jest-dom';
import { isStationNew, partitionNew } from '../utils/newStations';
import StationInterface from '@/types/StationInterface';

// «сейчас» фиксируем, чтобы тесты не зависели от времени запуска
const NOW = Date.parse('2026-11-30T12:00:00Z');

const mk = (slug: string, dateAdded: string, title?: string): StationInterface => ({
  slug,
  title: title || slug,
  dateAdded,
  dateUpdated: dateAdded,
  bitrate: '128',
  tags: [],
  stream: 'https://example.com/stream',
});

describe('isStationNew', () => {
  it('добавленная час назад — новая', () => {
    expect(isStationNew(mk('a', '2026-11-30T11:00:00Z'), NOW)).toBe(true);
  });

  it('добавленная ровно неделю назад — ещё новая (граница включена)', () => {
    expect(isStationNew(mk('b', '2026-11-23T12:00:00Z'), NOW)).toBe(true);
  });

  it('добавленная на секунду больше недели назад — уже не новая', () => {
    expect(isStationNew(mk('c', '2026-11-23T11:59:59Z'), NOW)).toBe(false);
  });

  it('кривая/пустая дата — не новая', () => {
    expect(isStationNew(mk('d', ''), NOW)).toBe(false);
    expect(isStationNew(mk('e', 'not-a-date'), NOW)).toBe(false);
  });
});

describe('partitionNew', () => {
  const NOW = Date.parse('2026-11-30T12:00:00Z');

  it('новые — отдельным блоком, свежие добавленные первыми', () => {
    const [fresh, rest] = partitionNew([
      mk('old', '2026-11-01T00:00:00Z', 'Old'),
      mk('fresh2', '2026-11-30T10:00:00Z', 'Fresh 2'),
      mk('fresh1', '2026-11-30T11:00:00Z', 'Fresh 1'),
    ], NOW);
    expect(fresh.map((s) => s.slug)).toEqual(['fresh1', 'fresh2']);
    expect(rest.map((s) => s.slug)).toEqual(['old']);
  });

  it('если новых нет — блок пуст, список не тронут', () => {
    const [fresh, rest] = partitionNew([
      mk('a', '2026-01-01T00:00:00Z'),
      mk('b', '2026-01-02T00:00:00Z'),
    ], NOW);
    expect(fresh).toHaveLength(0);
    expect(rest.map((s) => s.slug)).toEqual(['a', 'b']);
  });
});
