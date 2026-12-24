// Названия треков из ICY-метаданных: поток поддерживаемой станции
// перехватывается route-перехватчиком и отдаёт фейковые байты с
// StreamTitle — проверяем отображение на карточке и живое обновление
import { test, expect } from '@playwright/test';
import { BASE, waitList } from './helpers';

const STREAM = 'https://strm112.1.fm/dance_mobile_mp3';
const SLUG = '1fm-dance';

// фейковый icy-байтовый поток: [16 байт аудио][len][метадата] x2
const bytes = (arr: number[]): Buffer => Buffer.from(arr);
const audio = (n: number): number[] => Array.from({ length: n }, () => 0x11);
const meta = (title: string): { len: number; bytes: number[] } => {
  const text = `StreamTitle='${title}';`;
  const arr = Array.from(text).map((c) => c.charCodeAt(0));
  arr.push(0);
  while (arr.length % 16 !== 0) arr.push(0x20);
  return { len: arr.length / 16, bytes: arr };
};

const buildFakeStream = (): Buffer => {
  const parts: Buffer[] = [];
  const m1 = meta('E2E Song One');
  const m2 = meta('E2E Song Two - Live Update');
  parts.push(bytes([...audio(16), m1.len, ...m1.bytes]));
  parts.push(bytes([...audio(16), m2.len, ...m2.bytes]));
  // «аудио» на добор — соединение держится открытым
  parts.push(bytes([...Array.from({ length: 65536 }, () => 0x11)]));
  return Buffer.concat(parts);
};

test.describe('названия треков (ICY)', () => {
  test('название появляется на карточке и обновляется живьём', async ({ page }) => {
    await page.route(`${STREAM}*`, (route) => route.fulfill({
      status: 200,
      headers: {
        'content-type': 'audio/mpeg',
        'icy-metaint': '16',
        'access-control-allow-origin': '*',
        'access-control-expose-headers': 'icy-metaint',
      },
      body: buildFakeStream(),
    }));
    await page.goto(`${BASE}/station/${SLUG}`, { waitUntil: 'domcontentloaded' });
    await waitList(page);

    const card = page.locator('main[class*="Station"]');

    // оба блока метаданных приходят почти одновременно — ассертим
    // ФИНАЛЬНЫЙ заголовок (последовательность блоков покрывает юнит-тест
    // createIcyMetaParser «два разных блока подряд»)
    await expect(card.locator('[class*="trackTitle"]')).toHaveText('E2E Song Two - Live Update', { timeout: 10000 });
  });

  test('на станции без поддержки названий строки трека нет', async ({ page }) => {
    // somafm не в списке поддерживаемых — fetch за названием не идёт
    let fetched = false;
    await page.route('**/groovesalad*', (route) => { fetched = true; return route.abort(); });
    await page.goto(`${BASE}/station/groove-salad-soma-fm`, { waitUntil: 'domcontentloaded' });
    await waitList(page);
    await page.waitForTimeout(1500);
    expect(fetched).toBe(false);
    expect(await page.locator('[class*="trackTitle"]').count()).toBe(0);
  });
});
