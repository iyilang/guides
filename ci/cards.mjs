// Render the approved mock's static share cards from the track content and the
// existing iyi mascot. User-submitted source never appears on a card.
import { readFile, writeFile } from "node:fs/promises";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const data = JSON.parse(await readFile(resolve(root, "track/track.json"), "utf8"));
const [mascot, sans, mono] = await Promise.all([
  readFile(resolve(root, "docs/mock/brand/mascot.png")),
  readFile(resolve(root, "docs/mock/fonts/mona-sans-latin-wdth-normal.woff2")),
  readFile(resolve(root, "docs/mock/fonts/jetbrains-mono-latin-wght-normal.woff2")),
]);
const cards = [
  { id: "front", eyebrow: "guides.iyi.dev · Scratch", title: "Write iyi. Run it on our server.", goal: "" },
  ...data.acts.flatMap((act) => act.levels.map((level) => ({
    id: level.id, eyebrow: `guides.iyi.dev · Level ${level.n} · Act ${act.id}, ${act.title}`,
    title: level.title, goal: level.goal.stdout.replace(/\n$/, ""),
  }))),
  { id: "finale", eyebrow: "guides.iyi.dev · Keep the dots · Finale", title: "Keep the dots", goal: data.finale.goal.stdout.replace(/\n$/, "") },
];
const browser = await chromium.launch({ headless: true, executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH || undefined });
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  await page.setContent(`<!doctype html><html lang="en"><head><meta charset="utf-8"><style>
    @font-face{font-family:Mona;src:url(data:font/woff2;base64,${sans.toString("base64")}) format('woff2');font-weight:200 900;font-stretch:75% 125%}
    @font-face{font-family:JetBrains;src:url(data:font/woff2;base64,${mono.toString("base64")}) format('woff2');font-weight:100 800}
    *{box-sizing:border-box}body{margin:0;background:#0a0908;color:#f4f1ee;font-family:Mona,sans-serif}
    .og{width:1200px;height:630px;container-type:inline-size;display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:4%;padding:6% 7%;background:#0a0908;color:#f4f1ee;overflow:hidden}
    .og-text{min-width:0;display:flex;flex-direction:column;gap:3cqi}
    .og-eyebrow{margin:0;font:600 3.2cqi Mona,sans-serif;color:#ff6157}
    .og-title{margin:0;font:700 7cqi/1.02 Mona,sans-serif;font-stretch:106%;letter-spacing:-.04em;color:#f4f1ee}
    .og-goal{margin:0;font:3.4cqi/1.5 JetBrains,monospace;color:#f4f1ee;background:#14110f;border-radius:8px;padding:2cqi 3cqi;white-space:pre-wrap}
    .og-heart{width:22cqi;height:auto}
  </style></head><body><div class="og"><div class="og-text"><p class="og-eyebrow"></p><p class="og-title"></p><pre class="og-goal"></pre></div><img class="og-heart" alt=""></div></body></html>`);
  await page.locator(".og-heart").evaluate((image, src) => { image.src = src; }, `data:image/png;base64,${mascot.toString("base64")}`);
  await page.evaluate(async () => { await document.fonts.ready; await document.querySelector("img").decode(); });
  for (const card of cards) {
    await page.evaluate(({ eyebrow, title, goal }) => {
      document.querySelector(".og-eyebrow").textContent = eyebrow;
      document.querySelector(".og-title").textContent = title;
      const output = document.querySelector(".og-goal");
      output.textContent = goal;
      output.hidden = !goal;
    }, card);
    const bytes = await page.screenshot({ type: "png" });
    await writeFile(resolve(root, `assets/og-${card.id}.png`), bytes);
  }
  console.log(`Rendered ${cards.length} static share cards from the approved mock.`);
} finally {
  await browser.close();
}
