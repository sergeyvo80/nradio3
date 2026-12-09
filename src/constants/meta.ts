export const META_TITLE = 'FM0 · online radio';
export const META_DESCRIPTION = 'FM0 is a free online radio: 126 stations — chillout, techno, house, drum and bass, psybient, rock, jazz. Favorites, Winamp-style audio visualizer, no registration.';

// базовый адрес сайта: из env (на Vercel), с фолбэком на боевой домен —
// локальные сборки без BASE_URL не должны запекать 'undefined' в canonical
export const getBaseUrl = (): string => process.env.BASE_URL || 'https://fm0.app';
