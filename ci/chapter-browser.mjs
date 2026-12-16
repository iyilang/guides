// Real headless proof of the chapter editors in both themes and viewport sizes.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import AxeBuilder from '@axe-core/playwright';

const base = new URL(process.argv[2] || '');
if (!['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname) || base.protocol !== 'http:') {
  throw new Error('usage: node ci/chapter-browser.mjs LOOPBACK_SITE_URL');
}
const pages = [
  ['/first-program', 'run'],
  ['/tooling', 'fails'],
  ['/tasks-and-groups', 'run'],
  ['/testing-concurrent-code', 'run'],
  ['/coming-from-crystal', 'fails'],
];
const source = 'puts "scratch survives navigation"\n';
const browser = await chromium.launch({ headless: true });
try {
  for (const [width, height] of [[375, 667], [1440, 900]]) {
    for (const theme of ['light', 'dark']) {
      const context = await browser.newContext({ viewport: { width, height }, colorScheme: theme });
      try {
        await context.addCookies([{ name: 'iyi-theme', value: theme, url: base.origin }]);
        await context.route('**/*', (route) => {
          const url = new URL(route.request().url());
          return url.origin === base.origin ? route.continue() : route.abort();
        });
        const page = await context.newPage();
        const errors = [];
        page.on('pageerror', (error) => errors.push(error.message));
        for (const [path, kind] of pages) {
          const response = await page.goto(new URL(path, base).href, { waitUntil: 'networkidle' });
          assert.equal(response?.status(), 200, `${path}: page status`);
          assert.equal(await page.locator('html').getAttribute('data-theme'), theme, `${path}: theme`);
          const cell = page.locator(`#try-it section.cell[data-kind="${kind}"]`).first();
          assert.equal(await cell.count(), 1, `${path}: chapter try-it is missing`);
          const scratch = cell.getByRole('tab', { name: 'Scratch' });
          await scratch.click();
          const textarea = cell.locator('[role="tabpanel"]:not([hidden]) textarea.ed-ta').first();
          assert(await textarea.isVisible(), `${path}: Scratch editor is not visible`);
          if (path === pages[0][0]) await textarea.fill(source);
          else assert.equal(await textarea.inputValue(), source, `${path}: Scratch did not survive navigation`);
          await page.locator('img').evaluateAll((images) => images.forEach((img) => { img.loading = 'eager'; }));
          await page.waitForFunction(() => [...document.images].every((img) => img.complete));
          const badImages = await page.locator('img').evaluateAll((images) => images.filter((img) => !img.complete || img.naturalWidth === 0).map((img) => img.src));
          assert.deepEqual(badImages, [], `${path}: images failed to load`);
          const overflow = await page.evaluate(() => ({ page: document.documentElement.scrollWidth, viewport: innerWidth }));
          assert(overflow.page <= overflow.viewport + 1, `${path}: horizontal page overflow ${JSON.stringify(overflow)}`);
          const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
          assert.deepEqual(axe.violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target) })), [], `${path}: accessibility violations`);
          assert.deepEqual(errors, [], `${path}: browser errors`);
          console.log(`chapter browser ok: ${path} ${theme} ${width}x${height}`);
        }
      } finally {
        await context.close();
      }
    }
  }
} finally {
  await browser.close();
}
