// Локализация интерфейса: ru / en.
// Язык по умолчанию берётся из браузера (navigator.language);
// если пользователь выбрал язык руками — он сохраняется в
// localStorage('lang') и переживает перезагрузку.
// Событие LANG_EVENT синхронизирует компоненты (как THEME_EVENT у тем).

export const LANG_KEY = 'lang';
export type Lang = 'ru' | 'en';
export const LANG_EVENT = 'nr-lang-change';

const DICT: Record<Lang, Record<string, string>> = {
  ru: {
    favorites: 'Понравившиеся',
    all: 'Все станции',
    about: 'О проекте',
    newStation: 'Новая станция',
    name: 'Название',
    streamUrl: 'Ссылка на стрим',
    required: 'Обязательное поле',
    add: 'Добавить',
    play: 'Воспроизвести',
    pause: 'Пауза',
    like: 'Добавить в понравившиеся',
    unlike: 'Убрать из понравившихся',
    deleteStation: 'Удалить станцию',
    menu: 'Меню',
    close: 'Закрыть',
    visualizer: 'Визуализатор',
    switchViz: 'Сменить визуализацию',
    home: 'На главную',
    filterTags: 'Фильтр по тегам',
    search: 'Поиск',
    searchPlaceholder: 'Название, теги, радио…',
    of: 'из',
    withoutFavorites: 'Без понравившихся',
    statPlays: 'Запусков',
    statTime: 'Время эфира',
    statAdded: 'Добавлена',
    statLastPlay: 'Последний запуск',
    min: 'мин',
    sec: 'с',
    hours: 'ч',
    sortByTags: 'Сортировать по тегам',
    clear: 'Сбросить',
    nothingFound: 'Ничего не найдено',
    collapse: 'Свернуть',
    locate: 'Показать в списке',
    trackTitles: 'Станция передаёт названия треков',
    expand: 'Развернуть',
    newBadge: 'Новая',
    sortMenu: 'Сортировка',
    sortDefault: 'По умолчанию',
    sortLast: 'По последнему проигрыванию',
    sortTime: 'По времени эфира',
    sortLastAdded: 'Недавно добавленные',
    sortMost: 'По популярности',
    sortAlpha: 'По алфавиту',
    sentLocal: 'Станция добавлена локально и отправлена на сервер для модерации.',
    sentApproved: 'После подтверждения станция будет доступна у всех пользователей.',
    aboutIntro: 'Проект создан для изучения технологий и не несет коммерческих целей.',
    aboutNow: 'Cейчас можно отмечать любимые станции и добавлять новые.',
    aboutVideo: 'Видео презентация работы приложения',
  },
  en: {
    favorites: 'Favorites',
    all: 'All stations',
    about: 'About',
    newStation: 'New station',
    name: 'Name',
    streamUrl: 'Stream URL',
    required: 'Required field',
    add: 'Add',
    play: 'Play',
    pause: 'Pause',
    like: 'Add to favorites',
    unlike: 'Remove from favorites',
    deleteStation: 'Delete station',
    menu: 'Menu',
    close: 'Close',
    visualizer: 'Visualizer',
    switchViz: 'Switch visualization',
    home: 'Home',
    filterTags: 'Tag filter',
    search: 'Search',
    searchPlaceholder: 'Title, tags, station…',
    of: 'of',
    withoutFavorites: 'W/o favorites',
    statPlays: 'Plays',
    statTime: 'Listening time',
    statAdded: 'Added',
    statLastPlay: 'Last played',
    min: 'min',
    sec: 's',
    hours: 'h',
    sortByTags: 'Sort by tags',
    clear: 'Clear',
    nothingFound: 'Nothing found',
    collapse: 'Collapse',
    locate: 'Show in list',
    trackTitles: 'This station provides track titles',
    expand: 'Expand',
    newBadge: 'New',
    sortMenu: 'Sorting',
    sortDefault: 'Default order',
    sortLast: 'Last played',
    sortTime: 'By listening time',
    sortLastAdded: 'Recently favorited',
    sortMost: 'Most played',
    sortAlpha: 'Alphabetical',
    sentLocal: 'The station was added locally and sent to the server for moderation.',
    sentApproved: 'Once approved, the station will be available to all users.',
    aboutIntro: 'This project was created to explore technologies and has no commercial goals.',
    aboutNow: 'For now you can mark favorite stations and add new ones.',
    aboutVideo: 'Video presentation of the app',
  },
};

export type LangKey = keyof typeof DICT['ru'];

// сохранённый выбор приоритетнее, чем язык браузера;
// выбор руками не пишем в localStorage — браузерная настройка живая
export const getLang = (): Lang => {
  try {
    const saved = window.localStorage.getItem(LANG_KEY);
    if (saved === 'ru' || saved === 'en') {
      return saved;
    }
  } catch {
    // нет localStorage
  }
  try {
    if (navigator.language?.toLowerCase().startsWith('ru')) {
      return 'ru';
    }
  } catch {
    // нет navigator
  }
  return 'en';
};

// выбор пользователя: сохраняем и оповещаем подписчиков
export const setLang = (lang: Lang): void => {
  try {
    window.localStorage.setItem(LANG_KEY, lang);
  } catch {
    // нет localStorage
  }
  window.dispatchEvent(new Event(LANG_EVENT));
};

export const translate = (lang: Lang, key: LangKey): string => DICT[lang][key];
