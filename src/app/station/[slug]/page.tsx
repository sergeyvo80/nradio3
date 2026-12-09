import React from 'react';

import stationData from '@/data/station.json';
import stationsData from '@/data/stations.json';
import { getBaseUrl, META_DESCRIPTION, META_TITLE } from '@/constants/meta';
import { getDisplayTitle } from '@/utils/getStationSource';
import getStationDescription from '@/utils/getStationDescription';
import findStationBySlug from '@/utils/findStationBySlug';
import StationInterface from '@/types/StationInterface';
import NRadioContainer from '@/containers/NRadioContainer';

import type { Metadata } from 'next';

interface Props {
  slug: string;
}

interface PageProps {
  params: Promise<Props>;
}

// SSG: прегенерируем страницу для каждой станции из локального json
// (+ стартовая). Неизвестные слаги (например, локальные станции пользователя
// с uuid) по-прежнему рендерятся по запросу — dynamicParams включён по умолчанию
export function generateStaticParams(): Array<{ slug: string }> {
  const stations = stationsData as unknown as StationInterface[];
  return [
    ...stations.map((station) => ({ slug: station.slug })),
    { slug: stationData.slug },
  ];
}

export const generateMetadata = async ({ params }: PageProps): Promise<Metadata> => {
  const { slug } = await params;

  const station = findStationBySlug(slug);

  // og:title / twitter:title — как и <title>: станция + бренд;
  // описание — уникальное по станции (жанры/источник), иначе поисковик
  // видит один и тот же текст на 126 страницах
  const title = `${getDisplayTitle(station)} — ${META_TITLE}`;
  const description = getStationDescription(station);

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      url: `${getBaseUrl()}/station/${station.slug}`,
      // images: {
      //   url: '',
      //   width: 1200,
      //   height: 630,
      // },
      siteName: getBaseUrl(),
    },
    twitter: {
      card: 'summary',
      title,
      description,
    },
    alternates: {
      canonical: `${getBaseUrl()}/station/${station.slug}`,
    },
  };
};

// JSON-LD для поисковиков: у страницы станции — RadioStation
// (жанры, битрейт, сайт станции), у Google это «структурированные данные»
const buildStationJsonLd = (station: StationInterface): string => JSON.stringify({
  '@context': 'https://schema.org',
  '@type': 'RadioStation',
  name: station.title.replace(/\s*\[[^\]]*\]\s*$/, ''),
  url: `${getBaseUrl()}/station/${station.slug}`,
  genre: station.tags,
  website: station.website,
  description: getStationDescription(station),
});

const StationPage = async ({ params }: PageProps): Promise<React.ReactNode> => {
  const { slug } = await params;

  const station = findStationBySlug(slug);

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: buildStationJsonLd(station) }}
      />
      <NRadioContainer slug={slug} />
    </>
  );
};

export default StationPage;
