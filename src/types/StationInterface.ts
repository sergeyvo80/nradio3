interface StationInterface {
  _id?: string; 
  slug: string;
  uuid?: string;
  dateAdded: string;
  dateUpdated: string;
  title: string;
  website?: string;
  description?: string;
  bitrate?: string;
  tags: string[];
  stream: string;
  disabled?: boolean;
  isLiked?: boolean;
  isLocal?: boolean;
  // рантайм-статистика (localStorage('playStats'), мержится в useStations):
  // количество запусков, время проигрывания в минутах, время добавления
  // в favorites (epoch ms) — сортировка «недавно добавленные»
  playCount?: number;
  playTimeMin?: number;
  lastAdded?: number;
}

export default StationInterface;
