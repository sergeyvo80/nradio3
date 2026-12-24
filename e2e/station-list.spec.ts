// e2e: дёрганье списка станций — воспроизводим РЕАЛЬНЫЙ поток
// (trusted-клики, автоплей разрешён, звук заглушён): клик по плашке ->
// выбор -> Play -> Playing -> LiveEq/stats/FLIP. Список живёт во
// внутреннем скролл-контейнере (окно не скроллится), поэтому скролл
// контейнера между рендерами НЕ должен порождать фантомные анимации.
// Запуск: базовый URL — прод-сборка :3003 (next start).
import { test, expect, chromium, type BrowserContext, type Page } from '@playwright/test';

const BASE = process.env.E2E_BASE || 'http://localhost:3003';

interface ListState {
  order: string[];
  animating: number;
  scrollTop: number;
  currents: number;
}

const state = (page: Page): Promise<ListState> =>
  page.evaluate(() => {
    const ul = document.querySelector('ul[class*="StationSelectorList"]');
    const items = Array.from(document.querySelectorAll<HTMLElement>('li[data-slug]'));
    return {
      order: items.map((x) => x.dataset.slug as string),
      animating: items.filter((x) => x.style.transition || x.style.transform).length,
      scrollTop: ul ? Math.round(ul.scrollTop) : -1,
      currents: items.filter((x) => x.className.includes('--current')).length,
    };
  });

test.describe('список станций: дёрганье при выборе и скролле', () => {
  let context: BrowserContext;
  let page: Page;

  test.beforeAll(async () => {
    const browser = await chromium.launch({
      args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio'],
    });
    context = await browser.newContext();
    page = await context.newPage();
    await page.goto(BASE, { waitUntil: 'domcontentloaded' });
    // ждём гидрацию списка (126+ плашек)
    await page.waitForFunction(() => document.querySelectorAll('li[data-slug]').length > 50, { timeout: 20000 });
  });

  test.afterAll(async () => {
    await context.close();
  });

  test('скролл контейнера между рендерами не порождает фантомных анимаций', async () => {
    // скроллим контейнер мышью (вне React), затем выбираем станцию —
    // рендер от playerState не должен анимировать список
    await page.evaluate(() => {
      const ul = document.querySelector('ul[class*="StationSelectorList"]') as HTMLElement;
      ul.scrollTop = 1200;
      ul.dispatchEvent(new Event('scroll'));
    });
    await page.waitForTimeout(300);
    const before = await state(page);
    const slug = await page.evaluate(
      () => (Array.from(document.querySelectorAll('li[data-slug]'))[40] as HTMLElement)?.dataset.slug as string,
    );
    await page.locator(`li[data-slug="${slug}"] a`).first().click();
    await page.waitForTimeout(150);
    const after = await state(page);
    // порядок не изменился (мгновенной пересортировки нет)
    expect(after.order.join(',')).toBe(before.order.join(','));
    // фантомных анимаций нет
    expect(after.animating).toBe(0);
    // выбралась одна станция
    expect(after.currents).toBe(1);
  });

  test('клик по 5 станциям подряд: порядок и скролл стабильны, анимаций нет', async () => {
    const slugs = await page.evaluate(
      () => (Array.from(document.querySelectorAll('li[data-slug]')).slice(50, 55) as HTMLElement[]).map((x) => x.dataset.slug as string),
    );
    expect(slugs.length).toBe(5);

    for (const slug of slugs) {
      // цель — в поле зрения заранее (как реальный пользователь: кликает видимое)
      await page.locator(`li[data-slug="${slug}"]`).first().scrollIntoViewIfNeeded();
      await page.waitForTimeout(120);
      const before = await state(page);
      await page.locator(`li[data-slug="${slug}"] a`).first().click();
      await page.waitForTimeout(150);
      const early = await state(page);
      expect(early.order.join(',')).toBe(before.order.join(','));
      expect(early.animating).toBe(0);
      expect(early.scrollTop).toBe(before.scrollTop);
      // и через секунду (Playing/LiveEq) — порядок тот же
      await page.waitForTimeout(1200);
      const later = await state(page);
      expect(later.order.join(',')).toBe(before.order.join(','));
      expect(later.animating).toBe(0);
    }
  });

  test('на 10-секундном тике порядок живёт: изменения плавные и небольшие', async () => {
    const slug = await page.evaluate(
      () => (Array.from(document.querySelectorAll('li[data-slug]'))[60] as HTMLElement)?.dataset.slug as string,
    );
    await page.locator(`li[data-slug="${slug}"] a`).first().click();
    await page.waitForTimeout(1500);

    const before = await state(page);
    await page.waitForTimeout(11500);
    const after = await state(page);
    if (after.order.join(',') !== before.order.join(',')) {
      const diff = before.order.filter((s, i) => after.order[i] !== s).length;
      expect(diff).toBeLessThan(before.order.length / 4);
    }
  });
});
