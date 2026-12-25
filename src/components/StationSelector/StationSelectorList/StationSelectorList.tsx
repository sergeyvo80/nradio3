import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faArrowDownAZ, faChevronDown, faFilter, faTags } from '@fortawesome/free-solid-svg-icons';

import StationInterface from '@/types/StationInterface';
import PlayerStateEnum from '@/types/PlayerStateEnum';
import useLang from '@/hooks/useLang';
import { getLocalStorage, setLocalStorage } from '@/api/localStorage';
import getStationSource from '@/utils/getStationSource';
import { collectTagOptions, filterByTags, sortStations } from '@/utils/stationList';
import { isStationNew, partitionNew } from '@/utils/newStations';

import StationSelectorItem, { StationItemLabels } from '../StationSelectorItem/StationSelectorItem';
import TagFilter from '../TagFilter/TagFilter';
import SortMenu, { type SortMode } from '../SortMenu/SortMenu';

import styles from './StationSelectorList.module.scss';

interface Props {
  stations: StationInterface[];
  /** поисковый запрос из шапки (название/теги/радио) */
  searchQuery?: string;
  slug: string;
  // slug станции, которая реально воспроизводится (для эквалайзера в списке)
  playingSlug?: string;
  playerState?: PlayerStateEnum;
  onLike?: (slug: string) => void;
  onSelect?: (slug: string) => void;
  onPlay: () => void;
  onPause: () => void;
  onDeleteStation: (slug: string) => void;
}

// применяет режим сортировки к копии списка — логика в utils/stationList.ts

// рендерит один перечень станций (без заголовка, если группа единственная);
// заголовок кликабелен — сворачивает/разворачивает секцию; счётчик станций
// рядом с названием
const renderGroup = (
  stations: StationInterface[],
  slug: string,
  playingSlug: Props['playingSlug'],
  playerState: Props['playerState'],
  labels: StationItemLabels,
  onLike: Props['onLike'],
  onSelect: Props['onSelect'],
  onPlay: Props['onPlay'],
  onPause: Props['onPause'],
  onDeleteStation: Props['onDeleteStation'],
  section?: string,
  controls?: React.ReactNode,
  emptyText?: string,
  collapsed?: boolean,
  onToggleCollapse?: () => void,
  collapseAria?: { collapsed: string; expanded: string },
  /** всего станций в группе (без фильтра) — для счётчика «5 из 124» */
  totalCount?: number,
  ofText?: string,
) => {
  if (stations.length === 0 && !controls) {
    return null;
  }

  return (
    <React.Fragment key={section || 'all'}>
      {/* заголовки — тоже li: внутри <ul> допустимы только <li>,
          иначе React ругается на гидрацию */}
      {(section || controls) && (
        <li className={styles.sectionRow}>
          <button
            type="button"
            className={styles.collapseBtn}
            onClick={onToggleCollapse}
            aria-expanded={!collapsed}
            aria-label={collapseAria ? (collapsed ? collapseAria.collapsed : collapseAria.expanded) : undefined}
          >
            <FontAwesomeIcon
              icon={faChevronDown}
              aria-hidden="true"
              className={[styles.chevron, collapsed ? styles['--collapsed'] : ''].join(' ')}
            />
            {section && (
              <span className={styles.section}>
                {section}
                {' '}
                {/* счётчик: когда фильтр по тегам активен — «5 из 124»,
                    иначе просто общее количество */}
                <span className={styles.count}>
                  (
                  {totalCount !== undefined && ofText && totalCount !== stations.length
                    ? `${stations.length} ${ofText} ${totalCount}`
                    : totalCount ?? stations.length}
                  )
                </span>
              </span>
            )}
          </button>
          {controls}
        </li>
      )}
      {!collapsed && (stations.length === 0 && controls ? (
        <li className={styles.empty}>{emptyText}</li>
      ) : (
        stations.map((station) => (
          <StationSelectorItem
            station={station}
            key={station.slug}
            isCurrent={station.slug === slug}
            playerState={playerState}
            isPlaying={playingSlug === station.slug}
            isLiked={station.isLiked || false}
            isNew={isStationNew(station)}
            labels={labels}
            onLike={onLike}
            onSelect={onSelect}
            onPlay={onPlay}
            onPause={onPause}
            onDeleteStation={onDeleteStation}
          />
        ))
      ))}
    </React.Fragment>
  );
};

// группировка как в макете: сначала «Понравившиеся», затем «Все станции».
// Сортировка у КАЖДОГО списка своя (иконка A-Z с выпадашкой): last/most/
// alpha; в «Все станции» дополнительно — сортировка по тегам и фильтр-попап
// с мультивыбором. Favorites по умолчанию отсортирован по last play
const StationSelectorList = ({
  stations,
  searchQuery,
  slug,
  playingSlug,
  playerState,
  onLike,
  onSelect,
  onPlay,
  onPause,
  onDeleteStation,
}: Props) => {
  const liked = useMemo(() => stations.filter((station) => station.isLiked), [stations]);
  const rest = useMemo(() => stations.filter((station) => !station.isLiked), [stations]);

  // поиск из шапки: название станции, теги и радио-источник; регистр
  // не важен; пустой запрос ничего не фильтрует
  const normalizedQuery = (searchQuery || '').trim().toLowerCase();
  const matchesSearch = useCallback((station: StationInterface): boolean => {
    if (!normalizedQuery) return true;
    const source = getStationSource(station);
    return station.title.toLowerCase().includes(normalizedQuery)
      || station.tags.some((tag) => tag.toLowerCase().includes(normalizedQuery))
      || (source !== 'local' && source.toLowerCase().includes(normalizedQuery));
  }, [normalizedQuery]);
  const likedSearched = useMemo(
    () => (normalizedQuery ? liked.filter(matchesSearch) : liked),
    [liked, matchesSearch, normalizedQuery],
  );
  const restSearched = useMemo(
    () => (normalizedQuery ? rest.filter(matchesSearch) : rest),
    [rest, matchesSearch, normalizedQuery],
  );
  const { t } = useLang();

  // сортировки: у каждого списка своя; favorites по умолчанию —
  // «недавно добавленные» (по времени лайка); в «Все станции» есть ещё
  // режим тегов (кнопка A-Z тогглит его) и режим default (исходный порядок).
  // Выбранные режимы живут в localStorage('listSort') — переживают
  // перезагрузку; из хранилища принимаются только валидные режимы меню
  const SORT_KEY = 'listSort';
  // сортировка по времени эфира — новый дефолт обоих списков (v2 хранилища);
  // у favorites остаётся «недавно добавленные» как явный пункт меню
  const FAV_MODES: SortMode[] = ['time', 'lastAdded', 'last', 'most', 'alpha'];
  const ALL_MODES: SortMode[] = ['default', 'tags', 'time', 'last', 'most', 'alpha'];
  const readSorts = (): { fav: SortMode; all: SortMode } => {
    const stored = getLocalStorage<{ v?: number; fav: SortMode; all: SortMode }>(
      SORT_KEY,
      { v: 2, fav: 'time', all: 'time' },
    ) || { v: 2, fav: 'time' as SortMode, all: 'time' as SortMode };
    // миграция v1 → v2: в старом хранилище значения-дефолты того времени
    // (fav 'lastAdded', all 'default') заменяются на новый дефолт 'time';
    // явные выборы (last/most/alpha/tags) сохраняются
    if (stored.v !== 2) {
      const migrated = {
        v: 2,
        fav: stored.fav === 'lastAdded' ? 'time' as SortMode : stored.fav,
        all: stored.all === 'default' ? 'time' as SortMode : stored.all,
      };
      setLocalStorage(SORT_KEY, migrated);
      return migrated;
    }
    return {
      fav: FAV_MODES.includes(stored.fav) ? stored.fav : 'time',
      all: ALL_MODES.includes(stored.all) ? stored.all : 'time',
    };
  };
  const [favSort, setFavSort] = useState<SortMode>('time');
  const [allSort, setAllSort] = useState<SortMode>('time');
  const applySort = useCallback((group: 'fav' | 'all', mode: SortMode) => {
    if (group === 'fav') setFavSort(mode);
    else setAllSort(mode);
    setLocalStorage(SORT_KEY, { ...readSorts(), [group]: mode });
  }, []);
  const [openSort, setOpenSort] = useState<'fav' | 'all' | null>(null);
  // свёрнутость секций: заголовок кликабелен (шеврон + название);
  // состояние хранится в localStorage('sectionsCollapsed')
  const COLLAPSED_KEY = 'sectionsCollapsed';
  const [collapsed, setCollapsed] = useState<{ fav: boolean; all: boolean }>({ fav: false, all: false });
  const toggleCollapsed = useCallback((group: 'fav' | 'all') => {
    setCollapsed((prev) => {
      const next = { ...prev, [group]: !prev[group] };
      setLocalStorage(COLLAPSED_KEY, next);
      return next;
    });
  }, []);
  // фильтры по тегам: у КАЖДОГО списка своё независимое состояние
  // (выбранные теги favorites и All stations не мешают друг другу)
  const [favTags, setFavTags] = useState<string[]>([]);
  const [allTags, setAllTags] = useState<string[]>([]);
  // какой фильтр открыт ('fav' | 'all' | null)
  const [filterOpen, setFilterOpen] = useState<'fav' | 'all' | null>(null);
  // «w/o favorites» в фильтре All stations: отмечен по умолчанию —
  // понравившиеся станции в общем списке скрыты; «Сбросить» не снимает.
  // Состояние живёт в localStorage('woFavorites') — переживает перезагрузку
  const WO_FAV_KEY = 'woFavorites';
  const [woFav, setWoFav] = useState<boolean>(true);
  const toggleWoFav = useCallback(() => {
    setWoFav((prev) => {
      const next = !prev;
      setLocalStorage(WO_FAV_KEY, next);
      return next;
    });
  }, []);
  const closeSort = useCallback(() => setOpenSort(null), []);

  // сохранённые состояния (сортировки, свёрнутость, w/o favorites)
  // применяются ПОСЛЕ гидрации: первый клиентский рендер обязан совпасть
  // с SSR (сервер не знает localStorage), иначе React перегенерирует
  // дерево — и в dev сыплется «Encountered a script tag»
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => {
    const stored = readSorts();
    setFavSort(stored.fav);
    setAllSort(stored.all);
    setCollapsed(
      getLocalStorage<{ fav: boolean; all: boolean }>(COLLAPSED_KEY, { fav: false, all: false })
        || { fav: false, all: false },
    );
    setWoFav(getLocalStorage<boolean>(WO_FAV_KEY, true) ?? true);
    setHydrated(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // живая пересортировка по времени эфира: comparator читает статистику
  // заново, тик раз в 10 с перестраивает список по ходу прослушивания
  // (перестановки плашек анимируются — FLIP-эффект ниже). После загрузки
  // шрифтов дополнительно тикаем: они рефорфлят список без React, и без
  // перекалибровки первый тик увидел бы фантомные сдвиги на 1-3 px
  const [sortTick, setSortTick] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => setSortTick((t) => t + 1), 10000);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => {
    if (typeof document === 'undefined' || !document.fonts) return undefined;
    let cancelled = false;
    document.fonts.ready.then(() => {
      if (!cancelled) setSortTick((t) => t + 1);
    });
    return () => { cancelled = true; };
  }, []);
  const closeFilter = useCallback(() => setFilterOpen(null), []);
  const toggleTag = useCallback((group: 'fav' | 'all', tag: string) => {
    const mutate = (prev: string[]) => (prev.includes(tag) ? prev.filter((x) => x !== tag) : [...prev, tag]);
    if (group === 'fav') setFavTags(mutate);
    else setAllTags(mutate);
  }, []);
  const clearTags = useCallback((group: 'fav' | 'all') => {
    if (group === 'fav') setFavTags([]);
    else setAllTags([]);
  }, []);

  // каталоги тегов каждого списка — считаются по своему набору станций
  const favTagOptions = useMemo(() => collectTagOptions(likedSearched), [likedSearched]);
  // у All stations каталог и база зависят от «w/o favorites»:
  // отмечено — понравившиеся скрыты (как раньше), снято — они тоже в списке
  const allBase = useMemo(
    () => (woFav ? restSearched : stations.filter(matchesSearch)),
    [woFav, restSearched, stations, matchesSearch],
  );
  const allTagOptions = useMemo(() => collectTagOptions(allBase), [allBase]);

  // фильтрация: станция подходит, если у неё есть хоть один выбранный тег
  const likedFiltered = useMemo(
    () => filterByTags(likedSearched, favTags),
    [likedSearched, favTags],
  );
  const filtered = useMemo(
    () => filterByTags(allBase, allTags),
    [allBase, allTags],
  );

  // «новые» станции (добавлены за последнюю неделю) — отдельным блоком СВЕРХУ
  // списка All stations при любом режиме сортировки (свежие добавленные
  // первыми); остальные — после блока
  const [freshAll, restAll] = useMemo(() => partitionNew(filtered), [filtered]);

  // до гидрации статистика (localStorage) неизвестна серверу — сортируем
  // без неё, чтобы первый клиентский рендер совпал с SSR.
  // Сортировка — через memo на ТИКАХ: выбор станции меняет playerState
  // и статистику (флаш отрезка, listeningSince), но порядок между тиками
  // не меняется — иначе каждый клик «дёргает» список; живое перемещение
  // плашек происходит на 10-секундном тике (и тике шрифтов), с анимацией
  const shown = useMemo(
    () => [...freshAll, ...sortStations(restAll, allSort, { ignoreStats: !hydrated })],
    [freshAll, restAll, allSort, hydrated, sortTick],
  );
  const likedShown = useMemo(
    () => sortStations(likedFiltered, favSort, { ignoreStats: !hydrated }),
    [likedFiltered, favSort, hydrated, sortTick],
  );

  // стабильный объект: не ломает memo у 91 элемента при обычных ре-рендерах
  const labels = useMemo<StationItemLabels>(() => ({
    like: t('like'),
    unlike: t('unlike'),
    deleteStation: t('deleteStation'),
    newBadge: t('newBadge'),
    trackTitles: t('trackTitles'),
    play: t('play'),
    pause: t('pause'),
  }), [t]);

  const sortOptions = useMemo(() => [
    { id: 'time' as SortMode, label: t('sortTime') },
    { id: 'last' as SortMode, label: t('sortLast') },
    { id: 'most' as SortMode, label: t('sortMost') },
    { id: 'alpha' as SortMode, label: t('sortAlpha') },
  ], [t]);

  // у favorites первый пункт — «недавно добавленные» (по времени лайка)
  const favSortOptions = useMemo(() => [
    { id: 'lastAdded' as SortMode, label: t('sortLastAdded') },
    ...sortOptions,
  ], [t, sortOptions]);

  const sortButton = (group: 'fav' | 'all', value: SortMode) => {
    const select = (id: SortMode) => {
      if (group === 'fav') applySort('fav', id);
      else applySort('all', id);
      setOpenSort(null);
    };
    return (
      <>
        <button
          type="button"
          className={[styles.iconBtn, value !== 'default' ? styles['--active'] : ''].join(' ')}
          onClick={() => setOpenSort((prev) => (prev === group ? null : group))}
          aria-haspopup="true"
          aria-expanded={openSort === group}
          aria-label={t('sortMenu')}
        >
          <FontAwesomeIcon icon={faArrowDownAZ} aria-hidden="true" />
        </button>
        <SortMenu
          open={openSort === group}
          value={value}
          options={group === 'all'
            ? [{ id: 'default' as SortMode, label: t('sortDefault') }, ...sortOptions]
            : favSortOptions}
          onSelect={select}
        />
      </>
    );
  };

  // кнопка-фильтр: своя у каждого списка; попап с чекбоксами, счётчик
  // выбранных тегов — бейдж на иконке; состояния у групп независимы.
  // Для All stations в диалог передаётся пункт «w/o favorites»
  const filterButton = (
    group: 'fav' | 'all',
    tags: string[],
    options: typeof favTagOptions,
    woFavorites?: boolean,
    onToggleWoFavorites?: () => void,
  ) => (
    <>
      <button
        type="button"
        className={[styles.iconBtn, tags.length > 0 ? styles['--active'] : ''].join(' ')}
        onClick={() => setFilterOpen((prev) => (prev === group ? null : group))}
        aria-haspopup="true"
        aria-expanded={filterOpen === group}
        aria-label={t('filterTags')}
      >
        <FontAwesomeIcon icon={faFilter} aria-hidden="true" />
        {tags.length > 0 && <span className={styles.badge}>{tags.length}</span>}
      </button>
      <TagFilter
        open={filterOpen === group}
        options={options}
        selected={tags}
        onToggle={(tag) => toggleTag(group, tag)}
        onClear={() => clearTags(group)}
        onClose={closeFilter}
        woFavorites={woFavorites}
        onToggleWoFavorites={onToggleWoFavorites}
      />
    </>
  );

  const favControls = (
    <>
      {sortButton('fav', favSort)}
      {filterButton('fav', favTags, favTagOptions)}
    </>
  );

  const allControls = (
    <>
      {sortButton('all', allSort)}
      {/* сортировка по тегам: нажата — активна (акцент) */}
      <button
        type="button"
        className={[styles.iconBtn, allSort === 'tags' ? styles['--active'] : ''].join(' ')}
        onClick={() => applySort('all', allSort === 'tags' ? 'default' : 'tags')}
        aria-pressed={allSort === 'tags'}
        aria-label={t('sortByTags')}
      >
        <FontAwesomeIcon icon={faTags} aria-hidden="true" />
      </button>
      {filterButton('all', allTags, allTagOptions, woFav, toggleWoFav)}
    </>
  );

  // FLIP-анимация живой пересортировки: анимируем ТОЛЬКО при реальном
  // изменении порядка списка (последовательность slug'ов) — переливки
  // раскладки (шрифты, скроллбар) порядок не меняют и анимации не дают,
  // как и любые пиксельные сдвиги. Перестановки едут плавно
  // (prefers-reduced-motion — мгновенно). Первая пересортировка после
  // гидрации (восстановление сортировки из localStorage) — без анимации:
  // страница только открылась
  const listRef = useRef<HTMLUListElement>(null);
  const posRef = useRef<Map<string, number>>(new Map());
  const orderRef = useRef<string[]>([]);
  const hydratedOnceRef = useRef(false);
  useLayoutEffect(() => {
    const ul = listRef.current;
    if (!ul) return undefined;
    // первый перестроенный рендер после гидрации — только замер
    const isHydrateReorder = hydrated && !hydratedOnceRef.current;
    if (isHydrateReorder) hydratedOnceRef.current = true;
    // первые секунды после загрузки список «устаканивается» (merge
    // статистики из localStorage, шрифты) — там тоже без анимации,
    // иначе сразу после открытия страница дёргается
    const settling = performance.now() < 3000;
    const items = Array.from(ul.querySelectorAll<HTMLElement>('li[data-slug]'));
    const newOrder = items.map((el) => el.dataset.slug || '');
    const orderChanged = newOrder.join('|') !== orderRef.current.join('|');
    orderRef.current = newOrder;
    const prev = posRef.current;
    const moved: Array<{ el: HTMLElement; delta: number }> = [];
    const next = new Map<string, number>();
    // позиции ОТНОСИТЕЛЬНО ul: инвариантны к скроллу контейнера и окна —
    // иначе любой скролл между рендерами делает карту устаревшей
    const ulTop = ul.getBoundingClientRect().top;
    items.forEach((el) => {
      const top = el.getBoundingClientRect().top - ulTop;
      next.set(el.dataset.slug || '', top);
      const old = prev.get(el.dataset.slug || '');
      if (old !== undefined && Math.abs(top - old) > 12) {
        moved.push({ el, delta: old - top });
      }
    });
    posRef.current = next;
    const reduced = typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (orderChanged && moved.length > 0 && !reduced && !isHydrateReorder && !settling) {
      moved.forEach(({ el, delta }) => {
        // из старого места к новому: мгновенный сдвиг + плавный возврат
        el.style.transition = 'none';
        el.style.transform = `translateY(${delta}px)`;
        void el.offsetHeight; // force reflow
        el.style.transition = 'transform 450ms cubic-bezier(0.2, 0.7, 0.3, 1)';
        el.style.transform = '';
      });
      window.setTimeout(() => {
        moved.forEach(({ el }) => {
          el.style.transition = '';
          el.style.transform = '';
        });
      }, 500);
    }
    return undefined;
  });

  return (
    <>
      {/* подложка на весь экран: клик вне попапа закрывает его */}
      {(openSort || filterOpen) && (
        <div
          className={styles.cover}
          onClick={openSort ? closeSort : closeFilter}
          aria-hidden="true"
        />
      )}
      <ul ref={listRef} className={styles.StationSelectorList}>
        {renderGroup(
          likedShown,
          slug,
          playingSlug,
          playerState,
          labels,
          onLike,
          onSelect,
          onPlay,
          onPause,
          onDeleteStation,
          likedSearched.length > 0 || (normalizedQuery && liked.length > 0) ? t('favorites') : undefined,
          likedSearched.length > 0 || (normalizedQuery && liked.length > 0) ? favControls : undefined,
          t('nothingFound'),
          collapsed.fav,
          () => toggleCollapsed('fav'),
          { collapsed: t('expand'), expanded: t('collapse') },
          likedSearched.length,
          t('of'),
        )}
        {renderGroup(
          shown,
          slug,
          playingSlug,
          playerState,
          labels,
          onLike,
          onSelect,
          onPlay,
          onPause,
          onDeleteStation,
          t('all'),
          allControls,
          t('nothingFound'),
          collapsed.all,
          () => toggleCollapsed('all'),
          { collapsed: t('expand'), expanded: t('collapse') },
          // знаменатель счётчика — вся база (после поиска, до тегов),
          // числитель — после всех фильтров
          allBase.length,
          t('of'),
        )}
      </ul>
    </>
  );
};

export default StationSelectorList;
