import StationInterface from '@/types/StationInterface';

// «новые» станции: добавлены в каталог не позднее недели назад
// (по dateAdded; отсутствие/кривая дата — не новые)
export const NEW_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

export const isStationNew = (station: StationInterface, now = Date.now()): boolean => {
  const added = Date.parse(station.dateAdded || '');
  if (Number.isNaN(added)) return false;
  return now - added <= NEW_WINDOW_MS;
};

// разбиение списка: «новые» — отдельным блоком сверху (свежие добавленные
// первыми), остальные — после; используется в списке All stations
export const partitionNew = (
  list: StationInterface[],
  now = Date.now(),
): [StationInterface[], StationInterface[]] => {
  const fresh: StationInterface[] = [];
  const rest: StationInterface[] = [];
  list.forEach((station) => {
    if (isStationNew(station, now)) fresh.push(station);
    else rest.push(station);
  });
  fresh.sort((a, b) => {
    const da = Date.parse(a.dateAdded || '') || 0;
    const db = Date.parse(b.dateAdded || '') || 0;
    return (db - da) || a.title.localeCompare(b.title);
  });
  return [fresh, rest];
};
