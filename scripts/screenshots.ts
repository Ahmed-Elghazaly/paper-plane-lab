/**
 * Screenshots for the README: `npm run build && npx vite preview --port 4173` in one
 * terminal, then `npm run screenshots` (set CHROMIUM_PATH to use a local Chromium).
 */
import { chromium } from '@playwright/test';

const url = process.env.URL ?? 'http://localhost:4173/';
const exe = process.env.CHROMIUM_PATH;
const browser = await chromium.launch({
  ...(exe ? { executablePath: exe } : {}),
  args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const out = 'docs/images';
const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, deviceScaleFactor: 1 });
const ready = async () => {
  await page.waitForTimeout(300);
  await page.locator('#busy').waitFor({ state: 'hidden', timeout: 30_000 });
};
await page.goto(url);
await ready();
// hero: the Nakamura lock in side view, mid-flight
await page.click('[data-design=nakamura]');
await ready();
await page.click('[data-cam=side]');
await page.click('#throw');
await page.waitForTimeout(1900);
await page.screenshot({ path: `${out}/hero.jpg`, quality: 88, fullPage: false });
await page.click('[data-cam=chase]');
await page.click('#throw');
await page.waitForTimeout(900);
await page.locator('.stage').screenshot({ path: `${out}/chase.jpg`, quality: 88 });
await page.click('[data-cam=plane]');
await page.waitForTimeout(800);
await page.locator('.stage').screenshot({ path: `${out}/plane.jpg`, quality: 88 });
await page.click('[data-cam=chase]');
await page.click('#tab-air');
await page.waitForTimeout(800);
await page.locator('.views').screenshot({ path: `${out}/airflow.jpg`, quality: 88 });
await page.click('[data-design=dart]');
await ready();
await page.click('#tab-fold');
await page.waitForTimeout(600);
await page.locator('.views').screenshot({ path: `${out}/fold-guide.jpg`, quality: 88 });
await page.click('#tab-sci');
await page.waitForTimeout(400);
await page.locator('.views').screenshot({ path: `${out}/science.jpg`, quality: 85 });
const phone = await browser.newPage({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
});
await phone.goto(url);
await phone.locator('#verdict h2').filter({ hasText: 'This throw' }).waitFor({ timeout: 30_000 });
await phone.waitForTimeout(1200);
await phone.screenshot({ path: `${out}/phone.jpg`, quality: 85 });
await browser.close();
console.log('screenshots written to', out);
