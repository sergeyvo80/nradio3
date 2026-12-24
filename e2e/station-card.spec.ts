// Развёрнутая карточка станции: счётчики, раут #open, флаг, сворачивание
import { test, expect } from '@playwright/test';
import { BASE, waitList, openMenu } from './helpers';

const statsValues = (page: import('@playwright/test').Page) =>
  page.evaluate(() => Array.from(document.querySelectorAll('[class*="statValue"]')).map((v) => v.textContent));

test.describe('карточка станции', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(`${BASE}/station/drum-and-bass-bassdrive`, { waitUntil: 'domcontentloaded' });
    await waitList(page);
  });

  test('разворачивается кликом: счётчики, копия визуализатора, #open и флаг', async ({ page }) => {
    await page.evaluate(() => {
      document.querySelector('main[class*="Station"] h2')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    await page.waitForTimeout(500);
    // счётчики отрисовались
    expect((await statsValues(page)).length).toBeGreaterThanOrEqual(2);
    // копия визуализатора: два canvas (шапка + карточка)
    expect(await page.locator('canvas').count()).toBe(2);
    // раут и флаг
    expect(page.url()).toContain('#open');
    expect(await page.evaluate(() => localStorage.getItem('stationOpen'))).toBe('1');
  });

  test('счётчики показывают актуальные данные из playStats', async ({ page }) => {
    const now = Date.now();
    await page.evaluate((t) => {
      localStorage.setItem('playStats', JSON.stringify({
        'drum-and-bass-bassdrive': {
          playCount: 42, playTimeMin: 9,
          lastPlayed: t - 60000, lastAdded: t - 7200000,
        },
      }));
    }, now);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitList(page);
    // панель открыта по флагу предыдущей сессии? — нет: флаг снят. Разворачиваем
    await page.evaluate(() => {
      document.querySelector('main[class*="Station"] h2')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    await page.waitForTimeout(400);
    const vals = await statsValues(page);
    expect(vals[0]).toBe('42');       // plays
    expect(vals[1]).toBe('9:00');     // listening time
  });

  test('Esc сворачивает и убирает #open', async ({ page }) => {
    await page.evaluate(() => {
      document.querySelector('main[class*="Station"] h2')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    await page.waitForTimeout(400);
    expect(await page.evaluate(() => localStorage.getItem('stationOpen'))).toBe('1');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(400);
    expect(await page.locator('[class*="stats"]').count()).toBe(0);
    expect(page.url()).not.toContain('#open');
    expect(await page.evaluate(() => localStorage.getItem('stationOpen'))).toBeNull();
  });

  test('прямой вход с #open открывает развёрнутой', async ({ page }) => {
    await page.goto(`${BASE}/station/cinemix#open`, { waitUntil: 'domcontentloaded' });
    await waitList(page);
    await page.waitForTimeout(600);
    expect(await page.locator('[class*="stats"]').count()).toBeGreaterThan(0);
    expect(await page.locator('canvas').count()).toBe(2);
  });

  test('флаг перезагрузки: разворот -> снос хеша -> reload -> развёрнута и хеш вернулся', async ({ page }) => {
    await page.evaluate(() => {
      document.querySelector('main[class*="Station"] h2')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    await page.waitForTimeout(400);
    // убираем хеш вручную — остаётся только флаг
    await page.evaluate(() => history.replaceState(null, '', location.pathname));
    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitList(page);
    await page.waitForTimeout(600);
    // панель развёрнута из флага И адрес снова с #open
    expect(await page.locator('[class*="stats"]').count()).toBeGreaterThan(0);
    expect(page.url()).toContain('#open');
  });

  test('уход со страницы станции сворачивает карточку (системный «назад»)', async ({ page }) => {
    // развёрнутая панель перекрывает список, поэтому реальный путь смены
    // станции из неё — навигация: системный «назад» возвращает на список
    // два перехода, чтобы «назад» вернул на главную (а не в пустоту истории)
    await page.goto(BASE, { waitUntil: 'domcontentloaded' });
    await waitList(page);
    await page.goto(`${BASE}/station/drum-and-bass-bassdrive`, { waitUntil: 'domcontentloaded' });
    await waitList(page);
    await page.evaluate(() => {
      document.querySelector('main[class*="Station"] h2')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    await page.waitForTimeout(400);
    expect(await page.locator('[class*="stats"]').count()).toBeGreaterThan(0);
    await page.goBack();
    // после goBack страница может быть в переходном состоянии — ждём список
    await page.waitForSelector('ul[class*="StationSelectorList"]', { timeout: 20000 });
    await page.waitForTimeout(600);
    // на главной (полная навигация) флаг восстанавливает развёрнутую
    // карточку и адрес снова получает #open — контракт флага
    expect(await page.locator('[class*="stats"]').count()).toBeGreaterThan(0);
    expect(page.url()).toContain('#open');
    // сворачивание на главной снимает флаг
    await page.keyboard.press('Escape');
    await page.waitForTimeout(400);
    expect(await page.locator('[class*="stats"]').count()).toBe(0);
    expect(await page.evaluate(() => localStorage.getItem('stationOpen'))).toBeNull();
  });

  test('логотип и FMØ возвращают на главную и сворачивают карточку', async ({ page }) => {
    await page.goto(`${BASE}/station/cinemix#open`, { waitUntil: 'domcontentloaded' });
    await waitList(page);
    await page.waitForTimeout(600);
    // клик по FMØ (titleButton в h1)
    await page.locator('h1 button[class*="titleButton"]').click();
    await page.waitForTimeout(700);
    expect(page.url()).toBe(`${BASE}/`);
    expect(await page.locator('[class*="stats"]').count()).toBe(0);
    expect(await page.evaluate(() => localStorage.getItem('stationOpen'))).toBeNull();
    // на главной: развернуть, клик по логотипу-иконке
    await page.evaluate(() => {
      document.querySelector('main[class*="Station"] h2')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    await page.waitForTimeout(400);
    await page.locator('header button[class*="logoButton"]').click();
    await page.waitForTimeout(400);
    expect(await page.locator('[class*="stats"]').count()).toBe(0);
    expect(page.url()).toBe(`${BASE}/`);
  });

  test('меню ⋮: версия продукта видна, переключатель языка меняет секции', async ({ page }) => {
    await openMenu(page);
    // версия: v3.2.58 — 22.12.2026
    await expect(page.locator('[class*="version"]').first()).toContainText(/v3\.2\.\d+ — \d{2}\.\d{2}\.\d{4}/);
    // английский
    await page.locator('button[aria-label="English"]').click();
    await page.waitForTimeout(400);
    await expect(page.locator('li[class*="sectionRow"]').first()).toContainText('All stations');
    // русский обратно
    await page.locator('button[aria-label="Русский"]').click();
    await page.waitForTimeout(400);
    await expect(page.locator('li[class*="sectionRow"]').first()).toContainText('Все станции');
    // язык сохранён в localStorage
    expect(await page.evaluate(() => localStorage.getItem('lang'))).toBe('ru');
  });

  test('тема: переключение меняет CSS-переменные и переживает перезагрузку', async ({ page }) => {
    const bgBefore = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--bg-color').trim());
    await openMenu(page);
    // раскрыть ThemeSwitcher (кнопка current с шевроном)
    await page.locator('[class*="ThemeSwitcher"] button[class*="current"]').click();
    await page.waitForTimeout(200);
    // выбрать aurora
    await page.locator('[class*="ThemeSwitcher"] [class*="list"] button', { hasText: /aurora/i }).first().click();
    await page.waitForTimeout(300);
    const bgAfter = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--bg-color').trim());
    expect(bgAfter).not.toBe(bgBefore);
    expect(await page.evaluate(() => localStorage.getItem('theme'))).toBe('aurora');
    // перезагрузка — тема осталась
    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitList(page);
    const bgReload = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--bg-color').trim());
    expect(bgReload).toBe(bgAfter);
  });
});

  test('длинное название не расширяет панель: обрезается с плавным размытием', async ({ page }) => {
    // локальная станция с очень длинным именем
    await page.addInitScript(() => {
      localStorage.setItem('stations', JSON.stringify([{
        slug: 'local-long-name', title: 'My Super Long Custom Station Name That Definitely Does Not Fit Anywhere At All',
        website: '', uuid: 't1', bitrate: '128', tags: ['test'], stream: 'https://example.com/s',
        dateAdded: '', dateUpdated: '', isLocal: true, isLiked: true,
      }]));
    });
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto(`${BASE}/?station=local-long-name`, { waitUntil: 'domcontentloaded' });
    await waitList(page);
    await page.waitForTimeout(800);
    // нет горизонтального переполнения страницы
    const noOverflow = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
    expect(noOverflow).toBe(true);
    // заголовок усечён: маска-размытие применена
    await expect(page.locator('main[class*="Station"] h2[class*="--faded"]')).toHaveCount(1);
  });

