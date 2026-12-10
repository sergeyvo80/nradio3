import React from 'react';

import { getBaseUrl, META_DESCRIPTION, META_TITLE } from '@/constants/meta';
import { getDisplayTitle } from '@/utils/getStationSource';
import findStationBySlug from '@/utils/findStationBySlug';
import NRadioContainer from '@/containers/NRadioContainer';

import type { Metadata } from 'next';

const DEFAULT_SLUG = 'groove-salad-soma-fm';

// SSG: главная не читает searchParams — выбор станции целиком клиентский
// (NRadioContainer сам учитывает ?station= и lastStation при монтировании),
// поэтому страница прегенерируется в статический html
export const generateMetadata = (): Metadata => {
  const stationItem = findStationBySlug();

  // og:title / twitter:title — как и <title>: станция + бренд
  const title = `${getDisplayTitle(stationItem)} — ${META_TITLE}`;

  return {
    title,
    description: META_DESCRIPTION,
    openGraph: {
      title,
      description: META_DESCRIPTION,
      url: getBaseUrl(),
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
      description: META_DESCRIPTION,
    },
    alternates: {
      // главная — canonical СО слешем: Google нормализует корень к форме
      // '/', sitemap записан так же — пусть все сигналы совпадают
      canonical: `${getBaseUrl()}/`,
    },
  };
};

const HomePage = (): React.ReactNode => {
  return <NRadioContainer slug={DEFAULT_SLUG} />;
};

export default HomePage;
