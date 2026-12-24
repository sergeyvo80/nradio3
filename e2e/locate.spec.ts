// Мишень в карточке станции: скролл списка к выбранной станции
import { test, expect } from '@playwright/test';
import { BASE, waitList, listState } from './helpers';

const LOCATE = 'button[aria-label="Show in list"], button[aria-label="Показать в списке"]';

test.describe('мишень «показать в списке»', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' });
    await waitList(page);
    // выбранная станция — из середины списка, список скроллим в начало
    await page.goto(`${BASE}/?station=cinemix`, { waitUntil: 'domcontentloaded' });
    await waitList(page);
    await page.evaluate(() => {
      const scroller = document.querySelector('nav[class*="StationSelector"]') as HTMLElement;
      scroller.scrollTop = 0;
    });
    await page.waitForTimeout(300);
  });

  test('свёрнутая панель: клик по мишени скроллит список к станции и подсвечивает', async ({ page }) => {
    // контейнер — в самый низ: выбранная станция (C, нулевое время) наверху,
    // так что скролл гарантированно длинный и направлен вверх
    await page.evaluate(() => {
      const scroller = document.querySelector('nav[class*="StationSelector"]') as HTMLElement;
      scroller.scrollTop = scroller.scrollHeight;
    });
    await page.waitForTimeout(300);
    const before = await listState(page);
    expect(before.scrollTop).toBeGreaterThan(100);
    // мишень в нижней (свёрнутой) панели
    await page.locator(`main[class*="Station"] ${LOCATE}`).first().click();
    // длинный smooth-скролл (~9000 px вверх) занимает до ~2 c — ждём
    // появления плашки в видимой области контейнера
    await page.waitForFunction(() => {
      const scroller = document.querySelector('nav[class*="StationSelector"]') as HTMLElement;
      const li = document.querySelector('li[data-slug="cinemix"]') as HTMLElement | null;
      if (!li) return false;
      const sr = scroller.getBoundingClientRect();
      const r = li.getBoundingClientRect();
      return r.top >= sr.top - 5 && r.bottom <= sr.bottom + 5;
    }, { timeout: 4000 });
    const after = await listState(page);
    expect(after.scrollTop).toBeLessThan(before.scrollTop);
    // вспышка: класс применён (1.6 с), затем снят
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => document.querySelector('li[data-slug="cinemix"]')?.classList.contains('nr-locate-flash') ?? false)).toBe(true);
    await page.waitForTimeout(1700);
    expect(await page.evaluate(() => document.querySelector('li[data-slug="cinemix"]')?.classList.contains('nr-locate-flash') ?? true)).toBe(false);
  });

  test('развёрнутая панель: мишень сворачивает карточку и скроллит список', async ({ page }) => {
    // разворачиваем карточку
    await page.evaluate(() => {
      document.querySelector('main[class*="Station"] h2')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    await page.waitForTimeout(500);
    expect(await page.locator('[class*="stats"]').count()).toBeGreaterThan(0);
    // мишень в развёрнутой панели (рядом с шевроном)
    await page.locator(`main[class*="Station"] ${LOCATE}`).first().click();
    await page.waitForTimeout(900);
    // карточка свернулась, список доскроллился до станции
    expect(await page.locator('[class*="stats"]').count()).toBe(0);
    const visible = await page.evaluate(() => {
      const scroller = document.querySelector('nav[class*="StationSelector"]') as HTMLElement;
      const li = document.querySelector<HTMLElement>('li[data-slug="cinemix"]');
      if (!li) return false;
      const r = li.getBoundingClientRect();
      return r.top >= scroller.getBoundingClientRect().top - 5 && r.bottom <= scroller.getBoundingClientRect().bottom + 5;
    });
    expect(visible).toBe(true);
  });

  test('мишень не выбирает станцию заново и не меняет порядок списка', async ({ page }) => {
    const before = await listState(page);
    await page.locator(`main[class*="Station"] ${LOCATE}`).first().click();
    await page.waitForTimeout(900);
    const after = await listState(page);
    // порядок не изменился, текущая — одна и та же
    expect(after.order.join('|')).toBe(before.order.join('|'));
    expect(after.currents).toBe(1);
  });
});
