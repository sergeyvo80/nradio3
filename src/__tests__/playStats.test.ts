import '@testing-library/jest-dom';
import { getPlayStat, recordPlay } from '../api/playStats';

describe('playStats', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('инкрементирует счётчик и ставит lastPlayed', () => {
    const before = Date.now();
    const first = recordPlay('groove-salad');
    expect(first.count).toBe(1);
    expect(first.lastPlayed).toBeGreaterThanOrEqual(before);

    const second = recordPlay('groove-salad');
    expect(second.count).toBe(2);
    expect(second.lastPlayed).toBeGreaterThanOrEqual(first.lastPlayed);
  });

  it('ведёт станции независимо друг от друга', () => {
    recordPlay('a');
    recordPlay('a');
    recordPlay('b');
    expect(getPlayStat('a').count).toBe(2);
    expect(getPlayStat('b').count).toBe(1);
    expect(getPlayStat('c').count).toBe(0);
    expect(getPlayStat('c').lastPlayed).toBe(0);
  });

  it('отсутствие статистики — нули, а не ошибка', () => {
    expect(getPlayStat('never-played')).toEqual({ count: 0, lastPlayed: 0 });
  });
});
