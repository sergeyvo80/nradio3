import type { MetadataRoute } from 'next';

import stationData from '@/data/station.json';
import stationsData from '@/data/stations.json';
import StationInterface from '@/types/StationInterface';

// карта сайта: главная, /station и по странице на каждую станцию каталога.
// lastModified — свежая дата обновления каталога (контент меняется при
// редактировании stations.json -> пересборка)
const BASE_URL = process.env.BASE_URL || 'https://fm0.app';

export default function sitemap(): MetadataRoute.Sitemap {
  const stations = [stationData, ...(stationsData as unknown as StationInterface[])];

  const lastModifiedList = stations
    .map((station) => Date.parse(station.dateUpdated || station.dateAdded || '') || 0)
    .filter((time) => time > 0);
  const lastModified = lastModifiedList.length > 0 ? new Date(Math.max(...lastModifiedList)) : new Date();

  return [
    { url: `${BASE_URL}/`, lastModified, changeFrequency: 'daily', priority: 1 },
    { url: `${BASE_URL}/station`, lastModified, changeFrequency: 'daily', priority: 0.9 },
    ...stations.map((station) => ({
      url: `${BASE_URL}/station/${station.slug}`,
      lastModified: new Date(Date.parse(station.dateUpdated || station.dateAdded || '') || lastModified.getTime()),
      changeFrequency: 'weekly' as const,
      priority: 0.7,
    })),
  ];
}
