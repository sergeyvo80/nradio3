import React from 'react';
import Link from 'next/link';
import { faEarthAmericas, faMusic, faPlay, faRemove, faSpinner, faStar } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { memo, useCallback } from 'react';

import StationInterface from '@/types/StationInterface';
import PlayerStateEnum from '@/types/PlayerStateEnum';
import getStationSource from '@/utils/getStationSource';
import { icyTitlesSupported } from '@/api/icyTitles';

import LiveEq from '../../LiveEq/LiveEq';

import styles from './StationSelectorItem.module.scss';

// подписи для скринридера приходят из списка (один useLang на весь список,
// а не 91 подписка на смену языка в каждом элементе)
export interface StationItemLabels {
  like: string;
  unlike: string;
  deleteStation: string;
  newBadge: string;
  trackTitles: string;
  play: string;
  pause: string;
}

interface Props {
  station: StationInterface;
  isCurrent?: boolean;
  // станция реально воспроизводится — показываем эквалайзер
  isPlaying?: boolean;
  // состояние плеера текущей станции: загрузка — лоадер вместо кнопки
  playerState?: PlayerStateEnum;
  isLiked?: boolean;
  // станция добавлена в каталог за последнюю неделю — бейдж «NEW»
  isNew?: boolean;
  labels: StationItemLabels;
  onLike?: (slug: string) => void;
  onSelect?: (slug: string) => void;
  onPlay?: (slug: string) => void;
  onPause?: (slug: string) => void;
  onDeleteStation: (slug: string) => void;
}

const StationSelectorItem = memo(({
  station,
  isCurrent,
  isPlaying,
  playerState,
  isLiked,
  isNew,
  labels,
  onLike,
  onSelect,
  onPlay,
  onPause,
  onDeleteStation,
}: Props): React.ReactNode => {

  const onDeleteStationHandler = useCallback(() => onDeleteStation(station.slug), [station, onDeleteStation]);

  // источник из скобок названия («Groove Salad [SomaFM]» → «SomaFM»);
  // у станций без скобок (локальные) источника нет — остаётся голое название
  const stationSource = getStationSource(station);

  // PWA/serverless: переключение станции — на клиенте (данные уже загружены),
  // без запроса к серверу; href остаётся для SEO и «открыть в новой вкладке»
  const onSelectHandler = useCallback((event: React.MouseEvent) => {
    event.preventDefault();
    onSelect?.(station.slug);
  }, [station, onSelect]);

  return (
    <li
      data-slug={station.slug}
      className={[
        styles.StationSelectorItem,
        isCurrent ? styles['--current'] : '',
        isLiked ? styles['--liked'] : '',
        // Место под метку local/крест резервируем только у локальных станций
        station.isLocal ? styles['--local'] : '',
      ].join(' ')}
    >
      <Link href={`/station/${station.slug}`} className={`${styles.link} stationSelectorLink`} onClick={onSelectHandler}>
        <div className={styles.txt}>
          {/* название + индикатор плей/стоп в ОДНОЙ строке с названием */}
          <div className={styles.titleRow}>
            <h3 className={styles.title}>
              {station.title.replace(/\s*\[[^\]]*\]\s*$/, '')}
            </h3>
            {/* эквалайзер ПОСЛЕ названия, в той же строке — переключатель
                плей/стоп: играет — клик останавливает поток; загрузка —
                лоадер; остановлена — значок play. Только у текущей станции.
                stopPropagation: клик не должен выбирать станцию заново */}
            {isCurrent && (
              <button
                type="button"
                className={styles.eqToggle}
                onClick={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  if (playerState === PlayerStateEnum.Play) return;
                  isPlaying ? onPause?.(station.slug) : onPlay?.(station.slug);
                }}
                aria-label={isPlaying ? labels.pause : labels.play}
              >
                {isPlaying ? (
                  <LiveEq variant="list" />
                ) : playerState === PlayerStateEnum.Play ? (
                  <FontAwesomeIcon icon={faSpinner} pulse aria-hidden="true" />
                ) : (
                  <FontAwesomeIcon icon={faPlay} aria-hidden="true" />
                )}
              </button>
            )}
            {/* бейдж «Новая» — после названия и эквалайзера */}
            {isNew && <span className={styles.newBadge}>{labels.newBadge}</span>}
            {/* нота «станция передаёт названия треков» — последней в строке */}
            {icyTitlesSupported(station) && (
              <span className={styles.trackBadge} title={labels.trackTitles}>
                <FontAwesomeIcon icon={faMusic} aria-hidden="true" />
              </span>
            )}
          </div>
          {/* строка меты: бейдж «New» (моложе недели) + жанр (tags[0]) +
              радио-источник через точку (как теги), без скобок; у станций
              без скобок (локальные) источника нет */}
          <div className={styles.meta}>
            {/* все теги станции через « · » (как в плеере) */}
            {station.tags.length > 0 && <span className={styles.sub}>{station.tags.join(' · ')}</span>}
            {stationSource !== 'local' && (
              <span className={styles.source}>
                {/* иконка земли СПЕРЕДИ названия радио — вместо
                    разделительной точки; декоративная (кликабельная
                    ссылка — только в плеере снизу) */}
                <FontAwesomeIcon icon={faEarthAmericas} className={styles.website} aria-hidden="true" />
                {stationSource}
              </span>
            )}
          </div>
        </div>
      </Link>
      {station.isLocal && (
        <div className={styles.local}>
          local
          <button
            type="button"
            className={`iconButton ${styles.remove}`}
            onClick={onDeleteStationHandler}
            aria-label={labels.deleteStation}
          >
            <FontAwesomeIcon icon={faRemove} aria-hidden="true" />
          </button>
        </div>
      )}
      <button
        type="button"
        className={`iconButton ${styles.likeButton}`}
        onClick={() => onLike?.(station.slug)}
        aria-label={isLiked ? labels.unlike : labels.like}
        aria-pressed={!!isLiked}
      >
        <FontAwesomeIcon icon={faStar} className={styles.like} aria-hidden="true" />
      </button>
    </li>
  );
});

StationSelectorItem.displayName = 'StationSelectorItem';

export default StationSelectorItem;
