// Cell run, at the HTTP contract the page's Run button uses: every runnable
// cell on the built pages is posted, as site.js posts it, to /api/v1/run on
// the same origin, and the answer's stdout must equal the recorded output on
// the page. The in-browser click is checked by the browser smoke (G2).
// Usage: node ci/cell-run.mjs BUILT_DIR BASE_URL
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const [built, base] = process.argv.slice(2);
if (!built || !base) {
  console.error("usage: node ci/cell-run.mjs BUILT_DIR BASE_URL");
  process.exit(2);
}

function decode(html) {
  return html
    .replace(/<[^>]+>/g, "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&");
}

const pages = readdirSync(built).filter((f) => f.endsWith(".html") && f !== "404.html" && f !== "index.html");
let cells = 0;
const failures = [];
for (const page of pages) {
  const html = readFileSync(join(built, page), "utf8");
  const sections = [...html.matchAll(/<section class="cell" data-kind="run"[^>]*>([\s\S]*?)<\/section>/g)];
  for (const section of sections) {
    const body = section[1];
    const source = decode(body.match(/<code class="language-iyi">([\s\S]*?)<\/code>/)[1]);
    const recorded = decode(body.match(/<div class="recorded">[\s\S]*?<pre class="output"[^>]*><code>([\s\S]*?)<\/code>/)[1]);
    const response = await fetch(`${base}/api/v1/run`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ source }),
    });
    const answer = await response.json();
    cells += 1;
    if (response.status !== 200 || answer.phase !== "run" || answer.exit_code !== 0) {
      failures.push(`${page}: cell did not run (status ${response.status}, phase ${answer.phase}, exit ${answer.exit_code})`);
    } else if (answer.stdout !== recorded) {
      failures.push(`${page}: cell output differs\n    recorded ${JSON.stringify(recorded)}\n    ran      ${JSON.stringify(answer.stdout)}`);
    }
  }
}

if (cells === 0) failures.push("no runnable cells found on the built pages");
if (failures.length) {
  console.error(`cell run failed (${failures.length}):`);
  for (const f of failures) console.error(`  ${f}`);
  process.exit(1);
}
console.log(`cell run ok: ${cells} runnable cells ran and matched their recorded output`);
