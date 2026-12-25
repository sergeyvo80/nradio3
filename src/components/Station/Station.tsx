import React, { memo, useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faBullseye, faChevronDown, faEarthAmericas, faExpand, faMusic, faPlay, faPause, faSpinner, faStar } from '@fortawesome/free-solid-svg-icons';

import StationInterface from '@/types/StationInterface';
import PlayerStateEnum from '@/types/PlayerStateEnum';
import getStationSource from '@/utils/getStationSource';
import getStationDescription from '@/utils/getStationDescription';
import { isStationNew } from '@/utils/newStations';
import { getLiveStat, startPlayTimer, stopPlayTimer, tickPlayTimer, type PlayStat } from '@/api/playStats';
import { icyTitlesSupported, startIcyTitleReader } from '@/api/icyTitles';
import useLang from '@/hooks/useLang';
import LiveEq from '../LiveEq/LiveEq';
import Visualizer from '../Visualizer/Visualizer';
import { cycleStep, getServerStep, getStep, subscribeStep } from '../Visualizer/stepStore';

import styles from './Station.module.scss';

interface Props {
  station: StationInterface;
  playerState?: PlayerStateEnum;
  /** название трека из ICY-метаданных (только CORS-потоки) */
  trackTitle?: string;
  onPlay: () => void;
  onPause: () => void;
  onLike: (slug: string) => void;
  error?: string | undefined;
}

// развёрнутость карточки переживает перезагрузку: флаг в localStorage
// (рядом с listSort/sectionsCollapsed), применяется при монтировании
const OPEN_KEY = 'stationOpen';

const setOpenFlag = (open: boolean): void => {
  try {
    if (open) localStorage.setItem(OPEN_KEY, '1');
    else localStorage.removeItem(OPEN_KEY);
  } catch { /* приватный режим */ }
};

const isOpenSaved = (): boolean => {
  try {
    return localStorage.getItem(OPEN_KEY) === '1';
  } catch { /* приватный режим */ }
  return false;
};

const Station = memo(({
  station,
  playerState,
  trackTitle,
  onPlay,
  onPause,
  onLike,
  error,
}: Props): React.ReactNode => {
  const { t, lang } = useLang();
  const playing = playerState === PlayerStateEnum.Playing;

  // шаг визуализации общий с шапкой (stepStore): клик по копии под
  // счётчиками циклит режим и в шапке, и здесь; выбор переживает перезагрузку
  const step = useSyncExternalStore(subscribeStep, getStep, getServerStep);

  // развёрнутый вид: панель станции на весь экран (описание + статистика);
  // по умолчанию свёрнуто, разворачивается только кликом по нижней панели;
  // при смене станции — применяем из раута (см. эффект [station.slug])
  const [expanded, setExpandedState] = useState(false);

  // развёрнутость отражается в рауте: /station/<слаг>#open — панель сразу
  // развёрнута, свернули — хвост #open убирается. replaceState: без записей
  // в истории и скачков скролла; статические страницы — запросов нет.
  // Тот же факт пишется в localStorage — переживает перезагрузку
  const setExpanded = (open: boolean) => {
    setExpandedState(open);
    setOpenFlag(open);
    try {
      const url = new URL(window.location.href);
      if (open && url.hash !== '#open') {
        url.hash = 'open';
        window.history.replaceState(null, '', url);
      } else if (!open && url.hash === '#open') {
        url.hash = '';
        window.history.replaceState(null, '', url);
      }
    } catch { /* приватный режим */ }
  };

  // статистика — пользовательская (localStorage): читаем после монтирования,
  // чтобы SSR и гидрация не разошлись (SSR рендерит описание без цифр);
  // ЖИВАЯ версия: включает текущий незакрытый отрезок прослушивания
  const [stats, setStats] = useState<PlayStat | null>(null);

  // длинное название: если текст не влезает — плавное размытие к краю
  // (маска), иначе обычный заголовок. Замер на смену станции и ресайз
  const titleRef = useRef<HTMLHeadingElement>(null);
  const [titleFaded, setTitleFaded] = useState(false);
  useEffect(() => {
    const el = titleRef.current;
    if (!el) return undefined;
    const check = () => setTitleFaded(el.scrollWidth > el.clientWidth + 1);
    check();
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, [station.slug, expanded]);

  useEffect(() => {
    setStats(getLiveStat(station.slug));
  }, [station.slug, playerState]);

  // свежий кадр статистики: вызывается ПЕРЕД разворачиванием панели,
  // чтобы она сразу показала актуальное время — без «старого» состояния
  const refreshStats = useCallback(() => {
    setStats(getLiveStat(station.slug));
  }, [station.slug]);

  // показываем ТОЛЬКО актуальное: пока панель развёрнута, все четыре
  // счётчика (время эфира, plays, last played, added) читаются свежими
  // прямо при рендере — getLiveStat дешёвый (localStorage + арифметика),
  // «старого» кадра нет ни у одного поля; секундный интервал ниже просто
  // тикает перерисовку. Свёрнутой панели статистика не видна — там
  // достаточно состояния (сэрверный рендер совпадает: expanded = false)
  const liveStats = expanded ? getLiveStat(station.slug) : stats;

  // станция из ICY-списка — показывает индикатор названий треков
  const trackSupported = icyTitlesSupported(station);

  useEffect(() => {
    // первая загрузка: применяем из раута (#open) или из localStorage —
    // развёрнутость переживает перезагрузку; при применении из флага хеш
    // дописывается в адрес, чтобы раут всегда отражал состояние.
    // Смена станции — из раута
    const open = window.location.hash === '#open' || isOpenSaved();
    // routed-сеттер: дописывает #open в адрес, когда открыли по флагу,
    // и убирает хвост, если раут говорит «свёрнуто»
    setExpanded(open);
    if (open) refreshStats(); // сразу актуальное время, без старого кадра
    try {
      const url = new URL(window.location.href);
      if (window.location.hash !== '#open' && url.hash) {
        // чужой/устаревший хвост — чистим
        window.history.replaceState(null, '', url.pathname + url.search);
      }
    } catch { /* приватный режим */ }
  }, [station.slug, refreshStats]);

  // назад/вперёд: браузер сам меняет хеш — панель следует за раутом
  useEffect(() => {
    const onHash = () => {
      const open = window.location.hash === '#open';
      setExpandedState(open);
      setOpenFlag(open);
      if (open) refreshStats(); // разворот из истории — со свежим временем
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, [refreshStats]);

  // логотип/FMØ возвращают на главную: сворачиваем карточку
  // (setExpanded чистит #open и флаг перезагрузки)
  useEffect(() => {
    const onCollapse = () => setExpanded(false);
    window.addEventListener('nr-station-collapse', onCollapse);
    return () => window.removeEventListener('nr-station-collapse', onCollapse);
  }, []);

  // развёрнутый вид: статистика обновляется живьём —
  // время эфира тикает НА ЭКРАНЕ посекундно, пока станция играет:
  // getLiveStat дешёвый (чтение localStorage + арифметика), рендерится
  // только панель станции — тормозов нет. Первый кадр при развороте —
  // сразу актуальный (старое состояние не показываем)
  useEffect(() => {
    if (!expanded) return undefined;
    setStats(getLiveStat(station.slug));
    const timer = window.setInterval(() => setStats(getLiveStat(station.slug)), 1000);
    return () => window.clearInterval(timer);
  }, [expanded, station.slug]);

  // Esc сворачивает развёрнутую станцию
  useEffect(() => {
    if (!expanded) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExpanded(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [expanded]);

  // клик по панели разворачивает станцию; клики по кнопкам и ссылке
  // сайта не должны разворачивать. Свежая статистика — в тот же кадр,
  // что и разворот (React батчит: старого времени видно не будет)
  const expandHandler = (e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest('button, a')) return;
    refreshStats();
    setExpanded(true);
  };

  // Play/Pause — переходные состояния: крутим спиннер и не даём кликать
  const loading = playerState === PlayerStateEnum.Play || playerState === PlayerStateEnum.Pause;

  // время проигрывания — в МИНУТАХ И СЕКУНДАХ, тикает каждые 5 с:
  // «0:45», «12:05», «1:02:33» (живое обновление из getLiveStat)
  const formatMinutes = (min: number): string => {
    const totalSec = Math.floor((min || 0) * 60);
    const sec = totalSec % 60;
    const totalMin = Math.floor(totalSec / 60);
    const h = Math.floor(totalMin / 60);
    const mm = String(totalMin % 60).padStart(2, '0');
    const ss = String(sec).padStart(2, '0');
    if (h > 0) return `${h}:${mm}:${ss}`;
    return `${totalMin}:${ss}`;
  };
  const formatDate = (time: number): string =>
    new Date(time).toLocaleString(lang === 'ru' ? 'ru-RU' : 'en-US', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });

  // мишень: скролл списка к выбранной станции + подсветка-вспышка.
  // В развёрнутом виде список за оверлеем — сначала сворачиваем панель
  const locateHandler = useCallback(() => {
    if (expanded) setExpanded(false);
    window.setTimeout(() => {
      const li = document.querySelector<HTMLElement>(`li[data-slug="${station.slug}"]`);
      if (!li) return;
      const reduced = typeof window.matchMedia === 'function'
        && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      li.scrollIntoView({ block: 'center', behavior: reduced ? 'auto' : 'smooth' });
      li.classList.add('nr-locate-flash');
      window.setTimeout(() => li.classList.remove('nr-locate-flash'), 1800);
    }, expanded ? 60 : 0);
  }, [expanded, station.slug]);

  return (
    <main
      className={[
        styles.Station,
        station.isLiked ? styles['--liked'] : '',
        expanded ? styles['--expanded'] : '',
      ].join(' ')}
      onClick={expandHandler}
    >
      {/* верхний ряд: play-столбик + колонка названия/меты/радио —
          ОДИНАКОВО в обоих видах (кнопка play по центру текстовых строк,
          как в закрытой панели); в развёрнутом виде описание/статистика —
          на всю ширину под этим рядом */}
      <div className={expanded ? styles.expandedTop : styles.topRow}>
        <div className={styles.player}>
          <button
            type="button"
            className={styles.playCircle}
            onClick={playing ? onPause : onPlay}
            disabled={loading}
            aria-label={playing ? t('pause') : t('play')}
          >
            <FontAwesomeIcon
              icon={loading ? faSpinner : playing ? faPause : faPlay}
              pulse={loading}
              className={styles.playIcon}
              aria-hidden="true"
            />
          </button>
          {isStationNew(station) && <span className={styles.newBadge}>{t('newBadge')}</span>}
        </div>

        <div className={styles.txt}>
          <div className={styles.titleRow}>
            <h2 ref={titleRef} className={[styles.title, titleFaded ? styles['--faded'] : ''].join(' ')}>
              {station.title.replace(/\s*\[[^\]]*\]\s*$/, '')}
            </h2>
            {playing && (
              <button
                type="button"
                className={styles.eqToggle}
                onClick={onPause}
                aria-label={t('pause')}
              >
                <LiveEq variant="player" />
              </button>
            )}
            {/* кнопки справа в строке заголовка — ОДИНАКОВО в обоих видах:
                развёрнутый: звезда + мишень + сворачивание;
                свёрнутый: звезда + мишень + развернуть (как в развёрнутом,
                в линию с заголовком); auto-margin у звезды прижимает
                группу к правому краю */}
            <button
              type="button"
              className={`iconButton ${styles.likeButton} ${styles['--push']}`}
              onClick={() => onLike(station.slug)}
              aria-label={station.isLiked ? t('unlike') : t('like')}
              aria-pressed={!!station.isLiked}
            >
              <FontAwesomeIcon icon={faStar} className={styles.like} aria-hidden="true" />
            </button>
            <button
              type="button"
              className={styles.locateBtn}
              onClick={(e) => { e.stopPropagation(); locateHandler(); }}
              aria-label={t('locate')}
            >
              <FontAwesomeIcon icon={faBullseye} aria-hidden="true" />
            </button>
            {expanded ? (
              <button
                type="button"
                className={styles.collapseBtn}
                onClick={() => setExpanded(false)}
                aria-label={t('collapse')}
              >
                <FontAwesomeIcon icon={faChevronDown} aria-hidden="true" />
              </button>
            ) : (
              <button
                type="button"
                className={styles.expandBtn}
                onClick={() => { refreshStats(); setExpanded(true); }}
                aria-label={t('expand')}
              >
                <FontAwesomeIcon icon={faExpand} aria-hidden="true" />
              </button>
            )}
            {/* индикатор названий треков: станция из ICY-списка (шлёт
                названия) — ПОСЛЕДНЯЯ иконка в строке заголовка; тусклая
                всегда, при активном названии — акцентом */}
            {trackSupported && (
              <span
                className={[styles.trackBadge, trackTitle ? styles['--on'] : ''].join(' ')}
                title={t('trackTitles')}
              >
                <FontAwesomeIcon icon={faMusic} aria-hidden="true" />
              </span>
            )}
          </div>
          {/* строка меты: битрейт + теги (радио — третьей строкой) */}
          <div className={styles.sub}>
            {station.bitrate ? `${station.bitrate}k` : ''}
            {station.tags.length > 0 && ` · ${station.tags.join(' · ')}`}
          </div>
          {/* название трека из ICY-метаданных — живое, только CORS-потоки */}
          {trackTitle && (
            <div className={styles.trackTitle}>{trackTitle}</div>
          )}
          {/* название радио с иконкой — третьей строкой, целиком ссылка
              на сайт станции, новое окно */}
          {getStationSource(station) !== 'local' && (
            <a
              href={station.website}
              target="_blank"
              rel="noreferrer"
              className={styles.source}
              aria-label={station.website}
            >
              <FontAwesomeIcon icon={faEarthAmericas} className={styles.website} aria-hidden="true" />
              {getStationSource(station)}
            </a>
          )}
        </div>
      </div>

      {/* уникальное описание и статистика — на всю ширину под верхним рядом */}
      {expanded && (
        <p className={styles.description}>{getStationDescription(station)}</p>
      )}
      {expanded && liveStats && (
        <div className={styles.stats}>
          <div className={styles.stat}>
            <span className={styles.statLabel}>{t('statPlays')}</span>
            <span className={styles.statValue}>{liveStats.playCount}</span>
          </div>
          <div className={styles.stat}>
            <span className={styles.statLabel}>{t('statTime')}</span>
            <span className={styles.statValue}>{formatMinutes(liveStats.playTimeMin)}</span>
          </div>
          {liveStats.lastAdded && (
            <div className={styles.stat}>
              <span className={styles.statLabel}>{t('statAdded')}</span>
              <span className={styles.statValue}>{formatDate(liveStats.lastAdded)}</span>
            </div>
          )}
          {liveStats.lastPlayed ? (
            <div className={styles.stat}>
              <span className={styles.statLabel}>{t('statLastPlay')}</span>
              <span className={styles.statValue}>{formatDate(liveStats.lastPlayed)}</span>
            </div>
          ) : null}
        </div>
      )}

      {/* копия визуализатора под счётчиками статистики: широкий гибкий
          вариант (variant="station"), шаг общий с шапкой — клик циклит
          в обоих инстансах, кнопка «развернуть» — фуллскрин отсюда */}
      {expanded && (
        <div className={styles.vizRow}>
          <Visualizer
            playerState={playerState}
            step={step}
            onCycle={cycleStep}
            variant="station"
          />
        </div>
      )}

      {error !== undefined && <div className={styles.error}>Error: {error}</div>}
    </main>
  );
});

Station.displayName = 'Station';

export default Station;
