import StationInterface from '@/types/StationInterface';
import getStationSource from './getStationSource';

// уникальное описание станции для мета-тегов и JSON-LD:
// 1) родное description станции (есть у части каталога, напр. SomaFM);
// 2) иначе генерируем из жанров и источника — чтобы у каждой страницы
//    был свой текст (поисковики не любят дубли описаний)
export default function getStationDescription(station: StationInterface): string {
  if (station.description) return station.description;

  const name = station.title.replace(/\s*\[[^\]]*\]\s*$/, '');
  const source = getStationSource(station);
  const genres = (station.tags || []).slice(0, 3).join(', ');
  const bitrate = station.bitrate ? ` at ${station.bitrate}kbps` : '';

  const sourcePart = source !== 'local' ? ` from ${source}` : '';
  const genrePart = genres ? ` ${genres}` : ' music';

  return (
    `Listen to ${name}${sourcePart} online free${bitrate} —` +
    `${genrePart} radio, live 24/7. No registration, favorites and` +
    ` playlists on FM0 online radio.`
  );
}
