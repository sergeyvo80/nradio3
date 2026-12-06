import React, { memo } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faPlay, faPause, faSpinner, faStar } from '@fortawesome/free-solid-svg-icons';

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
        {/* источник в скобках — блеклым, как в списке (span .source) */}
        <h2 className={styles.title}>
          {station.title.replace(/\s*\[[^\]]*\]\s*$/, '')}
          {getStationSource(station) !== 'local' && (
            <span className={styles.source}>{' [' + getStationSource(station) + ']'}</span>
          )}
        </h2>
        {/* строка меты: бейдж «New» (моложе недели) + битрейт + теги
            (все, через « · » — как раньше источник); источник из скобок
            убран — он и так в названии */}
        <div className={styles.sub}>
          {isStationNew(station) && <span className={styles.newBadge}>{t('newBadge')}</span>}
          {station.bitrate ? `${station.bitrate} kbps` : ''}
          {station.tags.length > 0 && ` · ${station.tags.join(' · ')}`}
        </div>
      </div>

      <div className={styles.actions}>
        {/* живой эквалайзер — пока станция реально воспроизводится;
            модификация player: высота = высоте звезды справа (22px) */}
        {playing && <LiveEq variant="player" />}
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
