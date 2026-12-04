import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

export async function verifyParity(browser, base) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  page.setDefaultTimeout(6000);
  const errors = []; let posts = 0;
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('request', (request) => { if (request.method() === 'POST' && new URL(request.url()).pathname.startsWith('/api/')) posts++; });
  try {
    await page.goto(new URL('/', base).href, { waitUntil: 'load' });
    assert.equal(await page.locator('[data-chapter-cards] > ol > li').count(), 6);
    assert.equal(await page.locator('[data-slot="kept"]').first().textContent(), '0');
    await page.locator('[data-chapter-cards] a[href="/introduction"]').click();
    await page.waitForURL('**/introduction');
    assert.equal(await page.locator('.lesson-head h1').count(), 1);
    await page.goto(new URL('/first-program', base).href, { waitUntil: 'load' });
    assert((await page.locator('[data-related-levels]').textContent()).includes('Level 1'));
    await page.goto(new URL('/play#example=fizzbuzz', base).href, { waitUntil: 'load' });
    await page.locator('.scratch .out-body').getByText('Recorded with iyi 0.22.0.', { exact: true }).waitFor({ state: 'visible' });
    assert.match(await page.locator('.scratch .out-body').textContent(), /FizzBuzz/);
    const hello = await page.evaluate(async () => (await (await fetch('/examples.json')).json()).examples.find((example) => example.slug === 'hello'));
    assert(hello, 'the Hello example is missing');
    page.once('dialog', (dialog) => dialog.accept());
    await page.goto(new URL('/play#example=hello', base).href, { waitUntil: 'load' });
    await page.waitForFunction((source) => document.querySelector('.scratch textarea.ed-ta')?.value === source, hello.source);
    assert((await page.locator('.scratch .out-body').textContent()).includes(hello.recorded.stdout), 'Scratch did not show the recorded Hello output');
    await page.goto(new URL('/tour', base).href, { waitUntil: 'load' });
    assert.equal(await page.locator('[data-tour-status]').count(), 10);
    assert.equal(await page.locator('[data-limit-interlude] a').count(), 2);
    await page.locator('main a[href="/tour/01-say-something"]').first().click();
    await page.waitForURL('**/tour/01-say-something');
    assert.equal(await page.locator('[data-level-nav] a[href="/tour/02-a-typo"]').count(), 1);
    const panel = page.locator('details.agent-panel'); await panel.locator('summary').click();
    const panelText = await panel.textContent();
    assert(panelText.includes('run_snippet') && panelText.includes('/tour/01-say-something.md'));
    assert(!panelText.includes('share_link'));
    await page.goto(new URL('/tour/finale', base).href, { waitUntil: 'load' });
    assert.equal(await page.locator('[data-ritual-step]').count(), 10);
    await page.locator('[data-ritual-step="1"]').check();
    await page.reload({ waitUntil: 'load' });
    assert.equal(await page.locator('[data-ritual-step="1"]').isChecked(), true);
    const module = page.locator('#mod-path');
    await module.fill('https://github.com/someone/noktali');
    await page.locator('[data-act="check-module"]').click();
    assert.match(await page.locator('[data-module-result]').textContent(), /without https/i);
    await module.fill('github.com/someone/noktali');
    await page.locator('[data-act="check-module"]').click();
    assert.match(await page.locator('[data-module-result]').textContent(), /Nothing was checked online/);
    assert.match(await page.locator('[data-module-result] a').getAttribute('href'), /^https:\/\/forum\.iyi\.dev\/new-topic/);
    await page.reload({ waitUntil: 'load' });
    assert.equal(await module.inputValue(), 'github.com/someone/noktali');
    await page.goto(new URL('/tour/01-say-something', base).href, { waitUntil: 'load' });
    await page.locator('[data-act="progress"]').click();
    const progress = page.locator('dialog[open]');
    await progress.locator('#imp-text').fill(JSON.stringify({ format: 'iyi-try-progress', version: 1, levels: { finale: { passed: false, steps: [2], module: 'github.com/someone/noktali' } }, exercises: {} }));
    page.once('dialog', (dialog) => dialog.accept());
    await progress.getByRole('button', { name: 'Import', exact: true }).click();
    await progress.getByText(/Progress merged/).waitFor({ state: 'visible' });
    await page.goto(new URL('/tour/finale', base).href, { waitUntil: 'load' });
    assert.equal(await page.locator('[data-ritual-step="1"]').isChecked(), true);
    assert.equal(await page.locator('[data-ritual-step="2"]').isChecked(), true);
    await page.goto(new URL('/tour/03-types-say-no/race', base).href, { waitUntil: 'load' });
    await page.locator('[data-race-replay]').click();
    await page.waitForFunction(() => [...document.querySelectorAll('[data-recorded-race] .race-step')].every((step) => step.classList.contains('shown')));
    await page.locator('[data-race-share]').click();
    const shared = await page.locator('#race-share-url').inputValue();
    assert(shared.endsWith('/tour/03-types-say-no/race') && !shared.includes('r_'));
    await page.locator('dialog[open]').getByRole('button', { name: 'Close', exact: true }).click();
    let limitCalls = 0;
    await page.route('**/api/v1/limits', (route) => {
      limitCalls++;
      return limitCalls === 1
        ? route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ client: { runs_remaining: 3, source: 'shared' }, per_client: { runs_capacity: 10 } }) })
        : route.fulfill({ status: 503, contentType: 'application/json', body: '{}' });
    });
    await page.goto(new URL('/about', base).href, { waitUntil: 'load' });
    await page.locator('[data-get-limits]').click();
    await page.getByText('Runs available: 3 of 10. The front reports this bucket as shared.').waitFor();
    await page.locator('[data-get-limits]').click();
    await page.getByText('The run bucket could not be read. Try again.').waitFor();
    assert.equal(posts, 0, 'navigation, checklist, validation or sharing sent a run request');
    assert.deepEqual(errors, []);
    console.log('mock parity browser ok: chapter cards, track, navigation, agent panel, persisted finale and race controls');
  } finally { await context.close(); }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const base = process.argv[2];
  if (!base) throw new Error('usage: node ci/parity-browser.mjs BASE_URL');
  const browser = await chromium.launch({ headless: true });
  try { await verifyParity(browser, base); } finally { await browser.close(); }
}
