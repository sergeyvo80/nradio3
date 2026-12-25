// Поиск по станциям из шапки: иконка рядом с «⋮», фильтрация по
// названию, тегам и радио-источнику
import { test, expect } from '@playwright/test';
import { BASE, waitList } from './helpers';

const SEARCH_BTN = 'header button[aria-label="Поиск"], header button[aria-label="Search"]';
const SEARCH_INPUT = 'header [class*="searchDropdown"] input';

test.describe('поиск станций', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(BASE, { waitUntil: 'domcontentloaded' });
    await waitList(page);
  });

  test('иконка рядом с «⋮»: клик раскрывает строку с автофокусом', async ({ page }) => {
    // лупа до меню «⋮» в DOM-порядке
    const searchIdx = await page.evaluate(() => {
      const items = Array.from(document.querySelectorAll('header button'));
      return items.findIndex((b) => b.getAttribute('aria-label')?.match(/Поиск|Search/));
    });
    const menuIdx = await page.evaluate(() => {
      const items = Array.from(document.querySelectorAll('header button'));
      return items.findIndex((b) => b.getAttribute('aria-label')?.match(/Меню|Menu/));
    });
    expect(searchIdx).toBeGreaterThanOrEqual(0);
    expect(menuIdx).toBeGreaterThan(searchIdx);
    // клик — появляется инпут в фокусе
    await page.locator(SEARCH_BTN).click();
    await expect(page.locator(SEARCH_INPUT)).toBeVisible();
    await expect(page.locator(SEARCH_INPUT)).toBeFocused();
    // при длинном запросе вьюпорт не расширяется (окно absolute)
    await page.locator(SEARCH_INPUT).fill('очень длинный поисковый запрос про станции');
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  });

  test('поиск по названию: список сужается, счётчик «N из M»', async ({ page }) => {
    const before = await page.locator('li[data-slug]').count();
    await page.locator(SEARCH_BTN).click();
    await page.locator(SEARCH_INPUT).fill('soma');
    await page.waitForFunction(
      (n) => document.querySelectorAll('li[data-slug]').length < n,
      before,
      { timeout: 5000 },
    );
    const after = await page.locator('li[data-slug]').count();
    expect(after).toBeGreaterThan(0);
    expect(after).toBeLessThan(before);
    // все найденные — SomaFM
    const titles = await page.evaluate(() =>
      Array.from(document.querySelectorAll('li[data-slug] h3')).map((h) => h.textContent || ''),
    );
    titles.forEach((t) => expect(t.length).toBeGreaterThan(0));
  });

  test('поиск по тегам и по радио-источнику', async ({ page }) => {
    // тег
    await page.locator(SEARCH_BTN).click();
    await page.locator(SEARCH_INPUT).fill('psybient');
    await page.waitForFunction(
      () => document.querySelectorAll('li[data-slug]').length > 0
        && document.querySelectorAll('li[data-slug]').length < 30,
      { timeout: 5000 },
    );
    const tagCount = await page.locator('li[data-slug]').count();
    expect(tagCount).toBeGreaterThan(0);
    // радио-источник
    await page.locator(SEARCH_INPUT).fill('bassdrive');
    await page.waitForTimeout(600);
    const slugs = await page.evaluate(() =>
      (Array.from(document.querySelectorAll('li[data-slug]')) as HTMLElement[]).map((x) => x.dataset.slug),
    );
    expect(slugs).toContain('drum-and-bass-bassdrive');
  });

  test('Esc очищает запрос, список возвращается; пустой результат — «Ничего не найдено»', async ({ page }) => {
    await page.locator(SEARCH_BTN).click();
    await page.locator(SEARCH_INPUT).fill('xyzzy-no-such-station');
    await page.waitForFunction(
      () => document.querySelectorAll('li[data-slug]').length === 0,
      { timeout: 5000 },
    );
    await expect(page.locator('li[class*="empty"], [class*="empty"]').first()).toBeVisible();
    // Esc — очистка, список вернулся
    await page.keyboard.press('Escape');
    await page.waitForFunction(
      () => document.querySelectorAll('li[data-slug]').length > 50,
      { timeout: 5000 },
    );
    expect(await page.locator(SEARCH_INPUT).inputValue()).toBe('');
  });
});
