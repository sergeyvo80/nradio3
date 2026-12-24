// Общие помощники e2e: прод-сборка :3003, чистый origin на каждый рун.
import type { Page } from '@playwright/test';

export const BASE = process.env.E2E_BASE || 'http://localhost:3003';

/** дождаться гидрации списка (все плашки отрендерены) */
export async function waitList(page: Page, min = 50): Promise<void> {
  await page.waitForFunction(
    (n) => document.querySelectorAll('li[data-slug]').length >= n,
    min,
    { timeout: 20000 },
  );
}

/** состояние списка: порядок, анимации, скролл контейнера */
export function listState(page: Page) {
  return page.evaluate(() => {
    // скролл-контейнер списка — nav.StationSelector (не ul!)
    const scroller = document.querySelector('nav[class*="StationSelector"]');
    const items = Array.from(document.querySelectorAll<HTMLElement>('li[data-slug]'));
    return {
      order: items.map((x) => x.dataset.slug as string),
      animating: items.filter((x) => x.style.transition || x.style.transform).length,
      scrollTop: scroller ? Math.round(scroller.scrollTop) : -1,
      currents: items.filter((x) => x.className.includes('--current')).length,
    };
  });
}

/** открыть меню «⋮» в шапке (если выпадашка ещё не открыта) */
export async function openMenu(page: Page): Promise<void> {
  const dropdown = await page.locator('[class*="menuDropdown"]').count();
  if (!dropdown) {
    await page.locator('header button[aria-label="Меню"], header button[aria-label="Menu"]').first().click();
    await page.waitForSelector('[class*="menuDropdown"]', { timeout: 5000 });
    await page.waitForTimeout(150);
  }
}

/** секция списка по имени заголовка (учитывает язык) */
export function sectionHeader(page: Page, ru: string, en: string) {
  return page.locator(`li[class*="sectionRow"] button[class*="collapseBtn"]`, { hasText: `${ru}` }).or(
    page.locator(`li[class*="sectionRow"] button[class*="collapseBtn"]`, { hasText: `${en}` }),
  ).first();
}

/** кнопка сортировки секции (первая iconBtn в строке заголовка) */
export function sortButton(page: Page) {
  return page.locator('li[class*="sectionRow"] button[aria-label="Сортировка"], li[class*="sectionRow"] button[aria-label="Sorting"]').first();
}

export function filterButton(page: Page) {
  return page.locator('li[class*="sectionRow"] button[aria-label="Фильтр по тегам"], li[class*="sectionRow"] button[aria-label="Tag filter"]').first();
}
