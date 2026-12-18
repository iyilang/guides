// Route inventory and rendered checks against a locally built guide tree.
import assert from 'node:assert/strict';
import { readdir, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import AxeBuilder from '@axe-core/playwright';

const tags = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

async function htmlFiles(dir, prefix = '') {
  const result = [];
  for (const entry of await readdir(join(dir, prefix), { withFileTypes: true })) {
    const relative = join(prefix, entry.name);
    if (entry.isDirectory()) result.push(...await htmlFiles(dir, relative));
    else if (relative.endsWith('.html')) result.push(relative);
  }
  return result;
}

export async function verifyRoutes({ base, built, metadataOnly = false, offset = 0, limit = Infinity, report }) {
  const files = (await htmlFiles(built)).sort();
  const paths = files.map((file) => file === 'index.html' ? '/' : `/${file.slice(0, -5)}`);
  assert(paths.length > 0, 'no generated HTML routes found');
  const discovery = await fetch(new URL('/llms.txt', base)).then((r) => r.text());
  const metadataProblems = [];
  for (const path of paths) {
    const twin = path === '/' ? '/index.md' : `${path}.md`;
    const [html, md, negotiated] = await Promise.all([
      fetch(new URL(path, base)), fetch(new URL(twin, base)),
      fetch(new URL(path, base), { headers: { Accept: 'text/markdown' } }),
    ]);
    if (html.status !== 200 || md.status !== 200 || negotiated.status !== 200) metadataProblems.push({ path, html: html.status, md: md.status, negotiated: negotiated.status });
    else if (!(md.headers.get('content-type') || '').startsWith('text/markdown') || await md.text() !== await negotiated.text()) metadataProblems.push({ path, error: 'Markdown twin differs from negotiation' });
    if (path !== '/404' && !discovery.includes(new URL(twin, base).href)) metadataProblems.push({ path, error: 'missing from llms.txt' });
  }
  paths.push('/search?q=program', '/program-first');
  const search = await fetch(new URL('/search?q=program', base), { headers: { Accept: 'text/markdown' } });
  if (search.status !== 200 || !(search.headers.get('content-type') || '').startsWith('text/markdown')) metadataProblems.push({ path: '/search', error: 'Markdown negotiation failed' });
  if (metadataOnly) return { routes: paths.length, metadataProblems };

  const selected = paths.slice(offset, offset + limit);
  const browser = await chromium.launch({ headless: true });
  const rows = [];
  try {
    for (const theme of ['light', 'dark']) {
      for (const width of [1440, 390]) {
        const context = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 } });
        await context.addCookies([{ name: 'iyi-theme', value: theme, url: new URL(base).origin }]);
        const page = await context.newPage();
        const cdp = await context.newCDPSession(page);
        await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
        for (const path of selected) {
          const errors = [];
          const onError = (error) => errors.push(`page: ${error.message}`);
          const onConsole = (message) => { if (message.type() === 'error') errors.push(`console: ${message.text()}`); };
          page.on('pageerror', onError); page.on('console', onConsole);
          try {
            const response = await page.goto(new URL(path, base).href, { waitUntil: 'load', timeout: 10000 });
            await page.evaluate(() => document.fonts.ready);
            const geometry = await page.evaluate(() => ({
              overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
              theme: document.documentElement.getAttribute('data-theme'),
              sheets: [...document.querySelectorAll('link[rel="stylesheet"]')].every((link) => !!link.sheet),
              // The kit's order: the masthead, one second row that holds the only search form, one main, the footer.
              structure: (() => {
                const nodes = ['.iyi-masthead', '.iyi-subbar', 'main#main', '.iyi-colophon'].map((selector) => document.querySelectorAll(selector));
                const follows = (a, b) => !!(a[0].compareDocumentPosition(b[0]) & Node.DOCUMENT_POSITION_FOLLOWING);
                const subbar = document.querySelector('.iyi-subbar');
                return {
                  ordered: nodes.every((list) => list.length === 1) && follows(nodes[0], nodes[1]) && follows(nodes[1], nodes[2]) && follows(nodes[2], nodes[3]),
                  searchForms: document.querySelectorAll('form[role="search"]').length,
                  inSubbar: document.querySelectorAll('.iyi-subbar form.iyi-search[role="search"]').length,
                  sticky: !!subbar && getComputedStyle(subbar).position === 'sticky',
                };
              })(),
            }));
            const axe = await new AxeBuilder({ page }).withTags(tags).analyze();
            const contrastTargets = axe.incomplete.filter((v) => v.id === 'color-contrast').flatMap((v) => v.nodes.map((n) => n.target));
            const contrast = await page.evaluate((targets) => {
              function channels(color) { return (color.match(/[\d.]+/g) || []).map(Number); }
              function luminance(rgb) {
                const [r, g, b] = rgb.slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
                return 0.2126 * r + 0.7152 * g + 0.0722 * b;
              }
              function measure(node) {
                if (node.matches('textarea.ed-ta')) node = node.parentElement.querySelector('.ed-hl');
                if (!node) return { ratio: null };
                const style = getComputedStyle(node), foreground = style.color;
                let parent = node, background = '';
                while (parent) {
                  const current = getComputedStyle(parent), value = current.backgroundColor, parts = channels(value);
                  if (current.backgroundImage !== 'none' || Number(current.opacity) !== 1 || (parts.length >= 4 && parts[3] > 0 && parts[3] < 1)) break;
                  if (parts.length >= 3 && (parts.length < 4 || parts[3] === 1)) { background = value; break; }
                  parent = parent.parentElement;
                }
                const fg = channels(foreground), bg = channels(background);
                const size = parseFloat(style.fontSize), weight = parseInt(style.fontWeight, 10);
                const minimum = size >= 24 || (size >= 18.66 && weight >= 700) ? 3 : 4.5;
                if (fg.length < 3 || bg.length < 3 || (fg.length >= 4 && fg[3] !== 1)) return { foreground, background, ratio: null, minimum };
                const a = luminance(fg), b = luminance(bg);
                return { foreground, background, ratio: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05), minimum };
              }
              const unresolved = targets.map((target) => {
                let node = null;
                try { node = target.length === 1 ? document.querySelector(target[0]) : null; } catch {}
                return { target, ...(node ? measure(node) : { ratio: null }) };
              }).filter((item) => item.ratio === null || item.ratio < item.minimum);
              const editors = [...document.querySelectorAll('.ed-hl')].filter((node) => node.getClientRects().length && getComputedStyle(node).visibility !== 'hidden').map(measure);
              return { unresolved, editors };
            }, contrastTargets);
            rows.push({ path, requestedTheme: theme, width, expectedStatus: path === '/program-first' ? 404 : 200, status: response.status(), ...geometry, errors: path === '/program-first' ? errors.filter((error) => !error.includes('status of 404')) : errors, contrast, violations: axe.violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => ({ target: n.target, summary: n.failureSummary })) })) });
          } catch (error) {
            rows.push({ path, requestedTheme: theme, width, errors: [...errors, String(error)] });
          } finally { page.off('pageerror', onError); page.off('console', onConsole); }
        }
        await context.close();
      }
    }
  } finally { await browser.close(); }
  const result = { routes: paths.length, selected: selected.length, metadataProblems, rows };
  if (report) await writeFile(report, JSON.stringify(result, null, 2));
  return result;
}

export function routeFailures(result) {
  return (result.rows || []).filter((row) => row.status !== row.expectedStatus || row.overflow !== 0 || row.theme !== row.requestedTheme || !row.sheets || !row.structure?.ordered || row.structure.searchForms !== 1 || row.structure.inSubbar !== 1 || !row.structure.sticky || row.errors.length || row.violations.length || row.contrast.unresolved.length || row.contrast.editors.some((editor) => editor.ratio === null || editor.ratio < 4.5));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [base, built, ...args] = process.argv.slice(2);
  if (!base || !built) throw new Error('usage: node ci/route-browser.mjs BASE_URL BUILT_DIR [--metadata-only] [--offset=N] [--limit=N] [--report=PATH]');
  const option = (name) => args.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3);
  const result = await verifyRoutes({ base, built, metadataOnly: args.includes('--metadata-only'), offset: Number(option('offset') || 0), limit: Number(option('limit') || Infinity), report: option('report') });
  const failures = routeFailures(result);
  console.log(JSON.stringify({ routes: result.routes, tested: result.rows?.length || 0, metadataProblems: result.metadataProblems, failures }, null, 2));
  if (result.metadataProblems.length || failures.length) process.exitCode = 1;
}
