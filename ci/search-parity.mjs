// Search parity: a fixed list of queries runs through the browser's ranking
// (assets/search.js over search.json) and through the server's /search, and
// the two must return the same chapters, headings, URLs and order.
// Usage: node ci/search-parity.mjs BUILT_DIR BASE_URL
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const [built, base] = process.argv.slice(2);
if (!built || !base) {
  console.error("usage: node ci/search-parity.mjs BUILT_DIR BASE_URL");
  process.exit(2);
}

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const { rank } = require(join(here, "..", "assets", "search.js"));

const entries = JSON.parse(readFileSync(join(built, "search.json"), "utf8"));
const queries = [
  "install",
  "INSTALL",
  "installing",
  "predict output",
  "module import",
  "polite",
  "challenge",
  "İnstall",
  "Ilk",
  "checksum sha256",
  "doesnotexistanywhere",
  "",
  "   ",
  "hello world",
  "iyi run",
  "fizzbuzz",
  "say something",
  "privacy",
];

const failures = [];
let compared = 0;
for (const query of queries) {
  const local = rank(entries, query, 8).map((h) => ({ kind: h.kind, slug: h.slug, title: h.title, heading: h.heading, url: h.url, snippet: h.snippet, score: h.score }));
  const response = await fetch(`${base}/search?q=${encodeURIComponent(query)}`, { headers: { Accept: "application/json" } });
  if (query.trim() === "") {
    if (response.status !== 400) failures.push(`query ${JSON.stringify(query)}: server answered ${response.status}, expected 400`);
    continue;
  }
  const server = await response.json();
  const remote = server.results.map((r) => ({ kind: r.kind, slug: r.slug, title: r.title, heading: r.heading, url: r.url, snippet: r.snippet, score: r.score }));
  if (JSON.stringify(local) !== JSON.stringify(remote)) {
    failures.push(`query ${JSON.stringify(query)}:\n    browser ${JSON.stringify(local)}\n    server  ${JSON.stringify(remote)}`);
  }
  compared += 1;
}

if (failures.length) {
  console.error(`search parity failed for ${failures.length} queries:`);
  for (const f of failures) console.error(`  ${f}`);
  process.exit(1);
}
console.log(`search parity ok: ${compared} queries, browser and server agree`);
