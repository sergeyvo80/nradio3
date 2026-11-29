import React, { useCallback, useMemo, useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faArrowDownAZ, faFilter, faTags } from '@fortawesome/free-solid-svg-icons';

import StationInterface from '@/types/StationInterface';
import useLang from '@/hooks/useLang';
import { getPlayStats } from '@/api/playStats';

import StationSelectorItem, { StationItemLabels } from '../StationSelectorItem/StationSelectorItem';
import TagFilter from '../TagFilter/TagFilter';
import SortMenu, { SortMode } from '../SortMenu/SortMenu';

import styles from './StationSelectorList.module.scss';

interface Props {
  stations: StationInterface[];
  slug: string;
  // slug станции, которая реально воспроизводится (для эквалайзера в списке)
  playingSlug?: string;
  onLike?: (slug: string) => void;
  onSelect?: (slug: string) => void;
  onDeleteStation: (slug: string) => void;
}

// сортировки по статистике проигрываний (playStats) и по названию;
// статистика читается один раз на сортировку
const makeComparators = () => {
  const stats = getPlayStats();
  const last = (s: StationInterface) => stats[s.slug]?.lastPlayed || 0;
  const count = (s: StationInterface) => stats[s.slug]?.count || 0;
  return {
    last: (a: StationInterface, b: StationInterface) =>
      (last(b) - last(a)) || a.title.localeCompare(b.title),
    most: (a: StationInterface, b: StationInterface) =>
      (count(b) - count(a)) || a.title.localeCompare(b.title),
    alpha: (a: StationInterface, b: StationInterface) => a.title.localeCompare(b.title),
    tags: (a: StationInterface, b: StationInterface) => {
      const ta = (a.tags?.[0] || '').toLowerCase();
      const tb = (b.tags?.[0] || '').toLowerCase();
      return (ta.localeCompare(tb)) || a.title.localeCompare(b.title);
    },
  };
};

// применяет режим сортировки к копии списка (default — исходный порядок)
const applySort = (list: StationInterface[], mode: SortMode): StationInterface[] => {
  if (mode === 'default') return list;
  const comparators = makeComparators();
  return [...list].sort(comparators[mode]);
};

// рендерит один перечень станций (без заголовка, если группа единственная)
const renderGroup = (
  stations: StationInterface[],
  slug: string,
  playingSlug: Props['playingSlug'],
  labels: StationItemLabels,
  onLike: Props['onLike'],
  onSelect: Props['onSelect'],
  onDeleteStation: Props['onDeleteStation'],
  section?: string,
  controls?: React.ReactNode,
  emptyText?: string,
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
          {section && <div className={styles.section}>{section}</div>}
          {controls}
        </li>
      )}
      {stations.length === 0 && controls ? (
        <li className={styles.empty}>{emptyText}</li>
      ) : (
        stations.map((station) => (
          <StationSelectorItem
            station={station}
            key={station.slug}
            isCurrent={station.slug === slug}
            isPlaying={playingSlug === station.slug}
            isLiked={station.isLiked || false}
            labels={labels}
            onLike={onLike}
            onSelect={onSelect}
            onDeleteStation={onDeleteStation}
          />
        ))
      )}
    </React.Fragment>
  );
};

// группировка как в макете: сначала «Понравившиеся», затем «Все станции».
// Сортировка у КАЖДОГО списка своя (иконка A-Z с выпадашкой): last/most/
// alpha; в «Все станции» дополнительно — сортировка по тегам и фильтр-попап
// с мультивыбором. Favorites по умолчанию отсортирован по last play
const StationSelectorList = ({
  stations,
  slug,
  playingSlug,
  onLike,
  onSelect,
  onDeleteStation,
}: Props) => {
  const liked = stations.filter((station) => station.isLiked);
  const rest = stations.filter((station) => !station.isLiked);
  const { t } = useLang();

  // сортировки: у каждого списка своя; в «Все станции» есть ещё режим
  // тегов (кнопка A-Z тогглит его) и режим default (исходный порядок)
  const [favSort, setFavSort] = useState<SortMode>('last');
  const [allSort, setAllSort] = useState<SortMode>('default');
  const [openSort, setOpenSort] = useState<'fav' | 'all' | null>(null);
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [filterOpen, setFilterOpen] = useState(false);
  const closeSort = useCallback(() => setOpenSort(null), []);
  const closeFilter = useCallback(() => setFilterOpen(false), []);
  const toggleTag = useCallback((tag: string) => {
    setSelectedTags((prev) => (prev.includes(tag) ? prev.filter((x) => x !== tag) : [...prev, tag]));
  }, []);
  const clearTags = useCallback(() => setSelectedTags([]), []);

  // каталог тегов группы «Все станции» с количеством станций
  const tagOptions = useMemo(() => {
    const counts = new Map<string, number>();
    rest.forEach((station) => (station.tags || []).forEach((tag) => {
      counts.set(tag, (counts.get(tag) || 0) + 1);
    }));
    return Array.from(counts, ([tag, count]) => ({ tag, count }))
      .sort((a, b) => a.tag.localeCompare(b.tag));
  }, [rest]);

  // фильтрация: станция подходит, если у неё есть хоть один выбранный тег
  const filtered = useMemo(() => {
    if (selectedTags.length === 0) return rest;
    return rest.filter((station) => (station.tags || []).some((tag) => selectedTags.includes(tag)));
  }, [rest, selectedTags]);

  const shown = applySort(filtered, allSort);
  const likedShown = applySort(liked, favSort);

  // стабильный объект: не ломает memo у 91 элемента при обычных ре-рендерах
  const labels = useMemo<StationItemLabels>(() => ({
    like: t('like'),
    unlike: t('unlike'),
    deleteStation: t('deleteStation'),
  }), [t]);

  const sortOptions = useMemo(() => [
    { id: 'last' as SortMode, label: t('sortLast') },
    { id: 'most' as SortMode, label: t('sortMost') },
    { id: 'alpha' as SortMode, label: t('sortAlpha') },
  ], [t]);

  const sortButton = (group: 'fav' | 'all', value: SortMode) => {
    const select = (id: SortMode) => {
      if (group === 'fav') setFavSort(id);
      else setAllSort(id);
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
            : sortOptions}
          onSelect={select}
        />
      </>
    );
  };

  const favControls = sortButton('fav', favSort);

  const allControls = (
    <>
      {sortButton('all', allSort)}
      {/* сортировка по тегам: нажата — активна (акцент) */}
      <button
        type="button"
        className={[styles.iconBtn, allSort === 'tags' ? styles['--active'] : ''].join(' ')}
        onClick={() => setAllSort((prev) => (prev === 'tags' ? 'default' : 'tags'))}
        aria-pressed={allSort === 'tags'}
        aria-label={t('sortByTags')}
      >
        <FontAwesomeIcon icon={faTags} aria-hidden="true" />
      </button>
      {/* фильтр по тегам: попап с чекбоксами */}
      <button
        type="button"
        className={[styles.iconBtn, selectedTags.length > 0 ? styles['--active'] : ''].join(' ')}
        onClick={() => setFilterOpen((prev) => !prev)}
        aria-haspopup="true"
        aria-expanded={filterOpen}
        aria-label={t('filterTags')}
      >
        <FontAwesomeIcon icon={faFilter} aria-hidden="true" />
        {selectedTags.length > 0 && <span className={styles.badge}>{selectedTags.length}</span>}
      </button>
      <TagFilter
        open={filterOpen}
        options={tagOptions}
        selected={selectedTags}
        onToggle={toggleTag}
        onClear={clearTags}
        onClose={closeFilter}
      />
    </>
  );

  return (
    <>
      {/* подложка на весь экран: клик вне попапа закрывает его */}
      {(openSort || filterOpen) && <div className={styles.cover} onClick={openSort ? closeSort : closeFilter} aria-hidden="true" />}
      <ul className={styles.StationSelectorList}>
        {renderGroup(likedShown, slug, playingSlug, labels, onLike, onSelect, onDeleteStation, t('favorites'), favControls)}
        {renderGroup(shown, slug, playingSlug, labels, onLike, onSelect, onDeleteStation, liked.length > 0 ? t('all') : undefined, allControls, t('nothingFound'))}
      </ul>
    </>
  );
};

export default StationSelectorList;
