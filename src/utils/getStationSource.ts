import StationInterface from '@/types/StationInterface';

// источник станции из названия: «Groove Salad [SomaFM]» → «SomaFM»;
// у локальных станций без скобок — «local»
const getStationSource = (station: StationInterface): string => {
  const match = station.title.match(/\[([^\]]+)\]\s*$/);
  return match ? match[1] : 'local';
};

// название станции для тайтла/мета: «Groove Salad · SomaFM» — через точку,
// как в списке, без квадратных скобок; у станций без источника — голое имя
export const getDisplayTitle = (station: StationInterface): string => {
  const name = station.title.replace(/\s*\[[^\]]*\]\s*$/, '');
  const source = getStationSource(station);
  return source === 'local' ? name : `${name} · ${source}`;
};

export default getStationSource;
