// Cell run, at the HTTP contract the page's Run button uses: every runnable
// cell on the built pages is posted alone, as learn.js posts it, to
// /api/v1/run on the same origin.
// - A run cell must exit 0 and print exactly its recorded output. Where the
//   page records a second order the language leaves open (a pre with
//   data-exit), that order's output and exit code count too, and only there.
// - A fails cell must stop at compile time, and the compiler's stderr must
//   hold its recording from the "Error: " line on. The location line above
//   it names the directory the program was built in, so it is not compared.
// - Every chapter must open with its try-it, section#try-it.
// The in-browser click is checked by the browser smoke (G2).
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
const counts = { run: 0, fails: 0, orders: 0, chapters: 0 };
const failures = [];
for (const page of pages) {
  const html = readFileSync(join(built, page), "utf8");
  if (html.includes('<article class="chapter">')) {
    counts.chapters += 1;
    const tryit = html.match(/<section class="tryit" id="try-it"[^>]*><h2 class="tryit-h"[^>]*>Try it<\/h2>\n<section class="cell" data-kind="(?:run|fails)"/g) || [];
    if (tryit.length !== 1 || (html.match(/ id="try-it"/g) || []).length !== 1) failures.push(`${page}: the chapter does not open with one section#try-it holding a run or fails cell`);
  }
  const sections = [...html.matchAll(/<section class="cell" data-kind="(run|fails)"[^>]*>([\s\S]*?)<\/section>/g)];
  for (const [, kind, body] of sections) {
    const source = decode(body.match(/<code class="language-iyi">([\s\S]*?)<\/code>/)[1]);
    const recorded = decode(body.match(/<div class="recorded">[\s\S]*?<pre class="output"[^>]*><code>([\s\S]*?)<\/code>/)[1]);
    const other = body.match(/<pre class="output" data-exit="(\d+)"[^>]*><code>([\s\S]*?)<\/code>/);
    const response = await fetch(`${base}/api/v1/run`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ source }),
    });
    const answer = await response.json();
    const seen = `status ${response.status}, phase ${answer.phase}, exit ${answer.exit_code}`;
    counts[kind] += 1;
    if (kind === "fails") {
      const at = recorded.search(/^Error: /m);
      if (at < 0) failures.push(`${page}: a fails cell records no "Error: " line`);
      else if (response.status !== 200 || answer.phase !== "compile" || answer.exit_code === 0) failures.push(`${page}: a fails cell did not stop at compile time (${seen})`);
      else if (!answer.stderr.includes(recorded.slice(at))) failures.push(`${page}: the compiler's error differs\n    recorded ${JSON.stringify(recorded.slice(at))}\n    stderr   ${JSON.stringify(answer.stderr)}`);
      continue;
    }
    if (other) counts.orders += 1;
    const recordedOrder = response.status === 200 && answer.phase === "run" && answer.exit_code === 0 && answer.stdout === recorded;
    const otherOrder = other && response.status === 200 && answer.phase === "run" && answer.exit_code === Number(other[1]) && answer.stdout === decode(other[2]);
    if (other) console.log(`${page}: printed ${recordedOrder ? "the recorded order" : otherOrder ? "the other recorded order" : "neither recorded order"}`);
    if (recordedOrder || otherOrder) continue;
    if (response.status !== 200 || answer.phase !== "run" || (answer.exit_code !== 0 && !other)) failures.push(`${page}: cell did not run (${seen})`);
    else failures.push(`${page}: cell output differs\n    recorded ${JSON.stringify(recorded)}\n    ran      ${JSON.stringify(answer.stdout)} (exit ${answer.exit_code})`);
  }
}

if (counts.run + counts.fails === 0) failures.push("no runnable cells found on the built pages");
if (counts.chapters === 0) failures.push("no chapter pages found");
if (failures.length) {
  console.error(`cell run failed (${failures.length}):`);
  for (const f of failures) console.error(`  ${f}`);
  process.exit(1);
}
console.log(`cell run ok: ${counts.run} run cells (${counts.orders} with a second recorded order) and ${counts.fails} fails cells matched their recordings; ${counts.chapters} chapters open with a try-it`);
