import { expect, test } from '@playwright/test';

test.describe('Foldwing', () => {
  test('throws the default dart and explains the flight', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto('/');
    await expect(page.locator('#verdict h2')).toContainText('This throw', { timeout: 20_000 });
    await expect(page.locator('#stats')).toContainText('Distance');
    await expect(page.locator('#stats')).toContainText('4.99 g');
    await expect(page.locator('#hud')).toContainText('angle of attack');
    expect(errors).toEqual([]);
  });

  test('switches design and recomputes', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('#verdict h2')).toContainText('This throw', { timeout: 20_000 });
    await page.click('[data-design=nakamura]');
    await expect(page.locator('[data-design=nakamura]')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#controls')).toContainText('Point folded down to');
    await expect(page.locator('#busy')).toBeHidden({ timeout: 20_000 });
    await expect(page.locator('#guide')).toContainText('Lock with the small triangle');
  });

  test('a slider change updates the result and the shareable link', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('#verdict h2')).toContainText('This throw', { timeout: 20_000 });
    const before = await page.locator('#stats .stat').first().textContent();
    await page.locator('#c-speed').fill('11');
    await expect
      .poll(async () => page.locator('#stats .stat').first().textContent(), { timeout: 20_000 })
      .not.toBe(before);
    expect(decodeURIComponent(new URL(page.url()).hash)).toContain('"speed":11');
    // the link restores the setting
    await page.reload();
    await expect(page.locator('#c-speed')).toHaveValue('11');
  });

  test('shows the airflow charts, modes and numbers', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('#verdict h2')).toContainText('This throw', { timeout: 20_000 });
    await page.click('#tab-air');
    await expect(page.locator('#modes')).toContainText('phugoid');
    await expect(page.locator('#numbers')).toContainText('Static margin');
    await expect(page.locator('#balance svg')).toBeVisible();
    const box = await page.locator('#cl-chart').boundingBox();
    expect(box!.height).toBeGreaterThan(100);
  });

  test('fold guide: actual-size sheet, steps and SVG download', async ({ page }) => {
    await page.goto('/');
    await page.click('#tab-fold');
    const svg = page.locator('#guide .sheet-wrap svg');
    await expect(svg).toHaveAttribute('width', '210mm');
    await expect(page.locator('#guide .step')).toHaveCount(6);
    const download = page.waitForEvent('download');
    await page.click('#download-svg');
    const d = await download;
    expect(d.suggestedFilename()).toBe('foldwing-dart-A4.svg');
  });

  test('prints the sheet at exactly 210 x 297 mm', async ({ page }) => {
    await page.goto('/');
    await page.click('#tab-fold');
    await page.emulateMedia({ media: 'print' });
    const box = await page.locator('#guide .sheet-wrap svg').boundingBox();
    // CSS millimetres: 96 px per inch
    expect(box!.width).toBeCloseTo((210 / 25.4) * 96, 0);
    expect(box!.height).toBeCloseTo((297 / 25.4) * 96, 0);
    await expect(page.locator('#controls')).toBeHidden();
  });

  test('finds the best elevator angle', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('#verdict h2')).toContainText('This throw', { timeout: 20_000 });
    await page.click('#best-trim');
    await expect(page.locator('#best-trim')).toHaveText('Find the elevator angle for the longest glide', {
      timeout: 30_000,
    });
    await expect(page.locator('#c-elevatorAngle')).not.toHaveValue('10');
  });

  test('science page lists the checks', async ({ page }) => {
    await page.goto('/');
    await page.click('#tab-sci');
    await expect(page.locator('#science')).toContainText('Ng, Kng, Pey');
    await expect(page.locator('#science td.ok').first()).toBeVisible();
  });

  test('works on a phone-sized screen', async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const page = await ctx.newPage();
    await page.goto('/');
    await expect(page.locator('#verdict h2')).toContainText('This throw', { timeout: 30_000 });
    const scroll = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(scroll).toBeLessThanOrEqual(392);
    await ctx.close();
  });
});
