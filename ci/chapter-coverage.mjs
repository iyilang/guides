// Exercise every approved chapter through the served guide and discovery paths.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const base = new URL(process.argv[2] || "");
if (!['http:', 'https:'].includes(base.protocol)) throw new Error('usage: node ci/chapter-coverage.mjs BASE_URL');
const mock = JSON.parse(await readFile(new URL('../docs/mock/chapters.json', import.meta.url), 'utf8'));
const get = async (path, headers = {}) => {
  const response = await fetch(new URL(path, base), { headers });
  assert.equal(response.status, 200, `${path}: status`);
  return { body: await response.text(), headers: response.headers };
};

const manifest = JSON.parse((await get('/guides.json')).body);
const chapters = manifest.parts.flatMap((part) => part.chapters);
const twins = new Map();
for (const chapter of chapters) {
  const twin = await get(`/${chapter.slug}.md`);
  assert(!/\{check\}|\[!CHECK\]/i.test(twin.body), `/${chapter.slug}: unresolved mock claim`);
  twins.set(chapter.slug, twin);
}
assert.deepEqual(chapters.map((chapter) => chapter.slug), mock.map((chapter) => chapter.slug), 'published chapters differ from the approved book');
const searchIndex = JSON.parse((await get('/search.json')).body);
assert.deepEqual(searchIndex.filter((entry) => entry.k === 'chapter').map((entry) => entry.u), mock.map((chapter) => `/${chapter.slug}`), 'search index omits or reorders chapters');
const catalog = JSON.parse((await get('/examples.json')).body);
assert.deepEqual(searchIndex.filter((entry) => entry.k === 'program').map((entry) => entry.u), catalog.examples.map((example) => `/play#example=${example.slug}`), 'search index omits or reorders recorded programs');
const track = JSON.parse((await get('/track.json')).body);
assert.deepEqual(searchIndex.filter((entry) => entry.k === 'level').map((entry) => entry.u), track.acts.flatMap((act) => act.levels.map((level) => `/tour/${level.id}`)), 'search index omits or reorders levels');
for (const path of ['/', '/play', '/tour', '/tour/finale', '/guides', '/agents', '/about', '/problems']) {
  assert(searchIndex.some((entry) => entry.k === 'page' && entry.u === path), `${path}: missing from search`);
}
const listing = (await get('/guides')).body;
const sidebar = listing.match(/<aside id="sidebar"[\s\S]*?<\/aside>/)?.[0];
assert(sidebar, 'chapter sidebar missing');
const llms = (await get('/llms.txt')).body;
const front = (await get('/')).body;
const sharedCard = front.match(/<meta property="og:image" content="([^"]+)"/)?.[1];
assert(sharedCard, 'front share card missing');
const card = await fetch(sharedCard);
assert.equal(card.status, 200, 'shared chapter card status');
assert(card.headers.get('content-type')?.startsWith('image/png'), 'shared chapter card is not a PNG');

for (const chapter of mock) {
  const path = `/${chapter.slug}`;
  assert(sidebar.includes(`href="${path}"`), `${path}: missing from sidebar`);
  assert(listing.includes(`href="${path}"`), `${path}: missing from chapter listing`);
  assert(llms.includes(`${base.origin}${path}.md`), `${path}: missing Markdown discovery link`);

  const [html, negotiated] = await Promise.all([
    get(path), get(path, { Accept: 'text/markdown' }),
  ]);
  const twin = twins.get(chapter.slug);
  assert(twin, `${path}: missing Markdown twin`);
  assert(html.headers.get('content-type')?.startsWith('text/html'), `${path}: wrong HTML type`);
  assert(html.body.includes('id="try-it"'), `${path}: missing chapter try-it`);
  const chapterCard = html.body.match(/<meta property="og:image" content="([^"]+)"/)?.[1];
  assert.equal(chapterCard, sharedCard, `${path}: expected the shared Scratch card`);
  assert(twin.headers.get('content-type')?.startsWith('text/markdown'), `${path}.md: wrong type`);
  assert.equal(negotiated.body, twin.body, `${path}: negotiated Markdown differs from twin`);
  const term = chapter.title.toLowerCase().match(/[a-z]{3,}/g)?.sort((a, b) => b.length - a.length)[0];
  assert(term, `${path}: no searchable title word`);
  const search = JSON.parse((await get(`/search?q=${encodeURIComponent(term)}&limit=20`, { Accept: 'application/json' })).body);
  assert(search.results.some((result) => result.slug === chapter.slug), `${path}: absent from search for ${term}`);
}
console.log(`chapter coverage ok: ${mock.length} chapters, sidebar, search, try-its, twins and llms.txt`);
