// Визуализатор: циклы режимов, общий шаг шапка<->карточка, фуллскрин
import { test, expect } from '@playwright/test';
import { BASE, waitList } from './helpers';

/** «отпечаток» канваса: доля непустых пикселей + средний цвет */
const fingerprint = (page: import('@playwright/test').Page, index = 0) =>
  page.evaluate((i) => {
    const c = document.querySelectorAll('canvas')[i] as HTMLCanvasElement | undefined;
    if (!c) return null;
    const ctx = c.getContext('2d');
    if (!ctx) return null;
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    let painted = 0;
    let r = 0;
    let g = 0;
    let b = 0;
    for (let p = 0; p < d.length; p += 4) {
      if (d[p + 3] > 10) {
        painted += 1;
        r += d[p];
        g += d[p + 1];
        b += d[p + 2];
      }
    }
    return {
      painted,
      avg: painted ? [Math.round(r / painted), Math.round(g / painted), Math.round(b / painted)] : [0, 0, 0],
    };
  }, index);

test.describe('визуализатор', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(`${BASE}/station/drum-and-bass-bassdrive`, { waitUntil: 'domcontentloaded' });
    await waitList(page);
  });

  test('клик по панели циклит режимы (канвас меняется)', async ({ page }) => {
    await page.waitForTimeout(800);
    const f1 = await fingerprint(page, 0);
    // клик по компактной панели (обёртка визуализатора в шапке)
    await page.locator('header [class*="Visualizer"]').first().click();
    await page.waitForTimeout(400);
    const f2 = await fingerprint(page, 0);
    // treewave -> tree: другой режим = другой рисунок
    expect(f2).not.toBeNull();
    expect(f1).not.toBeNull();
    const diff = Math.abs((f2?.avg[0] ?? 0) - (f1?.avg[0] ?? 0))
      + Math.abs((f2?.avg[1] ?? 0) - (f1?.avg[1] ?? 0));
    expect(diff).toBeGreaterThan(4);
  });

  test('общий шаг: клик по копии в карточке меняет и шапку', async ({ page }) => {
    // развернуть карточку
    await page.evaluate(() => {
      document.querySelector('main[class*="Station"] h2')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    await page.waitForTimeout(600);
    const headerBefore = await fingerprint(page, 0);
    // клик по ШИРОКОЙ копии (второй canvas) — wrapper визуализатора в карточке
    await page.locator('main [class*="Visualizer"][class*="--station"]').first().click();
    await page.waitForTimeout(400);
    const headerAfter = await fingerprint(page, 0);
    // шапка перерисовалась другим режимом (общий stepStore):
    // сравниваем средние цвета И закрашенность — режим точно другой
    const colorDiff = Math.abs((headerAfter?.avg[1] ?? 0) - (headerBefore?.avg[1] ?? 0))
      + Math.abs((headerAfter?.avg[2] ?? 0) - (headerBefore?.avg[2] ?? 0));
    const paintedDiff = Math.abs((headerAfter?.painted ?? 0) - (headerBefore?.painted ?? 0));
    expect(colorDiff > 4 || paintedDiff > 30).toBe(true);
  });


  test('3D-ДНК: второй шаг цикла, канвас перерисовывается другим режимом', async ({ page }) => {
    await page.waitForTimeout(800);
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(String(err)));
    const f1 = await fingerprint(page, 0);
    // treewave -> tunnel (второй в цикле)
    await page.locator('header [class*="Visualizer"]').first().click();
    await page.waitForTimeout(500);
    const f2 = await fingerprint(page, 0);
    expect(f2).not.toBeNull();
    // режим сменился: рисунок другой
    const diff = Math.abs((f2?.avg[0] ?? 0) - (f1?.avg[0] ?? 0))
      + Math.abs((f2?.avg[1] ?? 0) - (f1?.avg[1] ?? 0))
      + Math.abs((f2?.avg[2] ?? 0) - (f1?.avg[2] ?? 0));
    expect(diff).toBeGreaterThan(4);
    // закрашенность заметная (туннель рисует кольца по всему канвасу)
    expect((f2?.painted ?? 0)).toBeGreaterThan(100);
    expect(errors).toEqual([]);
  });

  test('кнопка «развернуть» открывает фуллскрин, Esc/крестик закрывает', async ({ page }) => {
    await page.locator('header button[class*="expand"]').first().click();
    await page.waitForTimeout(600);
    // нативный фуллскрин или CSS-оверлей
    const full = await page.evaluate(() => ({
      native: !!document.fullscreenElement,
      overlay: document.querySelectorAll('[class*="--overlay"]').length,
    }));
    expect(full.native || full.overlay > 0).toBe(true);
    // выход: крестик работает в обоих режимах
    await page.locator('button[aria-label="Закрыть"], button[aria-label="Close"]').first().click();
    await page.waitForTimeout(400);
    const after = await page.evaluate(() => ({
      native: !!document.fullscreenElement,
      overlay: document.querySelectorAll('[class*="--overlay"]').length,
    }));
    expect(after.native).toBe(false);
    expect(after.overlay).toBe(0);
  });
});
