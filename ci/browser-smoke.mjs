// Browser proof of the built site, exclusively against ci/fake-api.mjs.
// The fake never executes code; these checks do not prove the real try service.
// Usage: node ci/browser-smoke.mjs SITE_URL FAKE_CONTROL_URL [--negative=csp|frontend]
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { deflateRawSync } from "node:zlib";
import { chromium } from "playwright";
import AxeBuilder from "@axe-core/playwright";
import { verifyRoutes, routeFailures } from "./route-browser.mjs";
import { mockParityProblems } from "./mock-parity.mjs";
import { verifyParity } from "./parity-browser.mjs";

const [siteArg, fakeArg, negativeArg] = process.argv.slice(2);
const site = new URL(siteArg || "http://127.0.0.1:8097");
const fake = new URL(fakeArg || "http://127.0.0.1:8096");
const configSite = new URL(process.env.CONFIG_SITE_URL || "http://127.0.0.1:8095");
const negative = negativeArg?.replace(/^--negative=/, "") || "";
assert(["", "csp", "frontend"].includes(negative), "unknown negative control");
for (const url of [site, fake, configSite]) {
  assert(url.protocol === "http:" && ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname), "browser smoke requires loopback servers");
  assert(url.pathname === "/" && !url.search && !url.hash, "server arguments must be origins");
}
const origin = site.origin;
const control = fake.origin;
const level = "01-say-something";
const levelPath = `/tour/${level}`;
const progressKey = "iyi:try:progress";
const tags = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];
const raceCommand = `node -e 'const z=require("node:zlib");const log=JSON.parse(process.argv[1]);console.log("v1."+z.deflateRawSync(Buffer.from(JSON.stringify(log))).toString("base64url"))' "$RACE_LOG"`;
const problems = { csp: [], page: [], console: [], http: [], external: [] };
const expectedHttp = [];
const inFlight = new Set();
let maxPosts = 0;
let postRequests = 0;
let lastPage;

async function api(path, body) {
  const response = await fetch(`${control}${path}`, body === undefined ? {} : {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  assert(response.ok, `fake control ${path} answered ${response.status}`);
  return response.json();
}
const enqueue = (kind, extra = {}) => api("/__fake/next", { kind, ...extra });
const log = async () => (await api("/__fake/log")).requests;
const posts = async () => (await log()).filter((entry) => entry.method === "POST").length;
const encoded = (text) => `v1.${deflateRawSync(Buffer.from(text)).toString("base64url")}`;

async function fakeContract() {
  await api("/__fake/reset", {});
  const post = (path, body) => fetch(`${control}${path}`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  await enqueue("pass");
  const run = await post("/api/v1/run", { source: "this text is not executable by the fake", expect: { stdout: "expected\n" } });
  assert.equal(run.status, 200);
  const result = await run.json();
  assert.deepEqual(Object.keys(result), ["id", "version", "mode", "phase", "exit_code", "signal", "timed_out", "stdout", "stderr", "stdout_truncated", "stderr_truncated", "diagnostics", "formatted", "check", "duration_ms", "cached", "ran_at", "limits"]);
  assert.match(result.id, /^r_[a-z2-7]{26}$/);
  assert.equal(result.stdout, "expected\n");
  assert.equal(result.check.passed, true);
  const stored = await (await fetch(`${control}/api/v1/runs/${result.id}`)).json();
  assert.equal(stored.check, null);
  assert.equal(stored.cached, true);
  assert.equal(stored.duration_ms.total, 0);
  const checked = await (await post("/api/v1/check", { source: "text", expect: { stdout: "expected\n" } })).json();
  const explicitVersion = await post("/api/v1/run", { source: "text", version: "0.22.0" });
  assert.equal(explicitVersion.status, 200, "fake must accept the offered compiler version");
  assert.equal((await explicitVersion.json()).version, "0.22.0");
  const invalidVersion = await post("/api/v1/run", { source: "text", version: "0.0.0" });
  assert.equal(invalidVersion.status, 422, "fake must reject an unsupported compiler version");
  const nonStringVersion = await post("/api/v1/run", { source: "text", version: 42 });
  assert.equal(nonStringVersion.status, 400, "fake must reject a non-string version");
  assert.equal(checked.mode, "check");
  assert.equal(checked.check, null);
  const missingRoute = await post("/api/v1/runs", { source: "text" });
  assert.equal(missingRoute.status, 404, "fake must not invent POST /api/v1/runs");
  assert.match(missingRoute.headers.get("content-type") || "", /^application\/problem\+json/);
  await enqueue("problem", { code: "rate-limited", retry_after: 1 });
  const limited = await post("/api/v1/run", { source: "text" });
  assert.equal(limited.status, 429);
  assert.equal(limited.headers.get("retry-after"), "1", "fake must forward Retry-After");
  assert.equal((await limited.json()).retry_after, 1);
  await api("/__fake/reset", {});
  console.log("fake API contract ok: run, check, versions, Retry-After, stored result, RFC 9457, and no POST /runs");
}

function browserClean() {
  if (problems.csp.length) throw new Error(`CSP violation: ${problems.csp.join("; ")}`);
  if (problems.page.length) throw new Error(`page error: ${problems.page.join("; ")}`);
  const http = problems.http.filter((entry) => !expectedHttp.some((allowed) => allowed.status === entry.status && allowed.path === entry.path));
  if (http.length) throw new Error(`unexpected HTTP error: ${JSON.stringify(http)}`);
  // Chromium logs a network console error for an intentionally scripted 404,
  // 429 or 503. Permit only that browser-generated message at the exact API URL;
  // application console.error, other URLs and other statuses still fail.
  const consoleErrors = problems.console.filter((entry) => !(
    /^Failed to load resource: the server responded with a status of \d+/.test(entry.text) &&
    expectedHttp.some((allowed) => entry.url && new URL(entry.url).pathname === allowed.path && entry.text.includes(`status of ${allowed.status}`))
  ));
  if (consoleErrors.length) throw new Error(`browser console error: ${JSON.stringify(consoleErrors)}`);
  if (problems.external.length) throw new Error(`unexpected external browser request: ${problems.external.join(", ")}`);
  assert(maxPosts <= 1, `overlapping browser API POSTs: ${maxPosts}`);
}

function instrument(page, pageOrigin) {
  page.on("pageerror", (error) => problems.page.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") problems.console.push({ text: message.text(), url: message.location().url });
  });
  page.on("response", (response) => {
    const url = new URL(response.url());
    if (url.origin === pageOrigin && response.status() >= 400) problems.http.push({ path: url.pathname, status: response.status() });
  });
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.origin === pageOrigin && url.pathname.startsWith("/api/") && request.method() === "POST") {
      postRequests++;
      inFlight.add(request);
      maxPosts = Math.max(maxPosts, inFlight.size);
    }
  });
  const finish = (request) => inFlight.delete(request);
  page.on("requestfinished", finish);
  page.on("requestfailed", finish);
}

// With cookie: false nobody has chosen a scheme, so the page follows the system.
async function contextFor(browser, { width = 1440, height = 900, theme = "light", javascript = true, pageOrigin = origin, cookie = true } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, colorScheme: theme, javaScriptEnabled: javascript, acceptDownloads: true });
  await context.exposeBinding("__guidesSmokeCsp", (_source, violation) => problems.csp.push(violation));
  if (cookie) await context.addCookies([{ name: "iyi-theme", value: theme, url: pageOrigin }]);
  await context.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (event) => {
      window.__guidesSmokeCsp(`${event.effectiveDirective}: ${event.blockedURI}`);
    });
  });
  await context.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if ((url.protocol === "http:" || url.protocol === "https:") && url.origin !== pageOrigin) {
      problems.external.push(url.href);
      return route.abort();
    }
    return route.continue();
  });
  context.on("page", (page) => instrument(page, pageOrigin));
  const page = await context.newPage();
  lastPage = page;
  page.setDefaultTimeout(6_000);
  return { context, page };
}

async function installNegative(page) {
  if (negative === "frontend") {
    // Return an empty, successful script so missing UI, not a network failure,
    // is what the unchanged journey detects.
    await page.route(/\/assets\/learn\.[^/]+\.js(?:\?.*)?$/, (route) => route.fulfill({ status: 200, contentType: "text/javascript", body: "/* intentionally absent */" }));
  }
  if (negative === "csp") {
    await page.route(`${origin}/`, async (route) => {
      const response = await route.fetch();
      const original = await response.text();
      assert(original.includes("</head>"), "negative control requires an HTML head");
      const headers = { ...response.headers() };
      delete headers["content-length"];
      delete headers["content-encoding"];
      await route.fulfill({ response, headers, body: original.replace("</head>", "<style>body { color: red; }</style></head>") });
    });
  }
}

async function goto(page, path, pageOrigin = origin) {
  const current = new URL(page.url());
  const target = new URL(path, pageOrigin);
  const sameDocument = current.origin === target.origin && current.pathname === target.pathname && current.search === target.search;
  const response = await page.goto(target.href, { waitUntil: "domcontentloaded" });
  assert(response ? response.ok() : sameDocument, `${path} did not serve a page`);
  await page.waitForTimeout(100);
  if (pageOrigin === origin) {
    const links = await page.locator("#iyi-site-nav a").evaluateAll((items) =>
      items.map((item) => [item.textContent.trim(), item.getAttribute("href"), item.getAttribute("aria-current")])
    );
    assert.deepEqual(links, [
      ["Why iyi", "https://iyi.dev/why/", null],
      ["Guides", "https://guides.iyi.dev/", "page"],
      ["Agents", "https://iyi.dev/agents/", null],
      ["Blog", "https://iyi.dev/blog/", null],
      ["Install", "https://iyi.dev/install/", null],
      ["Try", "https://try.iyi.dev/", null],
      ["Docs", "https://docs.iyi.dev/", null],
      ["Packages", "https://packs.iyi.dev/", null],
      ["Forum", "https://forum.iyi.dev/", null],
      ["GitHub", "https://github.com/iyilang/iyi", null],
    ], `masthead on ${path}`);
  }
  browserClean();
}

async function ready(page, cell) {
  try {
    await cell.locator("textarea.ed-ta").first().waitFor({ state: "visible" });
  } catch {
    throw new Error(`frontend did not mount an editor on ${page.url()}`);
  }
}


async function runAction(page, root, label, mode, kind, extra = {}) {
  await enqueue(kind, extra);
  const response = page.waitForResponse((result) => new URL(result.url()).pathname.endsWith(`/api/v1/${mode}`) && result.request().method() === "POST");
  await root.getByRole("button", { name: label, exact: true }).click();
  const result = await response;
  const body = await result.json();
  return { status: result.status(), body };
}

async function progress(page) {
  return page.evaluate((key) => {
    try { return JSON.parse(localStorage.getItem(key) || "null"); } catch { return null; }
  }, progressKey);
}

async function waitPassed(page) {
  await page.waitForFunction(({ key, id }) => {
    try { return JSON.parse(localStorage.getItem(key) || "null")?.levels?.[id]?.passed === true; } catch { return false; }
  }, { key: progressKey, id: level });
}

async function layout(page, label, { firstScreen = false, axe = true } = {}) {
  const measurements = await page.evaluate(({ firstScreen }) => {
    const main = document.querySelector("main");
    const run = document.querySelector('section.cell[data-kind="front"] button.run');
    const box = run?.getBoundingClientRect();
    let words = 0;
    if (firstScreen && main && run) {
      const walker = document.createTreeWalker(main, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        const node = walker.currentNode;
        if (!(node.compareDocumentPosition(run) & Node.DOCUMENT_POSITION_FOLLOWING)) continue;
        const parent = node.parentElement;
        if (!parent || parent.closest('[hidden], [aria-hidden="true"], script, style, template')) continue;
        const css = getComputedStyle(parent);
        if (css.display === "none" || css.visibility === "hidden" || parent.closest(".iyi-visually-hidden")) continue;
        words += (node.textContent.trim().match(/\S+/g) || []).length;
      }
    }
    return { width: document.documentElement.scrollWidth, viewport: innerWidth, run: box && { top: box.top, bottom: box.bottom }, height: innerHeight, words,
      dialogs: document.querySelectorAll("dialog[open]").length };
  }, { firstScreen });
  assert(measurements.width <= measurements.viewport + 1, `${label}: horizontal page overflow ${JSON.stringify(measurements)}`);
  if (firstScreen) {
    assert(measurements.run && measurements.run.top >= 0 && measurements.run.bottom <= measurements.height, `${label}: Run is not in the first screen`);
    assert.equal(measurements.dialogs, 0, `${label}: dialog opened on load`);
    assert(measurements.words <= 12, `${label}: ${measurements.words} words before Run`);
  }
  if (axe) {
    const result = await new AxeBuilder({ page }).withTags(tags).analyze();
    assert.equal(result.violations.length, 0, `${label}: WCAG violations ${JSON.stringify(result.violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.map((n) => n.target) })))}`);
  }
  browserClean();
  console.log(`browser layout ok: ${label}, ${measurements.viewport}px, ${axe ? "WCAG 2.1 A/AA" : "overflow"}`);
}

async function quietSince(before, label, delay = 350) {
  await new Promise((resolve) => setTimeout(resolve, delay));
  assert.equal(await posts(), before, `${label} sent an API POST without a user action`);
  browserClean();
}

async function coreJourney(browser) {
  const { context, page } = await contextFor(browser);
  await installNegative(page);
  await goto(page, "/");
  assert.equal(await page.locator('meta[name="iyi-api-base"]').getAttribute("content"), "", "default API base must be empty");
  const front = page.locator('section.cell[data-kind="front"]').first();
  await ready(page, front);
  await layout(page, "front, light desktop", { firstScreen: true });
  const fakeMarkup = '<img src=x onerror="window.__fake_xss=1"><script>window.__fake_xss=2</script>\n';
  const frontResult = await runAction(page, front, "Run", "run", "markup");
  assert.equal(frontResult.status, 200);
  assert.equal(frontResult.body.stdout, fakeMarkup);
  const output = front.locator('[data-slot="body"]').first();
  await page.waitForFunction((text) => [...document.querySelectorAll('[data-slot="body"]')].some((node) => node.textContent.includes(text)), fakeMarkup);
  assert((await output.textContent()).includes(fakeMarkup), "output was not rendered as text");
  assert.equal(await output.locator("img, script").count(), 0, "output markup became DOM");
  assert.equal(await page.evaluate(() => window.__fake_xss), undefined, "output executed markup");

  await page.getByRole("button", { name: "Contents", exact: true }).click();
  await page.locator(`nav[data-track] a[data-level-id="${level}"]`).first().click();
  await page.waitForURL(`**${levelPath}`);
  const cell = page.locator(`section.cell[data-kind="level"][data-level-id="${level}"]`).first();
  await ready(page, cell);
  await layout(page, "level 1, light desktop");
  assert.deepEqual(await page.locator("[data-level-steps] .st-state").allTextContents(), ["Not run", "Not yet", "Not yet"]);
  const goal = await page.locator('pre.output[data-expected] code').first().textContent();
  const pass = await runAction(page, cell, "Run", "run", "pass");
  assert.equal(pass.status, 200);
  assert.equal(pass.body.check?.passed, true, "fake did not return a passing run");
  await waitPassed(page);
  assert.deepEqual(await page.locator("[data-level-steps] .st-state").allTextContents(), ["Passed", "Passed", "Passed"]);
  const saved = await progress(page);
  assert(saved.levels[level].attempts.some((attempt) => attempt.result === pass.body.id), "the real response id was not saved");
  await page.waitForFunction((id) => document.querySelector(`nav[data-track] [data-tittle="${id}"]`)?.classList.contains("on"), level);
  const lastRun = (await log()).filter((entry) => entry.path === "/api/v1/run").at(-1);
  assert.equal(lastRun.body.expect.stdout, goal, "level Run did not send the page's goal");

  await page.locator('a[href="/first-program"]').first().click();
  await page.waitForURL("**/first-program");
  const chapter = page.locator('section.cell[data-kind="example"], section.cell[data-kind="run"]').first();
  await ready(page, chapter);
  await layout(page, "chapter, light desktop");
  const chapterResult = await runAction(page, chapter, "Run", "run", "wrong");
  assert.equal(chapterResult.body.stdout, "fake wrong output\n");
  await page.waitForFunction(() => document.body.textContent.includes("fake wrong output"));
  await page.getByRole("tab", { name: "Scratch", exact: true }).first().click();
  const scratch = page.locator('.scratch:visible').first();
  const scratchEditor = scratch.locator("textarea.ed-ta").first();
  await scratchEditor.waitFor({ state: "visible" });
  const source = 'puts "<img src=x onerror=window.__shared_xss=1>"\n';
  await scratchEditor.fill(source);
  const formatted = await runAction(page, scratch, "Format", "format", "wrong");
  assert.equal(formatted.body.formatted, source, "Format did not return the submitted source");
  await scratch.getByText("Formatting finished.").waitFor({ state: "visible" });
  await scratch.getByRole("button", { name: "Share", exact: true }).click();
  const dialog = page.locator("dialog[open]").first();
  await dialog.waitFor({ state: "visible" });
  const share = await dialog.locator("#share-url").inputValue();
  assert(new URL(share).origin === origin && share.includes("#src=v1."), "Share did not produce a local v1 source link");
  await layout(page, "share dialog, light desktop");
  const beforeShare = await posts();
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await goto(page, levelPath);
  await page.getByRole("tab", { name: "Scratch", exact: true }).first().click();
  assert.equal(await page.locator(".scratch:visible textarea.ed-ta").first().inputValue(), source, "Scratch did not survive navigation");
  await quietSince(beforeShare, "switching to Scratch");
  const shared = await contextFor(browser);
  await shared.page.goto(share, { waitUntil: "domcontentloaded" });
  await shared.page.waitForFunction((expected) => [...document.querySelectorAll("textarea.ed-ta")].some((node) => node.getClientRects().length && node.value === expected), source);
  assert.equal(await shared.page.locator('img[src="x"]').count(), 0, "shared source became markup");
  assert.equal(await shared.page.evaluate(() => window.__shared_xss), undefined, "shared source executed markup");
  await quietSince(beforeShare, "opening a share link");
  await shared.page.evaluate(() => { location.hash += "&unused=1"; });
  await quietSince(beforeShare, "changing a share fragment");
  await shared.context.close();
  console.log("browser journey ok: front Run, level pass and saved response id, chapter Run, Scratch and Share");
  return { context, page, passId: pass.body.id };
}

async function recordedExperience(browser) {
  const { context, page } = await contextFor(browser);
  await goto(page, "/tour/02-a-typo");
  const cell = page.locator('section.cell[data-kind="level"]').first();
  await ready(page, cell);
  assert.equal(await page.locator("[data-actcard]").isVisible(), false);
  await runAction(page, cell, "Run", "run", "pass");
  const card = page.locator("[data-actcard]");
  await card.waitFor({ state: "visible" });
  assert.equal(await card.locator("a.iyi-button").getAttribute("href"), "/tour/03-types-say-no");
  await page.reload({ waitUntil: "domcontentloaded" });
  await card.waitFor({ state: "visible" });
  const before = await posts();
  await goto(page, "/tour/03-types-say-no/race");
  const recording = page.locator("[data-recorded-race]");
  await page.locator('[data-race-lanes] .lane:nth-child(2) [data-recorded-race]').waitFor({ state: "visible" });
  assert.deepEqual(await recording.locator("h3").allTextContents(), ["Did not compile", "Did not compile", "Passed"]);
  const text = await recording.textContent();
  assert(text.includes("Int32, not String") && text.includes("Int32 | Nil") && text.includes("42"), "the recorded race is missing its real compiler results");
  await quietSince(before, "opening the recorded race");
  await goto(page, "/play#example=reading-input");
  await page.waitForFunction(() => document.querySelector(".scratch textarea.ed-ta")?.value.includes("STDIN.gets"));
  assert((await page.locator(".scratch textarea.stdin").inputValue()).includes("soft-i"), "the recorded input was not loaded");
  await quietSince(before, "opening a recorded example");
  await context.close();
  console.log("browser recordings ok: act card, real race results and Scratch input without a POST");
}

async function legacyAndMissing(browser) {
  const before = await posts();
  for (const hash of ["#/play", "#/examples"]) {
    const { context, page } = await contextFor(browser);
    await goto(page, "/" + hash);
    await page.waitForURL("**/#scratch=1");
    assert.equal(await page.getByRole("tab", { name: "Scratch", exact: true }).first().getAttribute("aria-selected"), "true");
    await context.close();
  }
  {
    const { context, page } = await contextFor(browser);
    const source = 'puts "shared"\n', input = "input\n";
    await goto(page, `/#/play?src=${encoded(source)}&in=${encoded(input)}`);
    await page.waitForURL("**/#scratch=1&src=*");
    await page.waitForFunction((value) => document.querySelector(".scratch textarea.ed-ta")?.value === value, source);
    assert.equal(await page.locator(".scratch textarea.stdin").inputValue(), input);
    await context.close();
  }
  {
    const { context, page } = await contextFor(browser);
    await goto(page, "/#/examples/fizzbuzz");
    await page.waitForURL("**/#scratch=1&example=fizzbuzz");
    await page.waitForFunction(() => document.querySelector(".scratch textarea.ed-ta")?.value.includes("FizzBuzz"));
    await context.close();
  }
  {
    const { context, page } = await contextFor(browser);
    expectedHttp.push({ path: "/program-first", status: 404 });
    const response = await page.goto(`${origin}/program-first`, { waitUntil: "domcontentloaded" });
    assert.equal(response.status(), 404);
    const suggestions = page.locator('[data-page="not-found"] section a');
    await suggestions.first().waitFor({ state: "attached" });
    assert((await suggestions.allTextContents()).some((title) => /first program/i.test(title)));
    assert((await suggestions.count()) <= 3);
    await context.close();
  }
  await quietSince(before, "legacy links and 404 suggestions");
  console.log("browser legacy links ok: Scratch, source and input preserved without a POST; 404 suggestions");
}

async function levelErrors(browser) {
  const { context, page } = await contextFor(browser);
  await goto(page, levelPath);
  const cell = page.locator(`section.cell[data-kind="level"][data-level-id="${level}"]`).first();
  await ready(page, cell);
  const editor = cell.locator("textarea.ed-ta").first();
  const initial = await editor.inputValue();
  const checked = await runAction(page, cell, "Check", "check", "pass");
  assert.equal(checked.body.mode, "check");
  assert.equal(checked.body.check, null, "Check must not have a run verdict");
  let saved = await progress(page);
  assert(!saved?.levels?.[level]?.passed && !saved?.levels?.[level]?.attempts?.length, "Check recorded a pass or attempt");
  await runAction(page, cell, "Run", "run", "wrong");
  await page.getByText(/line 1.*(differs|different)/i).first().waitFor({ state: "visible" });
  const diagnosticMessage = 'Fake compiler: unexpected name <img src=x onerror="window.__diagnostic_xss=1">';
  const failed = await runAction(page, cell, "Run", "run", "compile", { message: diagnosticMessage });
  assert.equal(failed.body.phase, "compile");
  await page.getByText(diagnosticMessage, { exact: true }).first().waitFor({ state: "visible" });
  assert.equal(await cell.locator('.diags img[src="x"]').count(), 0, "diagnostic became markup");
  assert.equal(await page.evaluate(() => window.__diagnostic_xss), undefined, "diagnostic executed markup");
  await cell.getByRole("button", { name: /main\.iyi:1:1/ }).first().click();
  assert.equal(await editor.evaluate((element) => element.selectionStart), 0, "diagnostic did not move the caret");
  assert(await editor.evaluate((element) => document.activeElement === element), "diagnostic did not focus the editor");
  const explained = await runAction(page, cell, "Explain", "explain", "compile");
  assert.equal(explained.body.diagnostics[0].spec[0], "III.13");
  await cell.getByText("III.13", { exact: false }).first().waitFor({ state: "visible" });
  await cell.getByRole("button", { name: /Apply the fix/i }).click();
  assert.equal(await editor.inputValue(), 'puts "fixed by fake"\n', "Apply did not use fixed_source");
  const beforeSolution = await editor.inputValue();
  await cell.getByRole("button", { name: "Show me", exact: true }).click();
  await page.getByRole("tab", { name: "Solution", exact: true }).waitFor({ state: "visible" });
  assert.equal(await editor.inputValue(), beforeSolution, "Show me replaced the learner's source");
  await page.getByRole("tab", { name: "Your program", exact: true }).click();
  await runAction(page, cell, "Run", "run", "timeout");
  saved = await progress(page);
  assert(!saved?.levels?.[level]?.passed, "a timeout counted as a pass");
  await runAction(page, cell, "Run", "run", "truncated");
  saved = await progress(page);
  assert(!saved?.levels?.[level]?.passed, "truncated output counted as a pass");
  await enqueue("wrong", { delay_ms: 1_500 });
  const beforeConcurrent = await posts();
  const pending = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/v1/run" && response.request().method() === "POST");
  await cell.getByRole("button", { name: "Run", exact: true }).click();
  await editor.press("Control+Enter");
  await pending;
  await quietSince(beforeConcurrent + 1, "a second run while one is pending");
  assert.notEqual(beforeSolution, initial, "the fake fix did not change the source");
  await layout(page, "level errors, light desktop");
  await context.close();
  console.log("browser errors ok: Check, wrong output, diagnostics, caret, Explain, Apply, solution, timeout and truncation");
}

async function unavailable(browser, code, status) {
  const { context, page } = await contextFor(browser);
  await goto(page, levelPath);
  const cell = page.locator(`section.cell[data-kind="level"][data-level-id="${level}"]`).first();
  await ready(page, cell);
  expectedHttp.push({ path: "/api/v1/run", status });
  const title = `Fake API: ${code} <img src=x onerror="window.__problem_xss=1">`;
  const result = await runAction(page, cell, "Run", "run", "problem", { code, retry_after: 1, title });
  await cell.getByText(title, { exact: true }).waitFor({ state: "visible" });
  assert.equal(await cell.locator('.problem img[src="x"]').count(), 0, "problem title became markup");
  assert.equal(await page.evaluate(() => window.__problem_xss), undefined, "problem title executed markup");
  assert.equal(result.status, status);
  assert.equal(result.body.type.split("/").at(-1), code);
  assert.equal(result.body.retry_after, 1);
  await cell.locator(".retry:visible").first().waitFor({ state: "visible" });
  await cell.locator(".recorded").first().waitFor({ state: "visible" });
  assert.match(await cell.locator(".recorded").first().textContent(), /recorded/i, `${code} did not label its recording`);
  const before = await posts();
  await quietSince(before, `${code} countdown`, 1_300);
  const editor = cell.locator("textarea.ed-ta").first();
  await editor.fill(`${await editor.inputValue()}\n# edited`);
  await runAction(page, cell, "Run", "run", "problem", { code, retry_after: 1 });
  await page.waitForFunction((name) => [...document.querySelectorAll(".problem")].some((node) => node.textContent.includes(name)), code);
  assert.equal(await cell.locator(".recorded:visible").count(), 0, `${code} used a recording for edited code`);
  browserClean();
  await context.close();
}

async function badLinks(browser) {
  const { context, page } = await contextFor(browser);
  const invalidUtf8 = `v1.${deflateRawSync(Buffer.from([0xc3, 0x28])).toString("base64url")}`;
  for (const [name, payload, reason] of [
    ["over-length", `v1.${"A".repeat(8_193)}`, "too long"],
    ["inflate bomb", encoded("x".repeat(65_537)), "expands beyond"],
    ["invalid encoding", "v1.not!base64url", "invalid format"],
    ["invalid UTF-8", invalidUtf8, "not valid UTF-8"],
  ]) {
    const before = await posts();
    await goto(page, `/#src=${payload}`);
    await page.waitForFunction((text) => document.querySelector("[data-learn-notice]")?.textContent.includes(text), reason);
    await quietSince(before, name);
  }
  const legacySource = 'puts "legacy link"\n';
  for (const bytes of [
    Buffer.concat([Buffer.from([0]), Buffer.from(legacySource)]),
    Buffer.concat([Buffer.from([1]), deflateRawSync(Buffer.from(legacySource))]),
  ]) {
    const before = await posts();
    await goto(page, `/#src=${bytes.toString("base64url")}`);
    await page.waitForFunction((source) => [...document.querySelectorAll("textarea.ed-ta")].some((node) => node.getClientRects().length && node.value === source), legacySource);
    await quietSince(before, "legacy source link");
  }
  const before = await posts();
  const wrongVersion = Buffer.from([2, 1, 0]).toString("base64url");
  await goto(page, `/tour#p=v1.${wrongVersion}`);
  await page.waitForFunction(() => document.querySelector("[data-learn-notice]")?.textContent.includes("different level order"));
  assert(!(await progress(page))?.levels?.[level]?.passed, "unknown progress version marked a level");
  await quietSince(before, "unknown progress version");
  await context.close();
  console.log("browser links ok: damaged and oversized inputs refused, legacy formats loaded without running");
}

async function progressFlows(browser, journey) {
  const { page } = journey;
  await goto(page, "/tour");
  await page.getByRole("button", { name: "Your progress", exact: true }).first().click();
  const dialog = page.locator("dialog[open]").first();
  await dialog.waitFor({ state: "visible" });
  const progressLink = await dialog.locator("#prog-url").inputValue();
  assert(new URL(progressLink).origin === origin && progressLink.includes("#p=v1."), "progress link is not a local v1 link");
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    dialog.getByRole("link", { name: "Download my progress", exact: true }).click(),
  ]);
  const file = await readFile(await download.path());
  const exported = JSON.parse(file.toString("utf8"));
  assert.equal(exported.format, "iyi-try-progress");
  assert.equal(exported.levels[level].passed, true);
  const before = await posts();
  const linked = await contextFor(browser);
  await goto(linked.page, "/tour");
  assert(!(await progress(linked.page))?.levels?.[level]?.passed, "fresh context already has progress");
  const confirmation = linked.page.waitForEvent("dialog");
  const navigating = linked.page.goto(progressLink, { waitUntil: "domcontentloaded" });
  const prompt = await confirmation;
  assert.match(prompt.message(), /mark .*level/i, "progress link did not ask before marking");
  await prompt.accept();
  await navigating;
  await waitPassed(linked.page);
  await quietSince(before, "progress link");
  await linked.context.close();
  const imported = await contextFor(browser);
  await goto(imported.page, "/tour");
  await imported.page.getByRole("button", { name: "Your progress", exact: true }).first().click();
  const importDialog = imported.page.locator("dialog[open]").first();
  await importDialog.locator('input[type="file"]').setInputFiles({ name: "iyi-progress.json", mimeType: "application/json", buffer: file });
  const confirmationImport = imported.page.waitForEvent("dialog");
  const importing = importDialog.getByRole("button", { name: "Import", exact: true }).click();
  const importPrompt = await confirmationImport;
  assert.match(importPrompt.message(), /merge/i, "progress import did not ask before merging");
  await importPrompt.accept();
  await importing;
  await waitPassed(imported.page);
  assert.equal((await progress(imported.page)).levels[level].source, exported.levels[level].source, "import lost saved code");
  await quietSince(before, "progress import");
  await imported.context.close();
  const injected = '<img src=x onerror="window.__import_xss=1">';
  const hostile = { format: "iyi-try-progress", version: 1, levels: { [level]: { passed: false, source: injected, source_saved: true } }, exercises: {} };
  const safeImport = await contextFor(browser);
  await goto(safeImport.page, "/tour");
  await safeImport.page.getByRole("button", { name: "Your progress", exact: true }).first().click();
  const safeDialog = safeImport.page.locator("dialog[open]").first();
  await safeDialog.locator('input[type="file"]').setInputFiles({ name: "untrusted.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(hostile)) });
  const safeConfirmation = safeImport.page.waitForEvent("dialog");
  const safeClick = safeDialog.getByRole("button", { name: "Import", exact: true }).click();
  await (await safeConfirmation).accept();
  await safeClick;
  await safeImport.page.waitForFunction(({ key, id, source }) => JSON.parse(localStorage.getItem(key) || "null")?.levels?.[id]?.source === source, { key: progressKey, id: level, source: injected });
  await goto(safeImport.page, levelPath);
  const safeEditor = safeImport.page.locator('section.cell[data-kind="level"] textarea.ed-ta').first();
  await safeEditor.waitFor({ state: "visible" });
  assert.equal(await safeEditor.inputValue(), injected, "imported source did not reach the editor");
  assert.equal(await safeImport.page.locator('img[src="x"]').count(), 0, "imported source became markup");
  assert.equal(await safeImport.page.evaluate(() => window.__import_xss), undefined, "imported source executed markup");
  await quietSince(before, "untrusted progress import");
  await safeImport.context.close();
  console.log("browser progress ok: consented link, file export and fresh-context import");
}

async function raceFlow(journey) {
  const { page, passId } = journey;
  const markdown = await fetch(`${origin}/agents.md`);
  assert(markdown.ok && (await markdown.text()).includes(raceCommand), "agents.md does not publish the command exercised by CI");
  const expired = `r_${"z".repeat(26)}`;
  const race = { v: 1, level, by: "<img src=x onerror=window.__race=1>", steps: [
    { source: 'puts "agent"', result: passId, at_ms: 0 },
    { source: 'puts "expired"', result: expired, at_ms: 1 },
  ] };
  const payload = execFileSync("sh", ["-c", raceCommand], { encoding: "utf8", env: { PATH: process.env.PATH, RACE_LOG: JSON.stringify(race) } }).trim();
  expectedHttp.push({ path: `/api/v1/runs/${expired}`, status: 404 });
  const before = await posts();
  await goto(page, `${levelPath}/race#log=${payload}`);
  const raceSection = page.locator(`section[data-race][data-level-id="${level}"]`);
  await raceSection.getByText(/result expired/i).first().waitFor({ state: "visible" });
  const lanes = raceSection.locator("[data-race-lanes] .lane");
  assert.equal(await lanes.count(), 2, "race did not render both lanes");
  await lanes.nth(0).getByRole("heading", { name: "You", exact: true }).waitFor({ state: "visible" });
  await lanes.nth(1).getByRole("heading", { name: /Agent/ }).waitFor({ state: "visible" });
  assert((await raceSection.textContent()).includes(race.by), "race label was not rendered as text");
  assert.equal(await raceSection.locator('img[src="x"]').count(), 0, "race label became markup");
  assert.equal(await page.evaluate(() => window.__race), undefined, "race label executed markup");
  const entries = await log();
  assert(entries.some((entry) => entry.method === "GET" && entry.path === `/api/v1/runs/${passId}`), "race did not fetch the saved result");
  assert(entries.some((entry) => entry.method === "GET" && entry.path === `/api/v1/runs/${expired}`), "race did not fetch the expired result");
  await quietSince(before, "race view");
  const beforeInvalid = (await log()).length;
  const invalid = { ...race, steps: [{ source: "bad", result: "r_not-a-valid-id", at_ms: 0 }] };
  await goto(page, `${levelPath}/race#log=${encoded(JSON.stringify(invalid))}`);
  await page.waitForTimeout(350);
  const newRequests = (await log()).slice(beforeInvalid);
  assert(!newRequests.some((entry) => entry.path.includes("r_not-a-valid-id")), "malformed race id was requested");
  await quietSince(before, "malformed race link");
  console.log("browser race ok: documented command, stored and expired ids, text-only label, malformed id refused");
}

async function apiBasePath(browser) {
  const configuredOrigin = configSite.origin;
  const { context, page } = await contextFor(browser, { pageOrigin: configuredOrigin });
  const before = (await log()).length;
  await goto(page, "/play", configuredOrigin);
  assert.equal(await page.locator('meta[name="iyi-api-base"]').getAttribute("content"), "/api/ci-prefix", "server did not publish its configured API base");
  const scratch = page.locator('.scratch:visible').first();
  await scratch.locator("textarea.ed-ta").first().waitFor({ state: "visible" });
  const result = await runAction(page, scratch, "Run", "run", "wrong");
  assert.equal(result.status, 200);
  const forwarded = (await log()).slice(before);
  assert(forwarded.some((entry) => entry.method === "POST" && entry.path === "/api/ci-prefix/api/v1/run"), "configured API base was not forwarded intact");
  browserClean();
  await context.close();
  console.log("browser API base ok: empty default and configured same-origin path");
}

async function layoutMatrix(browser) {
  for (const [width, height] of [[375, 667], [1440, 900]]) {
    for (const theme of ["light", "dark"]) {
      const { context, page } = await contextFor(browser, { width, height, theme });
      await goto(page, "/");
      await ready(page, page.locator('section.cell[data-kind="front"]').first());
      assert.equal(await page.locator("html").getAttribute("data-theme"), theme, `theme ${theme} was not applied`);
      await layout(page, `front, ${theme}, ${width}`, { firstScreen: true });
      await goto(page, levelPath);
      await ready(page, page.locator('section.cell[data-kind="level"]').first());
      if (width === 375 && height === 667) {
        // The masthead (61px) and the kit's second row (101px, stacked on a phone)
        // sit above the level's heading, goal and toolbar, so the first line of the
        // starter ends at about 710px. That is on the first screen of the short end
        // of current phones, which is 740px tall, and not of a 667px one.
        await page.setViewportSize({ width: 375, height: 740 });
        const editor = await page.evaluate(() => {
          const textarea = document.querySelector('section.cell[data-kind="level"] [role="tabpanel"]:not([hidden]) textarea.ed-ta');
          if (!textarea) return null;
          const box = textarea.getBoundingClientRect();
          const css = getComputedStyle(textarea);
          const lineHeight = parseFloat(css.lineHeight) || parseFloat(css.fontSize) * 1.2;
          return {
            top: box.top, bottom: box.bottom, left: box.left, right: box.right,
            firstLineBottom: box.top + (parseFloat(css.borderTopWidth) || 0) + (parseFloat(css.paddingTop) || 0) + lineHeight,
            viewportWidth: innerWidth, viewportHeight: innerHeight, scrollY,
          };
        });
        assert(editor && editor.scrollY === 0 && editor.top >= 0 && editor.firstLineBottom <= editor.viewportHeight &&
          editor.bottom > 0 && editor.left < editor.viewportWidth && editor.right > 0,
        `level starter is not visible in the initial 375x740 viewport (${theme}): ${JSON.stringify(editor)}`);
        await page.setViewportSize({ width, height });
        console.log(`browser first viewport ok: level starter, ${theme}, 375x740`);
      }
      await layout(page, `level, ${theme}, ${width}`);
      await goto(page, "/first-program");
      await ready(page, page.locator('section.cell[data-kind="example"], section.cell[data-kind="run"]').first());
      await layout(page, `chapter, ${theme}, ${width}`);
      await context.close();
    }
  }
}

// The chapter try-its, against the track the site was built from: the heart
// line that is true of each program, a Run that sends no goal, the line for
// what came back, and the recording a failing try-it keeps until Show me.
async function chapterTryits(browser) {
  const track = JSON.parse(await readFile(new URL("../track/track.json", import.meta.url), "utf8"));
  const hearts = track.chapter_heart;
  const manifest = await (await fetch(new URL("/guides.json", site))).json();
  const published = new Set(manifest.parts.flatMap((part) => part.chapters.map((chapter) => chapter.slug)));
  const { context, page } = await contextFor(browser);
  const coachLine = (cell) => cell.locator('[data-slot="coach"] .bubble-line');
  const saysNext = (text) => page.waitForFunction((value) => [...document.querySelectorAll('#try-it [data-slot="coach"] .bubble-line')].some((node) => node.textContent === value), text);
  async function openTryit(slug, kind) {
    await goto(page, `/${slug}`);
    const cell = page.locator(`#try-it > section.cell[data-kind="${kind}"]`);
    assert.equal(await cell.count(), 1, `/${slug}: section#try-it holds no ${kind} cell`);
    await ready(page, cell);
    return cell;
  }
  async function runSendsNoGoal(cell, kind, label) {
    const before = (await log()).length;
    const result = await runAction(page, cell, "Run", "run", kind);
    assert.equal(result.status, 200, `${label}: Run failed`);
    const sent = (await log()).slice(before).filter((entry) => entry.method === "POST");
    assert(sent.length === 1 && !Object.hasOwn(sent[0].body, "expect"), `${label}: a try-it Run sent a goal`);
  }
  const own = await openTryit("first-program", "run");
  assert.equal(await coachLine(own).textContent(), hearts.runs.open, "first-program: the heart did not open on the chapter's first program");
  const prose = await page.locator('.prose section.cell [data-slot="coach"]').evaluateAll((nodes) => nodes.filter((node) => !node.hidden).length);
  assert.equal(prose, 0, "first-program: a cell in the prose shows the heart");
  await runSendsNoGoal(own, "wrong", "first-program");
  await saysNext(hearts.runs.ran.replace("{version}", "0.22.0"));
  if (published.has("installing")) {
    const standIn = await openTryit("installing", "run");
    assert.equal(await coachLine(standIn).textContent(), hearts.stands_in.open, "installing: a stand-in did not get the stand-in heart");
  }
  const failing = Object.entries(track.tryit).filter(([slug, item]) => item.phase === "compile" && published.has(slug)).map(([slug]) => slug);
  if (!failing.length) console.log("browser try-it: no chapter whose try-it fails on purpose is published, so the fails check has nothing to open");
  for (const slug of failing) {
    const cell = await openTryit(slug, "fails");
    assert.equal(await coachLine(cell).textContent(), hearts.fails.open, `${slug}: the heart did not open on a failure`);
    const recorded = cell.locator(".recorded").first();
    assert(!(await recorded.isVisible()), `${slug}: the recording shows before Show me`);
    await cell.getByRole("button", { name: "Show me", exact: true }).click();
    assert((await recorded.isVisible()) && (await recorded.textContent()).includes("Error: "), `${slug}: Show me did not show the recorded error`);
    await runSendsNoGoal(cell, "compile", slug);
    await saysNext(hearts.fails.compile);
    assert(!(await recorded.isVisible()), `${slug}: the recording stayed beside the server's answer`);
    await layout(page, `${slug} try-it, light desktop`);
  }
  await context.close();
  console.log(`browser try-it ok: heart lines on first-program${published.has("installing") ? " and installing" : ""}, Runs without a goal${failing.length ? `, failing try-its on ${failing.join(", ")}` : ""}`);
}

// The shared chrome as a reader meets it. The scheme follows the system until the
// reader flips it, and a flip is one cookie for the iyi.dev domain. The second row
// carries the search on every page, and the sticky offsets in site.css are sums of
// the kit's own row heights, so those sums are measured here.
function luminance(color) {
  const [r, g, b] = (color.match(/[\d.]+/g) || []).slice(0, 3).map((value) => {
    const v = Number(value) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const SCRIM = { dark: "rgba(0, 0, 0, 0.6)", light: "rgba(14, 12, 11, 0.4)" };

async function schemeState(page) {
  return page.evaluate(() => {
    const root = document.documentElement;
    const css = getComputedStyle(root);
    return {
      attr: root.getAttribute("data-theme"),
      background: getComputedStyle(document.body).backgroundColor,
      paper: css.getPropertyValue("--paper").trim(),
      scrim: css.getPropertyValue("--scrim").trim(),
      meta: [...document.querySelectorAll('meta[name="theme-color"]')].map((meta) => meta.content),
      cookie: document.cookie.split(";").map((part) => part.trim()).find((part) => part.startsWith("iyi-theme=")) || null,
    };
  });
}

function assertScheme(state, scheme, label) {
  assert.equal(luminance(state.background) < 0.1, scheme === "dark", `${label}: the page is not drawn ${scheme}: ${JSON.stringify(state)}`);
  assert.equal(state.scrim, SCRIM[scheme], `${label}: the guide's own tokens are not ${scheme}`);
  // The kit's head ships a media-keyed pair of theme-color metas and chrome.js repaints every one of them.
  assert.ok(state.meta.length >= 1 && state.meta.every((color) => color === state.paper), `${label}: theme-color is not the page's paper: ${JSON.stringify(state.meta)}`);
}

async function schemeFollowsSystem(browser) {
  for (const system of ["dark", "light"]) {
    const other = system === "dark" ? "light" : "dark";
    const { context, page } = await contextFor(browser, { theme: system, cookie: false });
    for (const path of ["/", "/introduction", "/guides", "/tour/01-say-something", "/search?q=error"]) {
      await goto(page, path);
      const state = await schemeState(page);
      assert.equal(state.attr, null, `${path}: nobody has chosen, so data-theme stays unset (${system} system)`);
      assert.equal(state.cookie, null, `${path}: a first visit leaves no cookie (${system} system)`);
      assertScheme(state, system, `${path} on a ${system} system`);
    }
    await goto(page, "/introduction");
    const toggle = page.locator(".iyi-masthead .iyi-scheme-toggle");
    await toggle.click();
    let state = await schemeState(page);
    assert.equal(state.attr, other, `a flip on a ${system} system did not choose ${other}`);
    assert.equal(state.cookie, `iyi-theme=${other}`, "a flip did not write the cookie");
    assertScheme(state, other, `after one flip from ${system}`);
    await page.reload({ waitUntil: "domcontentloaded" });
    state = await schemeState(page);
    assert.equal(state.attr, other, "the choice did not survive a reload");
    assertScheme(state, other, `reload after one flip from ${system}`);
    await goto(page, "/guides");
    assertScheme(await schemeState(page), other, `another page after one flip from ${system}`);
    await toggle.click();
    state = await schemeState(page);
    assert.equal(state.attr, system, "the second flip did not return to the system's scheme");
    assert.equal(state.cookie, `iyi-theme=${system}`, "the second flip did not write the cookie");
    await page.reload({ waitUntil: "domcontentloaded" });
    assertScheme(await schemeState(page), system, `reload after two flips from ${system}`);
    browserClean();
    await context.close();
  }
  console.log("browser scheme ok: first visit follows a dark and a light system, a flip persists across reload and pages");
}

// A flip is one cookie for the whole iyi.dev domain. The routes answer for two
// iyi.dev hosts from this one server, so the page is a real https iyi.dev origin
// and the kit writes the cookie it writes in production.
async function schemeAcrossHosts(browser) {
  const hosts = new Set(["guides.iyi.dev", "docs.iyi.dev"]);
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: "light" });
  const errors = [];
  try {
    await context.route("**/*", async (route) => {
      const url = new URL(route.request().url());
      if (!hosts.has(url.hostname)) return route.abort();
      const answer = await fetch(new URL(url.pathname + url.search, origin), { headers: { accept: route.request().headers().accept || "*/*" } });
      const headers = Object.fromEntries(answer.headers);
      for (const name of ["content-length", "content-encoding", "transfer-encoding"]) delete headers[name];
      return route.fulfill({ status: answer.status, headers, body: Buffer.from(await answer.arrayBuffer()) });
    });
    const page = await context.newPage();
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
    await page.goto("https://guides.iyi.dev/introduction", { waitUntil: "domcontentloaded" });
    assertScheme(await schemeState(page), "light", "guides.iyi.dev before a flip");
    await page.locator(".iyi-masthead .iyi-scheme-toggle").click();
    const cookie = (await context.cookies()).find((item) => item.name === "iyi-theme");
    assert(cookie && cookie.value === "dark" && cookie.domain === ".iyi.dev" && cookie.secure && cookie.sameSite === "Lax", `the flip did not write a domain cookie: ${JSON.stringify(cookie)}`);
    await page.goto("https://docs.iyi.dev/introduction", { waitUntil: "domcontentloaded" });
    assert.equal(await page.locator("html").getAttribute("data-theme"), "dark", "another iyi.dev host did not follow the flip");
    assertScheme(await schemeState(page), "dark", "docs.iyi.dev after a flip on guides.iyi.dev");
    await page.locator(".iyi-masthead .iyi-scheme-toggle").click();
    await page.goto("https://guides.iyi.dev/guides", { waitUntil: "domcontentloaded" });
    assert.equal(await page.locator("html").getAttribute("data-theme"), "light", "the flip back did not reach the first host");
    assert.deepEqual(errors, [], "iyi.dev host pages logged errors");
  } finally {
    await context.close();
  }
  console.log("browser scheme ok: a flip on one iyi.dev host is followed by another and flips back");
}

function readChrome(page) {
  return page.evaluate(() => {
    const rect = (node) => {
      if (!node) return null;
      const box = node.getBoundingClientRect();
      const css = getComputedStyle(node);
      return { x: box.x, y: box.y, width: box.width, height: box.height, bottom: box.bottom, right: box.right, display: css.display, position: css.position, visibility: css.visibility, top: css.top };
    };
    const once = (selector) => document.querySelectorAll(selector);
    const [masthead, subbar, main, colophon] = [".iyi-masthead", ".iyi-subbar", "main#main", ".iyi-colophon"].map(once);
    const follows = (a, b) => !!(a[0].compareDocumentPosition(b[0]) & Node.DOCUMENT_POSITION_FOLLOWING);
    return {
      ordered: [masthead, subbar, main, colophon].every((nodes) => nodes.length === 1) && follows(masthead, subbar) && follows(subbar, main) && follows(main, colophon),
      searchForms: once('form[role="search"]').length,
      subbarForms: once('.iyi-subbar form.iyi-search[role="search"][action="/search"][method="get"] input[name="q"]').length,
      subbarTag: subbar[0] ? subbar[0].tagName : null,
      label: subbar[0] ? subbar[0].getAttribute("aria-label") : null,
      masthead: rect(masthead[0]), subbar: rect(subbar[0]), lead: rect(document.querySelector(".iyi-subbar-lead")),
      search: rect(document.querySelector(".iyi-search")), toggle: rect(document.querySelector(".contents-toggle")),
      sidebar: rect(document.querySelector("#sidebar")), scrim: rect(document.querySelector(".scrim")),
      drawer: document.body.classList.contains("drawer"), width: innerWidth,
    };
  });
}

const near = (a, b, tolerance, message) => assert(Math.abs(a - b) <= tolerance, `${message}: ${a} against ${b}`);

async function secondRow(browser) {
  {
    const { context, page } = await contextFor(browser, { width: 1440, height: 900, theme: "light" });
    for (const [path, inDrawer, sidebar] of [["/introduction", false, true], ["/guides", false, true], ["/", true, true], ["/search?q=error", false, false]]) {
      await goto(page, path);
      const row = await readChrome(page);
      const label = `${path} at 1440`;
      assert(row.ordered, `${label}: the masthead, one second row, one main and the footer are not in that order`);
      assert.equal(row.searchForms, 1, `${label}: there is not exactly one search form`);
      assert.equal(row.subbarForms, 1, `${label}: the search form is not the kit's, in the second row`);
      assert.equal(row.subbarTag, "NAV", `${label}: the second row is not a nav`);
      assert(row.label, `${label}: the second row has no name`);
      assert.equal(row.subbar.position, "sticky", `${label}: the second row does not stick`);
      near(row.search.x + row.search.width / 2, 720, 1, `${label}: the search form is not centred`);
      if (sidebar) near(parseFloat(row.sidebar.top), row.masthead.height + row.subbar.height, 0.5, `${label}: the sticky offset is not the masthead plus the second row`);
      if (path === "/search?q=error") assert.equal(row.toggle, null, `${label}: a page with no contents has a contents button`);
      else assert.equal(row.toggle.display !== "none", inDrawer, `${label}: the contents button is ${inDrawer ? "missing" : "shown beside a sidebar that is already there"}`);
    }
    browserClean();
    await context.close();
  }
  {
    const { context, page } = await contextFor(browser, { width: 390, height: 844, theme: "dark" });
    for (const path of ["/introduction", "/", "/guides"]) {
      await goto(page, path);
      const row = await readChrome(page);
      const label = `${path} at 390`;
      assert(row.ordered && row.searchForms === 1 && row.subbarForms === 1, `${label}: the second row is not in place`);
      assert.equal(row.toggle.display !== "none", true, `${label}: the contents button is missing`);
      assert(row.lead.bottom <= row.search.y + 0.5, `${label}: the search form is not stacked under the lead: ${JSON.stringify({ lead: row.lead, search: row.search })}`);
      assert(row.search.width >= 390 - 2 * 20 - 1, `${label}: the search form is not the page's width: ${row.search.width}`);
      near(parseFloat(row.sidebar.top), row.masthead.height + row.subbar.height, 0.5, `${label}: the drawer does not start under the second row`);
      assert.equal(row.sidebar.visibility, "hidden", `${label}: the drawer starts open`);
    }
    await goto(page, "/introduction");
    await page.getByRole("button", { name: "Contents", exact: true }).click();
    const open = await readChrome(page);
    assert(open.drawer && open.sidebar.visibility === "visible", "the contents button did not open the drawer");
    near(open.sidebar.y, open.subbar.bottom, 1, "the open drawer is not under the second row");
    near(open.scrim.y, open.subbar.bottom, 1, "the scrim is not under the second row");
    await page.keyboard.press("Escape");
    assert.equal((await readChrome(page)).drawer, false, "Escape did not close the drawer");
    browserClean();
    await context.close();
  }
  console.log("browser second row ok: order, one search form, centred and stacked, sticky offsets, contents button and drawer");
}

async function subbarSearch(browser) {
  for (const [width, height, theme] of [[1440, 900, "light"], [390, 844, "dark"]]) {
    const { context, page } = await contextFor(browser, { width, height, theme });
    const label = `search at ${width}`;
    await goto(page, "/introduction");
    const field = page.locator('.iyi-subbar input[name="q"]');
    const panel = page.locator("[data-search-results]");
    const focused = () => field.evaluate((node) => node === document.activeElement);
    assert(await field.isVisible(), `${label}: the field is not on the page without opening anything`);
    await page.keyboard.press("/");
    assert(await focused(), `${label}: the kit's / key did not focus the field`);
    assert.equal((await readChrome(page)).drawer, false, `${label}: the / key opened the drawer`);
    await field.pressSequentially("err", { delay: 15 });
    const links = panel.locator("a");
    await links.first().waitFor();
    assert((await links.count()) >= 3, `${label}: too few results for "err"`);
    const drop = await page.evaluate(() => {
      const box = document.querySelector("[data-search-results]").getBoundingClientRect();
      return { top: box.top, left: box.left, right: box.right, position: getComputedStyle(document.querySelector("[data-search-results]")).position, row: document.querySelector(".iyi-subbar").getBoundingClientRect().bottom, width: innerWidth };
    });
    assert.equal(drop.position, "absolute", `${label}: the results are not a panel`);
    near(drop.top, drop.row + 6, 1.5, `${label}: the panel does not drop from the second row`);
    assert(drop.left >= 0 && drop.right <= drop.width, `${label}: the panel leaves the page: ${JSON.stringify(drop)}`);
    await page.keyboard.press("Escape");
    assert(await panel.isHidden(), `${label}: Escape did not close the panel`);
    assert(await focused(), `${label}: Escape took the focus out of the field`);
    await field.pressSequentially("o", { delay: 15 });
    await links.first().waitFor();
    // The panel covers part of the page, so press in the blank margin beside the content.
    await page.mouse.click(width - 6, Math.round(height * 0.8));
    assert(await panel.isHidden(), `${label}: a press outside did not close the panel`);
    await page.keyboard.press("/");
    assert(await focused() && await panel.isVisible(), `${label}: coming back to a field that holds a query did not open its results`);
    await page.keyboard.press("Shift+Tab");
    assert(await panel.isHidden(), `${label}: leaving the field with the keyboard did not close the panel`);
    await field.focus();
    await page.keyboard.press("Enter");
    await page.waitForURL("**/search?q=erro");
    assert.equal(await page.locator('.iyi-subbar input[name="q"]').inputValue(), "erro", `${label}: the results page lost the query`);
    assert.equal(await page.locator('form[role="search"]').count(), 1, `${label}: the results page has more than one search form`);
    assert((await page.locator("main.search-page ol > li").count()) >= 1, `${label}: the results page lists nothing`);
    await goto(page, "/introduction");
    await field.fill("first program");
    await links.first().waitFor();
    const href = await links.first().getAttribute("href");
    await links.first().click();
    await page.waitForURL(`**${href}`);
    browserClean();
    await context.close();
  }
  console.log("browser search ok: from the second row on desktop and phone, the / key, a dismissable panel, the results page and a result link");
}

async function noScript(browser) {
  const { context, page } = await contextFor(browser, { javascript: false });
  await goto(page, levelPath);
  const cell = page.locator(`section.cell[data-kind="level"][data-level-id="${level}"]`);
  assert(await cell.locator("figure.code code.language-iyi").first().isVisible(), "starter is missing without JavaScript");
  assert(await page.locator('pre.output[data-expected] code').first().isVisible(), "goal is missing without JavaScript");
  assert(await cell.locator(".recorded pre.output code").first().isVisible(), "recorded output is missing without JavaScript");
  await goto(page, "/first-program");
  assert(await page.locator("#try-it .recorded pre.output code").first().isVisible(), "the chapter try-it's recording is missing without JavaScript");
  await context.close();
  console.log("browser no-JavaScript ok: starter, goal and recordings");
}

async function legacyTheme(browser) {
  const context = await browser.newContext();
  try {
    await context.addInitScript(() => localStorage.setItem("iyi-guides-theme", "light"));
    const page = await context.newPage();
    await page.goto(new URL("/", origin).href);
    await page.waitForFunction(() => document.cookie.includes("iyi-theme=light"));
    assert.equal(await page.locator("html").getAttribute("data-theme"), "light");
  } finally {
    await context.close();
  }
}

let browser;
let journey;
try {
  await fakeContract();
  browser = await chromium.launch({
    headless: true,
    ...(process.env.PLAYWRIGHT_EXECUTABLE_PATH ? { executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH } : {}),
  });
  await legacyTheme(browser);
  journey = await coreJourney(browser);
  await recordedExperience(browser);
  await legacyAndMissing(browser);
  await levelErrors(browser);
  await unavailable(browser, "busy", 503);
  await unavailable(browser, "rate-limited", 429);
  await badLinks(browser);
  await progressFlows(browser, journey);
  await raceFlow(journey);
  await apiBasePath(browser);
  await chapterTryits(browser);
  await layoutMatrix(browser);
  await schemeFollowsSystem(browser);
  await schemeAcrossHosts(browser);
  await secondRow(browser);
  await subbarSearch(browser);
  await noScript(browser);
  assert.deepEqual(await mockParityProblems(origin), [], "approved mock surfaces are missing");
  await verifyParity(browser, origin);
  if (!negative && process.env.RUNNER_TEMP) {
    const audit = await verifyRoutes({ base: origin, built: join(process.env.RUNNER_TEMP, "site") });
    assert.deepEqual(audit.metadataProblems, [], "route Markdown or discovery coverage failed");
    assert.deepEqual(routeFailures(audit), [], "route theme, overflow, contrast, axe or console check failed");
    console.log(`route matrix ok: ${audit.routes} routes, ${audit.rows.length} theme/viewport combinations`);
  }
  const requests = await log();
  assert(requests.some((entry) => entry.path === "/api/v1/run"), "no actual run reached the fake API");
  for (const entry of requests) {
    assert.equal(entry.active_on_start, 1, `fake observed overlapping requests: ${JSON.stringify(entry)}`);
    assert(entry.finished_at != null && entry.finished_at >= entry.started_at, `fake request missing timing: ${entry.path}`);
    if (entry.method === "POST") {
      assert(/^(?:\/api\/ci-prefix)?\/api\/v1\/(?:run|check|explain|format)$/.test(entry.path), `unexpected POST ${entry.path}`);
      assert(!Object.hasOwn(entry.body, "version"), `${entry.path} sent version`);
    }
  }
  browserClean();
  console.log(`browser smoke ok: ${requests.length} fake API requests, ${postRequests} browser POSTs, no overlaps, CSP or page errors`);
} catch (error) {
  if (!negative && lastPage && !lastPage.isClosed()) {
    try { await lastPage.screenshot({ path: `${process.env.RUNNER_TEMP || "/tmp"}/guides-browser-failure.png`, fullPage: true }); } catch {}
  }
  console.error(`browser smoke failed: ${error.stack || error}`);
  process.exitCode = 1;
} finally {
  if (browser) await browser.close();
}
