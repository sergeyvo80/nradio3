import React from 'react';

import StationInterface from '@/types/StationInterface';
import PlayerStateEnum from '@/types/PlayerStateEnum';

import StationList from './StationSelectorList/StationSelectorList';
import styles from './StationSelector.module.scss';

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

const StationSelector = ({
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
}: Props) => (
  <nav className={`${styles.StationSelector} StationSelector`}>
    <StationList
      stations={stations}
      searchQuery={searchQuery}
      slug={slug}
      playingSlug={playingSlug}
      playerState={playerState}
      onLike={onLike}
      onSelect={onSelect}
      onPlay={onPlay}
      onPause={onPause}
      onDeleteStation={onDeleteStation}
    />
  </nav>
);

StationSelector.displayName = 'StationSelector';

export default StationSelector;
