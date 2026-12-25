import ColorsInterface from '@/types/ColorsInterface';

import { applyCustomColors } from './customTheme';
import { persistThemeVars } from './themeVars';

// Темы продукта (см. макет public/design-mockup.html):
// - winamp   — классический Winamp 2.x (Bento): сине-серые панели, зелёный
//              LED-дисплей, золотистый текст
// - yaru     — современный Ubuntu (Yaru): графитово-фиолетовый, оранжевый акцент
// - aurora   — классический терминал Ubuntu: фиолетовый #300A24, тёплый оранжевый
// - midnight — глубокий индиго-нави, серебряный акцент (лого/play), орхидея для лайков
// - forest   — тёмно-зелёный (лесная хвоя): мятный акцент (лого/play), лайм для лайков
// - day      — светлая нейтральная: оранжевый акцент Yaru, тёмно-зелёный для лайков
// - sage     — светло-зелёная (шалфей), парная к forest: тёмно-зелёный акцент, оливковый лайм
// - gigachat — глубокий тёмно-синий (GigaChat): сине-фиолетовый акцент, бирюзовый лайк
// - custom   — произвольная тема через пикер цвета (colorState в localStorage)
// Переключение — в меню «⋮» шапки (ThemeSwitcher), выбор хранится в localStorage('theme').

export const THEME_KEY = 'theme';
export type ThemeName = 'yaru' | 'aurora' | 'midnight' | 'forest' | 'day' | 'sage' | 'gigachat' | 'winamp' | 'custom';
export const THEME_EVENT = 'nr-theme-change';

// палитры named-тем (нужны переключателю: свотч цвета в кнопке темы)
export const THEMES: Record<Exclude<ThemeName, 'custom'>, ColorsInterface> = {
  yaru: {
    '--bg-color': '#1B1922',
    '--second-bg-color': '#26232E',
    '--border-color': '#322E3D',
    '--current-color': '#E95420',
    '--shadow-color': '#0000008c',
    '--error-bg-color': '#250201',
    '--error-border-color': '#540C06',
    '--error-color': '#E98380',
    '--color': '#F4F2F7',
    '--item-color': '#F4F2F7',
    '--link-color': '#F4F2F7',
    '--visited-color': '#C9C5D4',
    '--positive-color': '#33D17A',
  },
  aurora: {
    '--bg-color': '#300A24',
    '--second-bg-color': '#3D2140',
    '--border-color': '#4A2C4D',
    '--current-color': '#F5894B',
    '--shadow-color': '#12010F',
    '--error-bg-color': '#2E0406',
    '--error-border-color': '#5C0A08',
    '--error-color': '#E98380',
    '--color': '#F3EDEA',
    '--item-color': '#F3EDEA',
    '--link-color': '#F3EDEA',
    '--visited-color': '#D8BFD3',
    '--positive-color': '#8AE234',
  },
  midnight: {
    // глубокий индиго-нави + серебро + орхидея (по референсу пользователя)
    '--bg-color': '#0C1134',
    '--second-bg-color': '#131A45',
    // насыщенный синий: нелайкнутые звёзды и разделители
    '--border-color': '#2E3AB8',
    // серебро: лого, FM0, play, планка текущей станции
    '--current-color': '#BCC1CC',
    '--shadow-color': '#0508178c',
    '--error-bg-color': '#2C0A33',
    '--error-border-color': '#5E1A62',
    '--error-color': '#E983C8',
    '--color': '#C9CCD4',
    '--item-color': '#C9CCD4',
    '--link-color': '#C9CCD4',
    '--visited-color': '#8F93C9',
    // орхидея: лайкнутые звёзды, подписи станций, версия в меню
    '--positive-color': '#D26BD3',
  },
  forest: {
    // тёмно-зелёный: хвойный фон + мятный акцент + лайм (по мотивам midnight:
    // та же структура контрастов, зелёная гамма)
    '--bg-color': '#0A1B12',
    '--second-bg-color': '#10261A',
    // приглушённый хвойный зелёный: нелайкнутые звёзды и разделители
    '--border-color': '#2F5A3E',
    // мята: лого, FM0, play, планка текущей станции
    '--current-color': '#4ED88C',
    '--shadow-color': '#04120B8c',
    '--error-bg-color': '#2A0D06',
    '--error-border-color': '#5C1A0A',
    '--error-color': '#E9987F',
    '--color': '#C8D8CC',
    '--item-color': '#C8D8CC',
    '--link-color': '#C8D8CC',
    '--visited-color': '#8FB39B',
    // лайм: лайкнутые звёзды, подписи станций, версия в меню
    '--positive-color': '#B4E34F',
  },
  day: {
    // светлая нейтральная: светлый фон + тёмный текст; акцент — фирменный
    // оранжевый Yaru; на светлом фоне positive темнее (читаемость 9-11px текста)
    '--bg-color': '#F3F2F6',
    '--second-bg-color': '#FFFFFF',
    // светло-серый: нелайкнутые звёзды и разделители
    '--border-color': '#D9D6E0',
    // оранжевый: лого, FM0, play, планка текущей станции
    '--current-color': '#E95420',
    '--shadow-color': '#00000026',
    '--error-bg-color': '#FBE9E7',
    '--error-border-color': '#E6B0AC',
    '--error-color': '#A32014',
    '--color': '#26232E',
    '--item-color': '#26232E',
    '--link-color': '#26232E',
    '--visited-color': '#726E7E',
    // тёмно-зелёный: лайкнутые звёзды, подписи станций, версия в меню
    '--positive-color': '#1E8E4E',
  },
  sage: {
    // светло-зелёная, парная к forest: шалфейный фон, тёмно-зелёный акцент,
    // оливковый лайм для лайков
    '--bg-color': '#EAF1E8',
    '--second-bg-color': '#FFFFFF',
    // приглушённый шалфейный: нелайкнутые звёзды и разделители
    '--border-color': '#C2D4C0',
    // тёмно-зелёный: лого, FM0, play, планка текущей станции
    '--current-color': '#1F8A50',
    '--shadow-color': '#0000001a',
    '--error-bg-color': '#FBEAE4',
    '--error-border-color': '#E0B4A8',
    '--error-color': '#A33018',
    '--color': '#232D24',
    '--item-color': '#232D24',
    '--link-color': '#232D24',
    '--visited-color': '#6E8272',
    // оливковый (тёмный лайм): лайкнутые звёзды, подписи, версия
    '--positive-color': '#5F7F1D',
  },
  gigachat: {
    // глубокий тёмно-синий (GigaChat): сине-фиолетовый акцент, бирюзовый лайк
    '--bg-color': '#0D0F1A',
    '--second-bg-color': '#161928',
    // приглушённый сине-фиолетовый: нелайкнутые звёзды и разделители
    '--border-color': '#2A2D4A',
    // сине-фиолетовый: лого, FM0, play, планка текущей станции
    '--current-color': '#7B61FF',
    '--shadow-color': '#05060D8c',
    '--error-bg-color': '#2A0D14',
    '--error-border-color': '#5C1A2E',
    '--error-color': '#E980A0',
    '--color': '#D0D2E0',
    '--item-color': '#D0D2E0',
    '--link-color': '#D0D2E0',
    '--visited-color': '#8F93B0',
    // бирюзовый: лайкнутые звёзды, подписи станций, версия в меню
    '--positive-color': '#3CE0C8',
  },
  winamp: {
    // классический Winamp 2.x (Bento): тёмные сине-серые панели, зелёный
    // «цифровой» LED-дисплей (лого/FM0/play), золотистые заголовки станций
    // и янтарные теги — как титульные надписи скина
    '--bg-color': '#15191D',
    '--second-bg-color': '#242B31',
    // приглушённый сине-серый бордер, как рамки Bento
    '--border-color': '#3A4650',
    // зелёный LED: лого, FM0, play, планка текущей станции
    '--current-color': '#00E17D',
    '--shadow-color': '#00000090',
    '--error-bg-color': '#2E0D0D',
    '--error-border-color': '#5C1E1E',
    '--error-color': '#E98A8A',
    // золотистые заголовки (названия станций — как дисплей песни)
    '--color': '#D8CFB8',
    '--item-color': '#D8CFB8',
    // названия станций — тёплое золото (сильнее, чем item)
    '--link-color': '#E8D9A8',
    '--visited-color': '#9BA6A3',
    // LED-грин: лайкнутые звёзды, подписи станций, версия в меню
    '--positive-color': '#3BE08B',
  },
};

// применяет набор переменных темы на корень документа
export const applyColors = (colors: ColorsInterface): void => {
  for (const name in colors) {
    document.documentElement.style.setProperty(name, colors[name as keyof ColorsInterface]);
  }
  // снимок для восстановления темы до первой отрисовки (см. themeVars.ts)
  persistThemeVars();
};

// Последняя custom-тема пикера (объект colorFull из react-color).
// Пишется пикером при каждом изменении цвета и НЕ удаляется при выборе
// named-темы — поэтому custom остаётся в списке селектора и его можно
// выбрать повторно (в отличие от colorState, который setTheme снимает).
export const CUSTOM_KEY = 'customTheme';

export interface CustomColorFullInterface {
  hex: string;
  rgb: { r: number; g: number; b: number; a?: number };
}

// сохранённая custom-тема (colorFull) или null
export const getCustomColorFull = (): CustomColorFullInterface | null => {
  try {
    const saved = JSON.parse(window.localStorage.getItem(CUSTOM_KEY) || 'null');
    if (saved && typeof saved.hex === 'string') {
      return saved as CustomColorFullInterface;
    }
  } catch {
    // нет localStorage / битый JSON
  }
  return null;
};

// повторное включение сохранённой custom-темы (из селектора тем):
// восстанавливает colorState (на перезагрузке её поднимет пикер,
// getTheme увидит 'custom') и сразу применяет схему
export const setCustomTheme = (): boolean => {
  const colorFull = getCustomColorFull();
  if (!colorFull?.hex) {
    return false;
  }
  try {
    window.localStorage.setItem(
      'colorState',
      JSON.stringify({ colorHex: colorFull.hex, color: colorFull.rgb, colorFull })
    );
  } catch {
    // нет localStorage
  }
  applyCustomColors(colorFull.hex);
  window.dispatchEvent(new Event(THEME_EVENT));
  return true;
};

// активная тема: named-тема из localStorage, либо custom,
// если в localStorage('colorState') сохранён произвольный цвет пикера
export const getTheme = (): ThemeName => {
  try {
    const colorState = window.localStorage.getItem('colorState');
    if (colorState && JSON.parse(colorState)?.colorFull) {
      return 'custom';
    }
    const saved = window.localStorage.getItem(THEME_KEY);
    if (saved && ['yaru', 'aurora', 'midnight', 'forest', 'day', 'sage', 'gigachat', 'winamp'].includes(saved)) {
      return saved as ThemeName;
    }
  } catch {
    // нет localStorage — дефолт
  }
  return 'forest';
};

// включает named-тему (или только помечает custom — цвета уже применены пикером)
export const setTheme = (name: ThemeName): void => {
  if (name !== 'custom') {
    try {
      window.localStorage.setItem(THEME_KEY, name);
      // custom-цвет пикера больше не актуален — снимаем его
      window.localStorage.removeItem('colorState');
    } catch {
      // нет localStorage
    }
    applyColors(THEMES[name]);
  }
  window.dispatchEvent(new Event(THEME_EVENT));
};

// при старте приложения: восстановить выбранную тему. Для custom применяем
// схему из сохранённого цвета ('customTheme') — пикер в закрытом меню
// не смонтирован, полагаться на его рестор-эффект нельзя
export const initTheme = (): void => {
  const theme = getTheme();
  if (theme !== 'custom') {
    applyColors(THEMES[theme]);
    return;
  }
  const colorFull = getCustomColorFull();
  if (colorFull?.hex) {
    applyCustomColors(colorFull.hex);
  }
};
