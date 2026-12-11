import React, { memo, useEffect, useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faChevronDown, faEarthAmericas, faExpand, faPlay, faPause, faSpinner, faStar } from '@fortawesome/free-solid-svg-icons';

import StationInterface from '@/types/StationInterface';
import PlayerStateEnum from '@/types/PlayerStateEnum';
import getStationSource from '@/utils/getStationSource';
import getStationDescription from '@/utils/getStationDescription';
import { isStationNew } from '@/utils/newStations';
import { getLiveStat, startPlayTimer, stopPlayTimer, tickPlayTimer, type PlayStat } from '@/api/playStats';
import useLang from '@/hooks/useLang';
import LiveEq from '../LiveEq/LiveEq';

import styles from './Station.module.scss';

interface Props {
  station: StationInterface;
  playerState?: PlayerStateEnum;
  onPlay: () => void;
  onPause: () => void;
  onLike: (slug: string) => void;
  error?: string | undefined;
}

const Station = memo(({
  station,
  playerState,
  onPlay,
  onPause,
  onLike,
  error,
}: Props): React.ReactNode => {
  const { t, lang } = useLang();
  const playing = playerState === PlayerStateEnum.Playing;

  // развёрнутый вид: панель станции на весь экран (описание + статистика);
  // по умолчанию свёрнуто, разворачивается только кликом по нижней панели;
  // при смене станции — обратно в свёрнутое
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    setExpanded(false);
  }, [station.slug]);
  // статистика — пользовательская (localStorage): читаем после монтирования,
  // чтобы SSR и гидрация не разошлись (SSR рендерит описание без цифр);
  // ЖИВАЯ версия: включает текущий незакрытый отрезок прослушивания
  const [stats, setStats] = useState<PlayStat | null>(null);

  useEffect(() => {
    setStats(getLiveStat(station.slug));
  }, [station.slug, playerState]);

  // развёрнутый вид: статистика обновляется живьём —
  // время эфира тикает на экране, пока станция играет
  useEffect(() => {
    if (!expanded) return undefined;
    const timer = window.setInterval(() => setStats(getLiveStat(station.slug)), 5000);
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
  // сайта не должны разворачивать
  const expandHandler = (e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest('button, a')) return;
    setExpanded(true);
  };

  // Play/Pause — переходные состояния: крутим спиннер и не даём кликать
  const loading = playerState === PlayerStateEnum.Play || playerState === PlayerStateEnum.Pause;

  // время проигрывания — ЦЕЛЫЕ минуты без дробей: «0 мин» → «1 мин» →
  // «5 мин», потом «1 ч 5 мин» (обновление живое, раз в 5 с)
  const formatMinutes = (min: number): string => {
    if (!min) return `0 ${t('min')}`;
    if (min < 60) return `${Math.floor(min)} ${t('min')}`;
    const h = Math.floor(min / 60);
    return `${h} ${t('hours')} ${Math.floor(min - h * 60)} ${t('min')}`;
  };
  const formatDate = (time: number): string =>
    new Date(time).toLocaleString(lang === 'ru' ? 'ru-RU' : 'en-US', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });

  return (
    <main
      className={[
        styles.Station,
        station.isLiked ? styles['--liked'] : '',
        expanded ? styles['--expanded'] : '',
      ].join(' ')}
      onClick={expandHandler}
    >
      {/* круглая кнопка play: в развёрнутом виде она в верхнем ряду слева
          от названия (позиция как в свёрнутой панели: вертикально по центру
          между названием и строкой меты) */}
      <div className={expanded ? styles.expandedTop : styles.player}>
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
        {expanded && (
          <div className={styles.txt}>
            <div className={styles.titleRow}>
              <h2 className={styles.title}>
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
              {isStationNew(station) && <span className={styles.newBadge}>{t('newBadge')}</span>}
              {/* кнопка сворачивания и звезда лайка — в краю строки */}
              <button
                type="button"
                className={styles.collapseBtn}
                onClick={() => setExpanded(false)}
                aria-label={t('collapse')}
              >
                <FontAwesomeIcon icon={faChevronDown} aria-hidden="true" />
              </button>
              <button
                type="button"
                className={`iconButton ${styles.likeButton} ${styles.titleLike}`}
                onClick={() => onLike(station.slug)}
                aria-label={station.isLiked ? t('unlike') : t('like')}
                aria-pressed={!!station.isLiked}
              >
                <FontAwesomeIcon icon={faStar} className={styles.like} aria-hidden="true" />
              </button>
            </div>
            {/* строка меты: битрейт + теги (радио переезжает на третью строку) */}
            <div className={styles.sub}>
              {station.bitrate ? `${station.bitrate}k` : ''}
              {station.tags.length > 0 && ` · ${station.tags.join(' · ')}`}
            </div>
            {/* название радио с иконкой — ТРЕТЬЯ строка, целиком ссылка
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
        )}
      </div>

      {expanded ? (
        <>
          {/* описание и статистика — на полную ширину под верхней строкой */}
          <p className={styles.description}>{getStationDescription(station)}</p>
          {stats && (
            <div className={styles.stats}>
              <div className={styles.stat}>
                <span className={styles.statLabel}>{t('statPlays')}</span>
                <span className={styles.statValue}>{stats.playCount}</span>
              </div>
              <div className={styles.stat}>
                <span className={styles.statLabel}>{t('statTime')}</span>
                <span className={styles.statValue}>{formatMinutes(stats.playTimeMin)}</span>
              </div>
              {stats.lastAdded && (
                <div className={styles.stat}>
                  <span className={styles.statLabel}>{t('statAdded')}</span>
                  <span className={styles.statValue}>{formatDate(stats.lastAdded)}</span>
                </div>
              )}
              {stats.lastPlayed ? (
                <div className={styles.stat}>
                  <span className={styles.statLabel}>{t('statLastPlay')}</span>
                  <span className={styles.statValue}>{formatDate(stats.lastPlayed)}</span>
                </div>
              ) : null}
            </div>
          )}
        </>
      ) : (
        <>
          <div className={styles.txt}>
            {/* название станции + индикатор в ОДНОЙ строке: играет —
                эквалайзер (клик останавливает поток), не играет — пустота
                (запуск — только круглой кнопкой play слева); бейдж «Новая» —
                после названия и эквалайзера */}
            <div className={styles.titleRow}>
              <h2 className={styles.title}>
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
              {isStationNew(station) && <span className={styles.newBadge}>{t('newBadge')}</span>}
            </div>
            {/* строка меты: битрейт + теги + название радио с иконкой —
                всё в одной строке (как в списке); радио — целиком ссылка
                на сайт станции, новое окно */}
            <div className={styles.sub}>
              {station.bitrate ? `${station.bitrate}k` : ''}
              {station.tags.length > 0 && ` · ${station.tags.join(' · ')}`}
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

          <div className={styles.actions}>
            {/* иконка развернуть: панель станции на весь экран */}
            <button
              type="button"
              className={styles.expandBtn}
              onClick={() => setExpanded(true)}
              aria-label={t('expand')}
            >
              <FontAwesomeIcon icon={faExpand} aria-hidden="true" />
            </button>
            <button
              type="button"
              className={`iconButton ${styles.likeButton}`}
              onClick={() => onLike(station.slug)}
              aria-label={station.isLiked ? t('unlike') : t('like')}
              aria-pressed={!!station.isLiked}
            >
              <FontAwesomeIcon icon={faStar} className={styles.like} aria-hidden="true" />
            </button>
          </div>
        </>
      )}

      {error !== undefined && <div className={styles.error}>Error: {error}</div>}
    </main>
  );
});

Station.displayName = 'Station';

export default Station;
