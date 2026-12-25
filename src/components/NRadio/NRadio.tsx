import React from 'react';
import { useCallback, useState } from 'react';

import StationInterface from '@/types/StationInterface';
import PlayerStateEnum from '@/types/PlayerStateEnum';
import NewStationInterface from '@/types/NewStationInterface';

import Header from '../Header/Header';
import StationSelector from '../StationSelector/StationSelector';
import Station from '../Station/Station';
import Modal from '../Modal/Modal';
import About from '../About/About';
import NewStation from '../NewStation/NewStation';
import useLang from '@/hooks/useLang';

import styles from './NRadio.module.scss';


interface NRadioProps {
  title: string;
  station: StationInterface;
  stations: StationInterface[];
  playerState?: PlayerStateEnum;
  /** поисковый запрос (шапка -> фильтр списков) */
  searchQuery: string;
  onSearchChange: (value: string) => void;
  /** название трека из ICY-метаданных потока (только CORS-станции) */
  trackTitle?: string;
  onPlay: () => void;
  onPause: () => void;
  onLike: (slug: string) => void;
  onNewStationAdd: (data: NewStationInterface) => void;
  onSelect: (slug: string) => void;
  error?: string;
  onDeleteStation: (slug: string) => void;
}

// эквалайзер «играет» в списке показываем только у станции,
// которая реально воспроизводится (playerState === Playing)

const NRadio = ({
  title,
  station,
  stations,
  playerState,
  searchQuery,
  onSearchChange,
  trackTitle,
  onPlay,
  onPause,
  onLike,
  onNewStationAdd,
  onSelect,
  error,
  onDeleteStation,
}: NRadioProps): React.ReactNode => {
  const [isOpenAbout, setIsOpenAbout] = useState<boolean>(false);
  const [isOpenNewStation, setIsOpenNewStation] = useState<boolean>(false);
  const [isSent, setIsSent] = useState<boolean>(false);
  // поиск: открыт ли ввод; ТЕКСТ живёт в контейнере (прокидывается)
  const [searchOpen, setSearchOpen] = useState<boolean>(false);
  const { t } = useLang();
  const toggleAboutHandler = () => setIsOpenAbout(!isOpenAbout);
  const toggleOpenNewStation = useCallback(() => {
    setIsOpenNewStation(!isOpenNewStation);
    setIsSent(false);
  }, [setIsOpenNewStation, isOpenNewStation, setIsSent]);

  const handleNewStationAdd = (newStation: NewStationInterface) => {
    onNewStationAdd(newStation);
    setIsSent(true);
    // setIsOpenNewStation(false);
  };

  return (
    <div className={styles.NRadio}>
      <Header
        title={title}
        playerState={playerState}
        searchQuery={searchQuery}
        searchOpen={searchOpen}
        onSearchToggle={() => {
          setSearchOpen((prev) => !prev);
          if (searchOpen) onSearchChange('');
        }}
        onSearchChange={onSearchChange}
        onOpenAbout={toggleAboutHandler}
        onOpenNewStation={toggleOpenNewStation}
      />
      <StationSelector
        stations={stations}
        searchQuery={searchQuery}
        slug={station.slug}
        // эквалайзер в списке — только у реально играющей станции
        playingSlug={playerState === PlayerStateEnum.Playing ? station.slug : undefined}
        playerState={playerState}
        onLike={onLike}
        onSelect={onSelect}
        onPlay={onPlay}
        onPause={onPause}
        onDeleteStation={onDeleteStation}
      />
      <Station
        station={station}
        playerState={playerState}
        trackTitle={trackTitle}
        onPlay={onPlay}
        onPause={onPause}
        onLike={onLike}
        error={error}
      />
      <Modal title={t('about')} isOpen={isOpenAbout} onClose={toggleAboutHandler}>
        <About />
      </Modal>
      <Modal title={t('newStation')} isOpen={isOpenNewStation} onClose={toggleOpenNewStation}>
        <NewStation
          onNewStationAdd={handleNewStationAdd}
          isSent={isSent}
          onOkButton={toggleOpenNewStation}
        />
      </Modal>
    </div>
  );
};

NRadio.displayName = 'NRadio';

export default NRadio;
