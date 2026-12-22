import stationsData from '@/data/stations.json';

// мета-описание: число станций — из каталога (не константа, чтобы
// не протухало при добавлении станций; json читается синхронно)
const STATIONS_COUNT = (stationsData as unknown[]).length;

export const META_DESCRIPTION = `FM0 is a free online radio: ${STATIONS_COUNT} stations — chillout, techno, house, drum and bass, psybient, rock, jazz. Favorites, Winamp-style audio visualizer, no registration.`;

export const META_TITLE = 'FM0 · online radio';

// базовый URL продакшена (canonical, og:url, sitemap): Vercel-переменная
// BASE_URL, локально — прод-домен
export const getBaseUrl = (): string => process.env.BASE_URL || 'https://fm0.app';
