// Run from the project root. No server or application settings are loaded.
const { chromium } = require('@playwright/test');
const axe = require('axe-core');
const fs = require('node:fs');
const { createHash } = require('node:crypto');
const assert = require('node:assert/strict');

async function capture() {
  const route = process.argv[2];
  const offline = route === undefined;
  const origin = 'http://127.0.0.1:3100';
  if (!offline) assert.match(route, /^\/(?:products(?:\/[a-z0-9-]+)?|guide|about|install|quote|cart|track)?$/i);
  const directory = fs.mkdtempSync('.data/mb-browser-');
  const browser = await chromium.launch();
  try {
    console.log('Evidence', directory, browser.version(), route ?? 'offline');
    for (const [name, width, height] of [['phone', 390, 844], ['desktop', 1440, 960]]) {
      const page = await browser.newPage({ viewport: { width, height }, isMobile: name === 'phone',
        hasTouch: name === 'phone', serviceWorkers: 'block', reducedMotion: 'reduce', locale: 'ar-EG' });
      const errors = [];
      page.on('pageerror', () => errors.push('page error'));
      await page.route('**/*', async handler => {
        const req = handler.request();
        const url = new URL(req.url());
        if (url.origin !== origin || !['GET', 'HEAD'].includes(req.method())) return handler.abort();
        if (!offline) return handler.continue();
        if (['/offline.html', '/shop/icon-192.png'].includes(url.pathname) || /^\/fonts\/[\w.-]+\.woff2$/.test(url.pathname)) {
          return handler.fulfill({ path: 'public' + url.pathname });
        }
        return handler.abort();
      });
      const response = await page.goto(origin + (route ?? '/offline.html'));
      assert(response.ok(), `HTTP ${response.status()}`);
      await page.locator('main').first().waitFor({ state: 'visible' });
      await page.evaluate(async () => {
        const images = [...document.images].filter(img => img.src || img.currentSrc || img.srcset);
        for (const image of images) image.loading = 'eager';
        await Promise.all([document.fonts.ready, ...images.map(img => img.decode())]);
      });
      if (offline) {
        assert.equal(await page.locator('html').getAttribute('dir'), 'rtl');
        assert.equal(await page.locator('main a').count(), 2);
        assert(await page.evaluate(() => [...document.fonts].some(font => font.status === 'loaded')));
      }
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
      const hashes = [];
      for (const state of ['first', 'full', 'keyboard']) {
        if (state === 'keyboard') {
          await page.keyboard.press('Tab');
          if (offline) assert(await page.locator('main a').first().evaluate(a => a === document.activeElement));
        }
        const bytes = await page.screenshot({ path: `${directory}/${name}-${state}.png`,
          fullPage: state === 'full', animations: 'disabled' });
        hashes.push(createHash('sha256').update(bytes).digest('hex').slice(0, 16));
      }
      await page.evaluate(axe.source);
      const findings = await page.evaluate(async () => (await window.axe.run()).violations.map(v => v.id));
      const result = { name, width, height, hashes, overflow, findings, errors: errors.length };
      fs.writeFileSync(`${directory}/${name}.json`, JSON.stringify(result, null, 2));
      console.log(result);
      if (errors.length || findings.length || overflow) process.exitCode = 1;
      await page.close();
    }
  } finally {
    await browser.close();
  }
}

fs.mkdirSync('.data', { recursive: true });
capture().catch(error => {
  const location = error.stack?.match(/capture\.cjs:\d+:\d+/)?.[0];
  console.error(error.name, location, 'Capture failed. Verify the local fixture and page state.');
  process.exitCode = 1;
});
