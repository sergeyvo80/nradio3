// SEO/PWA: sitemap, robots, manifest, метаданные и SSG-страницы
// (request-based — без браузера)
import { test, expect } from '@playwright/test';
import { BASE } from './helpers';

test.describe('SEO и PWA', () => {
  test('главная: 200, prerender, canonical, title, JSON-LD RadioStation', async ({ request }) => {
    const r = await request.get(`${BASE}/`);
    expect(r.status()).toBe(200);
    expect(r.headers()['x-nextjs-prerender']).toContain('1');
    const html = await r.text();
    expect(html).toContain('<link rel="canonical" href="https://fm0.app/"/>');
    expect(html).toMatch(/<title>.+FM0/);
    // JSON-LD RadioStation — только на страницах станций (см. seo станции)
    expect(html).not.toContain('"@type":"RadioStation"');
    // описание каталога с актуальным числом станций
    expect(html).toMatch(/name="description" content="FM0 is a free online radio: 132 stations/);
  });

  test('страница станции: 200, self-canonical, метаданные по слагу', async ({ request }) => {
    const r = await request.get(`${BASE}/station/drum-and-bass-bassdrive`);
    expect(r.status()).toBe(200);
    expect(r.headers()['x-nextjs-prerender']).toContain('1');
    const html = await r.text();
    expect(html).toContain('<link rel="canonical" href="https://fm0.app/station/drum-and-bass-bassdrive"/>');
    expect(html).toContain('Drum &amp; Bass');
    expect(html).toContain('"@type":"RadioStation"');
  });

  test('новые breakbeat-станции отдают страницы и входят в sitemap', async ({ request }) => {
    for (const slug of ['truskool-breaks', 'breakbeat-ravetrax', 'sprawl-rave', 'uk-bass-ukbassradio', 'cyb-radio', 'underground-bass']) {
      const r = await request.get(`${BASE}/station/${slug}`);
      expect(r.status(), slug).toBe(200);
    }
    const sm = await request.get(`${BASE}/sitemap.xml`);
    expect(sm.status()).toBe(200);
    const xml = await sm.text();
    expect(xml).toContain('/station/truskool-breaks');
    expect(xml).toContain('/station/underground-bass');
    // 131 станция + главная + /station
    expect(xml.match(/<loc>/g)?.length).toBeGreaterThanOrEqual(133);
  });

  test('robots.txt: хост и sitemap', async ({ request }) => {
    const r = await request.get(`${BASE}/robots.txt`);
    expect(r.status()).toBe(200);
    const body = await r.text();
    expect(body).toContain('Sitemap:');
    expect(body).toContain('fm0.app');
  });

  test('manifest: name FM0, иконки', async ({ request }) => {
    const r = await request.get(`${BASE}/manifest.webmanifest`);
    expect(r.status()).toBe(200);
    const m = await r.json();
    expect(m.name).toContain('FM0');
    expect(m.icons?.length).toBeGreaterThan(0);
  });

  test('неизвестный слаг рендерится по запросу (dynamicParams)', async ({ request }) => {
    const r = await request.get(`${BASE}/station/definitely-not-a-station`);
    expect(r.status()).toBe(200);
  });

  test('страница /station: 200 с canonical на главную', async ({ request }) => {
    const r = await request.get(`${BASE}/station`);
    expect(r.status()).toBe(200);
    const html = await r.text();
    expect(html).toContain('<link rel="canonical" href="https://fm0.app"/>');
  });
});
