import type { MetadataRoute } from 'next';

// robots.txt для поисковиков: всё открыто, карта сайта прилагается
const BASE_URL = process.env.BASE_URL || 'https://fm0.app';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: '/',
    },
    sitemap: `${BASE_URL}/sitemap.xml`,
  };
}
