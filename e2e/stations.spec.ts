// Каталог: рендер, выбор станции, сортировки, фильтры, секции, лайки
import { test, expect } from '@playwright/test';
import { BASE, waitList, listState, openMenu, sortButton, filterButton } from './helpers';

test.describe('каталог станций', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(BASE, { waitUntil: 'domcontentloaded' });
    await waitList(page);
  });

  test('рендерится весь каталог: 131 плашка + счётчик «132» в заголовке', async ({ page }) => {
    const count = await page.locator('li[data-slug]').count();
    expect(count).toBeGreaterThanOrEqual(131);
    await expect(page.locator('li[class*="sectionRow"]').first()).toContainText('132');
  });

  test('выбор станции: --current единственный, URL /station/<слаг>, lastStation сохранён', async ({ page }) => {
    const slug = await page.evaluate(
      () => (Array.from(document.querySelectorAll('li[data-slug]'))[20] as HTMLElement).dataset.slug as string,
    );
    await page.locator(`li[data-slug="${slug}"] a`).first().click();
    await page.waitForTimeout(400);
    const st = await listState(page);
    expect(st.currents).toBe(1);
    expect(page.url()).toContain(`/station/${slug}`);
    const last = await page.evaluate(() => localStorage.getItem('lastStation'));
    expect(last).toBe(slug);
    // нижняя панель показывает выбранную станцию (имя из плашки)
    const plateTitle = await page.locator(`li[data-slug="${slug}"] h3`).first().textContent();
    await expect(page.locator('main[class*="Station"] h2')).toHaveText((plateTitle || '').trim());
  });

  test('сортировка по времени эфира: выбор, сохранение, восстановление', async ({ page }) => {
    await sortButton(page).click();
    // режим по умолчанию — time (первым пунктом в меню)
    await expect(page.locator('[class*="popup"] [class*="--active"]').first()).toContainText(/времени эфира|listening time/i);
    // выбрать «по последнему проигрыванию»
    await page.locator('[class*="popup"] button', { hasText: /последнему проигрыванию|Last played/ }).first().click();
    await page.waitForTimeout(300);
    const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('listSort') || '{}'));
    expect(stored.all).toBe('last');
    // перезагрузка — сортировка восстановилась
    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitList(page);
    await sortButton(page).click();
    await expect(page.locator('[class*="popup"] [class*="--active"]').first()).toContainText(/последнему проигрыванию|Last played/i);
  });

  test('фильтр по тегам: выбор тега уменьшает список, «Сбросить» возвращает', async ({ page }) => {
    const before = await page.locator('li[data-slug]').count();
    await filterButton(page).click();
    // первый чекбокс тега в попапе
    const popup = page.locator('[class*="TagFilter"] [class*="popup"], [class*="popup"]').first();
    // первый чекбокс — «w/o favorites» (в диалоге All stations), теги — после него
    await popup.locator('input[type="checkbox"]').nth(1).check();
    await page.waitForTimeout(400);
    const after = await page.locator('li[data-slug]').count();
    expect(after).toBeLessThan(before);
    // бейдж количества выбранных тегов
    await expect(page.locator('button[aria-label*="Фильтр"][class*="iconBtn"] [class*="badge"], button[aria-label*="Tag filter"][class*="iconBtn"] [class*="badge"]').first()).toBeVisible();
    // сброс
    await popup.locator('button', { hasText: /Сбросить|Clear|Reset/ }).first().click();
    await page.waitForTimeout(400);
    expect(await page.locator('li[data-slug]').count()).toBe(before);
  });

  test('w/o favorites: лайкнутые скрываются из общего списка по умолчанию', async ({ page }) => {
    // лайкнуть станцию
    const slug = await page.evaluate(
      () => (Array.from(document.querySelectorAll('li[data-slug]'))[30] as HTMLElement).dataset.slug as string,
    );
    await page.locator(`li[data-slug="${slug}"] button[aria-label*="понравившиеся"], li[data-slug="${slug}"] button[aria-label*="favorites"]`).first().click();
    await page.waitForTimeout(400);
    // секция favorites появилась
    await expect(page.locator('li[class*="sectionRow"]', { hasText: /Понравившиеся|Favorites/ }).first()).toBeVisible();
    // в общем списке лайкнутой станции нет (w/o favorites по умолчанию)
    expect(await page.locator(`li[data-slug="${slug}"]`).count()).toBe(1); // только в favorites
    // счётчик «N из 132»
    await expect(page.locator('li[class*="sectionRow"]').last()).toContainText(/из 132|of 132/);
  });

  test('лайк: сохраняется в localStorage и переживает перезагрузку, снимается повторно', async ({ page }) => {
    const slug = await page.evaluate(
      () => (Array.from(document.querySelectorAll('li[data-slug]'))[10] as HTMLElement).dataset.slug as string,
    );
    await page.locator(`li[data-slug="${slug}"] button[class*="likeButton"]`).first().click();
    await page.waitForTimeout(400);
    const saved = JSON.parse(await page.evaluate(() => localStorage.getItem('stations') || '[]')) as Array<{ slug: string; isLiked?: boolean }>;
    expect(saved.find((s) => s.slug === slug)?.isLiked).toBe(true);
    // favorites секцией СВЕРХУ «Все станции» после перезагрузки
    // (блок «новых» станций плывёт выше всего — сверяем позиции)
    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitList(page);
    await page.waitForFunction((s) => {
      const items = Array.from(document.querySelectorAll<HTMLElement>('li[data-slug]'));
      const liked = items.find((x) => x.dataset.slug === s);
      const allHeader = Array.from(document.querySelectorAll('li[class*="sectionRow"]'))
        .find((x) => /Все станции|All stations/.test(x.textContent || ''));
      if (!liked || !allHeader) return false;
      return liked.getBoundingClientRect().top < allHeader.getBoundingClientRect().top;
    }, slug, { timeout: 10000 });
    // снять лайк
    await page.locator(`li[data-slug="${slug}"] button[class*="likeButton"]`).first().click();
    await page.waitForTimeout(400);
    const saved2 = JSON.parse(await page.evaluate(() => localStorage.getItem('stations') || '[]')) as Array<{ slug: string; isLiked?: boolean }>;
    expect(saved2.find((s) => s.slug === slug)?.isLiked).toBe(false);
  });

  test('свёртка секции: список скрывается и возвращается, состояние в localStorage', async ({ page }) => {
    await page.locator('li[class*="sectionRow"] button[class*="collapseBtn"]').first().click();
    await page.waitForFunction(() => document.querySelectorAll('li[data-slug]').length === 0, { timeout: 10000 });
    const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('sectionsCollapsed') || '{}'));
    expect(Object.values(stored).some(Boolean)).toBe(true);
    await page.reload({ waitUntil: 'domcontentloaded' });
    // свёрнутое состояние пережило перезагрузку: SSR отдаёт все плашки,
    // сохранённая свёртка применяется после гидрации — ждём её
    await page.waitForFunction(
      () => document.querySelectorAll('li[data-slug]').length === 0,
      { timeout: 15000 },
    );
    // развернуть обратно
    await page.locator('li[class*="sectionRow"] button[class*="collapseBtn"]').first().click();
    await page.waitForFunction(() => document.querySelectorAll('li[data-slug]').length > 100, { timeout: 10000 });
  });

  test('глубокая ссылка ?station=<слаг> открывает станцию и переписывает адрес', async ({ page }) => {
    const slug = 'drum-and-bass-bassdrive';
    await page.goto(`${BASE}/?station=${slug}`, { waitUntil: 'domcontentloaded' });
    await waitList(page);
    await page.waitForTimeout(500);
    const st = await listState(page);
    expect(st.currents).toBe(1);
    expect(page.url()).toContain(`/station/${slug}`);
  });

  test('последняя станция восстанавливается при старте (lastStation)', async ({ page }) => {
    await page.goto(`${BASE}/?station=cinemix`, { waitUntil: 'domcontentloaded' });
    await waitList(page);
    await page.waitForTimeout(400);
    await page.goto(BASE, { waitUntil: 'domcontentloaded' });
    await waitList(page);
    await page.waitForTimeout(500);
    const st = await listState(page);
    expect(st.currents).toBe(1);
    expect(page.url()).toContain('/station/cinemix');
  });
});
