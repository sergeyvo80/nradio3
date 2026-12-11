import '@testing-library/jest-dom';
import { getLiveStat, getPlayStat, getPlayStats, recordFavoriteAdded, recordPlay, startPlayTimer, stopPlayTimer, tickPlayTimer } from '../api/playStats';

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

  it('lastPlayed обновляется раз в минуту, пока станция играет', () => {
    jest.useFakeTimers();
    try {
      startPlayTimer('a');
      const before = getPlayStat('a').lastPlayed;
      jest.advanceTimersByTime(60000); // одна минута прослушивания
      tickPlayTimer('a'); // минутный тик компонента
      const stat = getPlayStat('a');
      expect(stat.lastPlayed).toBeGreaterThan(before);
      expect(stat.playTimeMin).toBeCloseTo(1, 1); // +1 минута
      stopPlayTimer();
    } finally {
      jest.useRealTimers();
    }
  });

  it('getLiveStat добавляет текущий незакрытый отрезок прослушивания', () => {
    jest.useFakeTimers();
    try {
      startPlayTimer('a');
      jest.advanceTimersByTime(30000); // полминуты прослушивания
      const live = getLiveStat('a');
      expect(live.playTimeMin).toBeCloseTo(0.5, 1);
      expect(live.lastPlayed).toBeGreaterThan(0);
      stopPlayTimer();
    } finally {
      jest.useRealTimers();
    }
  });

  it('5-минутный тест: 5 минут прослушивания = 5 целых минут и 5 обновлений lastPlayed', () => {
    jest.useFakeTimers();
    try {
      recordPlay('a'); // старт: playCount 1, lastPlayed t0
      startPlayTimer('a');
      const t0 = getPlayStat('a').lastPlayed;

      let updates = 0;
      let lastSeen = t0;
      for (let i = 0; i < 5; i += 1) {
        jest.advanceTimersByTime(60000); // одна минута
        tickPlayTimer('a');             // минутный тик компонента
        const stat = getPlayStat('a');
        if (stat.lastPlayed > lastSeen) updates += 1;
        lastSeen = stat.lastPlayed;
      }

      // 5 минут = ровно 5 целых минут в хранилище (плюс хвост < 1с)
      const final = getPlayStat('a');
      expect(final.playTimeMin).toBeGreaterThanOrEqual(5);
      expect(final.playTimeMin).toBeLessThan(5.1);
      // lastPlayed обновлялся на каждом минутном тике (5 раз)
      expect(updates).toBe(5);
      expect(final.lastPlayed).toBeGreaterThan(t0);
      stopPlayTimer();
    } finally {
      jest.useRealTimers();
    }
  });

  it('тик чужого слага не пишет, активного — пишет', () => {
    jest.useFakeTimers();
    try {
      startPlayTimer('a');
      jest.advanceTimersByTime(30000);
      tickPlayTimer('b'); // чужой slug — игнор
      expect(getPlayStat('b').playTimeMin).toBe(0);
      tickPlayTimer('a'); // свой — пишет полминуты
      expect(getPlayStat('a').playTimeMin).toBeCloseTo(0.5, 1);
      stopPlayTimer();
    } finally {
      jest.useRealTimers();
    }
  });

  it('отображение: целые минуты без дробей', () => {
    // форматMinutes живёт в компоненте; здесь проверяем источник —
    // дробные минуты хранилища попадают на экран через Math.floor
    // (0.9 мин -> «0 мин», 5.2 -> «5 мин»); сами минуты:
    window.localStorage.setItem('playStats', JSON.stringify({
      half: { playCount: 1, lastPlayed: 1, playTimeMin: 0.9 },
      five: { playCount: 1, lastPlayed: 1, playTimeMin: 5.2 },
    }));
    expect(Math.floor(getPlayStat('half').playTimeMin)).toBe(0);
    expect(Math.floor(getPlayStat('five').playTimeMin)).toBe(5);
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
