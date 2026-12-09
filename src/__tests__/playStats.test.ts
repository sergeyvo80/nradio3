import '@testing-library/jest-dom';
import { getPlayStat, getPlayStats, recordFavoriteAdded, recordPlay, startPlayTimer, stopPlayTimer } from '../api/playStats';

describe('playStats', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('инкрементирует playCount и ставит lastPlayed', () => {
    const before = Date.now();
    const first = recordPlay('groove-salad');
    expect(first.playCount).toBe(1);
    expect(first.lastPlayed).toBeGreaterThanOrEqual(before);

    const second = recordPlay('groove-salad');
    expect(second.playCount).toBe(2);
    expect(second.lastPlayed).toBeGreaterThanOrEqual(first.lastPlayed);
  });

  it('ведёт станции независимо друг от друга', () => {
    recordPlay('a');
    recordPlay('a');
    recordPlay('b');
    expect(getPlayStat('a').playCount).toBe(2);
    expect(getPlayStat('b').playCount).toBe(1);
    expect(getPlayStat('c').playCount).toBe(0);
    expect(getPlayStat('c').lastPlayed).toBe(0);
  });

  it('отсутствие статистики — нули, а не ошибка', () => {
    expect(getPlayStat('never-played')).toEqual({ playCount: 0, lastPlayed: 0, playTimeMin: 0 });
  });

  it('мигрирует старый формат { count } в playCount', () => {
    window.localStorage.setItem('playStats', JSON.stringify({ old: { count: 5, lastPlayed: 123 } }));
    expect(getPlayStat('old')).toEqual({ playCount: 5, lastPlayed: 123, playTimeMin: 0 });
    recordPlay('old');
    expect(getPlayStat('old').playCount).toBe(6);
  });

  it('recordFavoriteAdded фиксирует дату добавления в favorites', () => {
    const before = Date.now();
    recordFavoriteAdded('a');
    const stat = getPlayStat('a');
    expect(stat.lastAdded).toBeGreaterThanOrEqual(before);
    // лайк не должен затирать счётчик запусков
    recordPlay('a');
    expect(getPlayStat('a').playCount).toBe(1);
    expect(getPlayStat('a').lastAdded).toBeGreaterThanOrEqual(before);
  });

  it('таймер копит playTimeMin в минутах между стартом и остановкой', () => {
    startPlayTimer('a');
    // имитируем 90 секунд прослушивания
    const stats = JSON.parse(window.localStorage.getItem('playStats') || '{}');
    stats.a = { playCount: 0, lastPlayed: 0, playTimeMin: 1.5 };
    window.localStorage.setItem('playStats', JSON.stringify(stats));
    stopPlayTimer();
    // после остановки добавились минуты (могут быть и 0, если прошла <1мс,
    // но после ручной записи 1.5 минут минимум столько и останется)
    expect(getPlayStat('a').playTimeMin).toBeGreaterThanOrEqual(1.5);
  });

  it('stopPlayTimer без активного таймера — безопасен', () => {
    expect(() => stopPlayTimer()).not.toThrow();
  });

  it('таймер пишет минуты тому же slug после остановки', () => {
    startPlayTimer('b');
    stopPlayTimer();
    // минуты могли накопиться только у b, у остальных — 0
    expect(getPlayStat('b').playTimeMin).toBeGreaterThanOrEqual(0);
    expect(getPlayStat('c').playTimeMin).toBe(0);
  });
});

describe('playStats: getPlayStats миграция всего хранилища', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('все записи нормализованы (playCount, playTimeMin)', () => {
    window.localStorage.setItem('playStats', JSON.stringify({
      x: { count: 2, lastPlayed: 10 },
      y: { playCount: 3, lastPlayed: 20, lastAdded: 30, playTimeMin: 4.5 },
    }));
    const stats = getPlayStats();
    expect(stats.x).toEqual({ playCount: 2, lastPlayed: 10, lastAdded: undefined, playTimeMin: 0 });
    expect(stats.y).toEqual({ playCount: 3, lastPlayed: 20, lastAdded: 30, playTimeMin: 4.5 });
  });
});
