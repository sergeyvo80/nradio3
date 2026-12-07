import React, { memo } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faEarthAmericas, faPlay, faPause, faSpinner, faStar } from '@fortawesome/free-solid-svg-icons';

import StationInterface from '@/types/StationInterface';
import PlayerStateEnum from '@/types/PlayerStateEnum';
import getStationSource from '@/utils/getStationSource';
import { isStationNew } from '@/utils/newStations';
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
  const { t } = useLang();
  const playing = playerState === PlayerStateEnum.Playing;
  // Play/Pause — переходные состояния: крутим спиннер и не даём кликать
  const loading = playerState === PlayerStateEnum.Play || playerState === PlayerStateEnum.Pause;

  return (
    <main className={[styles.Station, station.isLiked ? styles['--liked'] : ''].join(' ')}>
      {/* круглая кнопка play: акцентный круг, треугольник цвета фона (как в макете) */}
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
      </div>

      <div className={styles.txt}>
        {/* название станции + индикатор в ОДНОЙ строке: играет —
            эквалайзер (клик останавливает поток), не играет — пустота
            (запуск — только круглой кнопкой play слева) */}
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
        </div>
        {/* строка меты: бейдж «New» (моложе недели) + битрейт + теги —
            шрифты как в списке (13.2px / vwMax(12px)) */}
        <div className={styles.sub}>
          {isStationNew(station) && <span className={styles.newBadge}>{t('newBadge')}</span>}
          {station.bitrate ? `${station.bitrate} kbps` : ''}
          {station.tags.length > 0 && ` · ${station.tags.join(' · ')}`}
        </div>
        {/* название радио с иконкой — НИЖНЯЯ строка, целиком кликабельно:
            сайт станции в новом окне (иконка ПЕРЕД названием, как в списке) */}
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

      <div className={styles.actions}>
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

      {error !== undefined && <div className={styles.error}>Error: {error}</div>}
    </main>
  );
});

Station.displayName = 'Station';

export default Station;
