import { getLocalStorage, setLocalStorage } from './localStorage';

// статистика станций: живёт в localStorage('playStats'),
// объект { [slug]: { playCount, lastPlayed, lastAdded, playTimeMin } }:
// - playCount   — количество запусков станции (+1 на каждый фактический
//                 старт звука, по токену, см. NRadioContainer);
// - lastPlayed  — время последнего старта (epoch ms);
// - lastAdded   — время добавления в favorites (epoch ms), пишется при лайке;
// - playTimeMin — накопленное время проигрывания в МИНУТАХ (float):
//                 таймер стартует вместе со звуком, остановка — пауза,
//                 смена станции или уход со страницы.
// Старый формат { count } мигрирует в playCount при чтении.
export const PLAY_STATS_KEY = 'playStats';

export interface PlayStat {
  playCount: number;
  lastPlayed: number;
  lastAdded?: number;
  playTimeMin: number;
}

type PlayStats = Record<string, PlayStat>;

// нормализация записи (миграция старого поля count -> playCount)
const normalize = (raw: Partial<PlayStat> & { count?: number } | undefined): PlayStat => ({
  playCount: raw?.playCount ?? raw?.count ?? 0,
  lastPlayed: raw?.lastPlayed ?? 0,
  lastAdded: raw?.lastAdded,
  playTimeMin: raw?.playTimeMin ?? 0,
});

export const getPlayStats = (): PlayStats => {
  const raw = getLocalStorage<Record<string, PlayStat & { count?: number }>>(PLAY_STATS_KEY, {}) || {};
  const stats: PlayStats = {};
  Object.keys(raw).forEach((slug) => {
    stats[slug] = normalize(raw[slug]);
  });
  return stats;
};

export const getPlayStat = (slug: string): PlayStat =>
  getPlayStats()[slug] || { playCount: 0, lastPlayed: 0, playTimeMin: 0 };

// ЖИВАЯ статистика: то, что в хранилище + текущий незакрытый отрезок
// прослушивания (если таймер активен для этого слага). Для интерфейса —
// «время эфира» растёт на экране, не дожидаясь минутной записи
export const getLiveStat = (slug: string): PlayStat => {
  const stat = getPlayStat(slug);
  if (activeTimer && activeTimer.slug === slug) {
    const elapsedMin = (Date.now() - activeTimer.startedAt) / 60000;
    if (elapsedMin > 0) stat.playTimeMin += elapsedMin;
    stat.lastPlayed = Math.max(stat.lastPlayed, activeTimer.startedAt);
  }
  return stat;
};

// фиксация добавления в favorites (вызывается из likeMutate при лайке)
export const recordFavoriteAdded = (slug: string): void => {
  const stats = getPlayStats();
  stats[slug] = { ...normalize(stats[slug]), lastAdded: Date.now() };
  setLocalStorage(PLAY_STATS_KEY, stats);
};

// +1 запуск и отметка времени последнего старта
export const recordPlay = (slug: string): PlayStat => {
  const stats = getPlayStats();
  const stat: PlayStat = {
    ...normalize(stats[slug]),
    playCount: (stats[slug]?.playCount ?? 0) + 1,
    lastPlayed: Date.now(),
  };
  stats[slug] = stat;
  setLocalStorage(PLAY_STATS_KEY, stats);
  return stat;
};

// таймер проигрывания: активен один поток за раз (хранится в модуле).
// Интервал минутного тика держит КОМПОНЕНТ (он знает реальное состояние
// Playing) — так тик не переживает умершие потоки
let activeTimer: { slug: string; startedAt: number } | null = null;

// звук пошёл — начинаем копить время станции
export const startPlayTimer = (slug: string): void => {
  stopPlayTimer();
  activeTimer = { slug, startedAt: Date.now() };
};

// минутный тик: сбрасывает накопленный отрезок в playTimeMin
// и обновляет lastPlayed — раз в минуту, пока станция играет
export const tickPlayTimer = (slug: string): void => {
  if (!activeTimer || activeTimer.slug !== slug) return;
  const now = Date.now();
  const elapsedMin = (now - activeTimer.startedAt) / 60000;
  activeTimer.startedAt = now;
  if (elapsedMin <= 0) return;
  const stats = getPlayStats();
  const stat = normalize(stats[slug]);
  stat.playTimeMin += elapsedMin;
  stat.lastPlayed = now;
  stats[slug] = stat;
  setLocalStorage(PLAY_STATS_KEY, stats);
};

// звук остановился (пауза, смена станции, уход) — сбрасываем накопленное
export const stopPlayTimer = (): void => {
  if (!activeTimer) return;
  const { slug, startedAt } = activeTimer;
  activeTimer = null;
  const elapsedMin = (Date.now() - startedAt) / 60000;
  if (elapsedMin <= 0) return;
  const stats = getPlayStats();
  const stat = normalize(stats[slug]);
  stat.playTimeMin += elapsedMin;
  stats[slug] = stat;
  setLocalStorage(PLAY_STATS_KEY, stats);
};
