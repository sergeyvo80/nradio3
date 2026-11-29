import { getLocalStorage, setLocalStorage } from './localStorage';

// статистика проигрываний станций: живёт в localStorage('playStats'),
// объект { [slug]: { count: число запусков, lastPlayed: время последнего
// старта (epoch ms) } }; запись делается при каждом фактическом старте
// звука (переход плеера в состояние Playing), см. NRadioContainer
export const PLAY_STATS_KEY = 'playStats';

export interface PlayStat {
  count: number;
  lastPlayed: number;
}

type PlayStats = Record<string, PlayStat>;

export const getPlayStats = (): PlayStats =>
  getLocalStorage<PlayStats>(PLAY_STATS_KEY, {}) || {};

export const getPlayStat = (slug: string): PlayStat =>
  getPlayStats()[slug] || { count: 0, lastPlayed: 0 };

export const recordPlay = (slug: string): PlayStat => {
  const stats = getPlayStats();
  const stat: PlayStat = {
    count: (stats[slug]?.count || 0) + 1,
    lastPlayed: Date.now(),
  };
  stats[slug] = stat;
  setLocalStorage(PLAY_STATS_KEY, stats);
  return stat;
};
