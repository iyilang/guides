// Agent smoke: for every URL in the sitemap, the page answers HTML, carries
// the alternate link, has a Markdown twin at R.md, and negotiates Markdown
// on the same URL with bytes identical to the twin. llms.txt links resolve.
// Usage: node ci/agent-smoke.mjs BASE_URL
const base = process.argv[2];
if (!base) {
  console.error("usage: node ci/agent-smoke.mjs BASE_URL");
  process.exit(2);
}

const failures = [];
const fail = (message) => failures.push(message);

async function get(url, accept) {
  const headers = accept ? { Accept: accept } : {};
  const response = await fetch(url, { headers, redirect: "manual" });
  const body = await response.text();
  return { status: response.status, type: response.headers.get("content-type") || "", headers: response.headers, body };
}

const sitemap = await get(`${base}/sitemap.xml`);
if (sitemap.status !== 200) fail(`sitemap ${sitemap.status}`);
const urls = [...sitemap.body.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
if (urls.length < 2) fail(`sitemap lists ${urls.length} URLs, expected the index and chapters`);

let pages = 0;
for (const url of urls) {
  const path = url.slice(base.length);
  const label = path || "/";
  const html = await get(url, "text/html");
  if (html.status !== 200) fail(`${label}: HTML answered ${html.status}`);
  if (!html.type.startsWith("text/html")) fail(`${label}: HTML type is ${html.type}`);
  if (!html.headers.get("x-robots-tag")?.includes("noindex")) fail(`${label}: no noindex header`);
  if (!html.headers.get("content-security-policy")?.includes("default-src 'none'")) fail(`${label}: no CSP`);
  if (!html.body.includes("<h1")) fail(`${label}: no h1`);
  const twinPath = path === "" || path === "/" ? "/index.md" : `${path}.md`;
  const twin = await get(`${base}${twinPath}`);
  if (twin.status !== 200) fail(`${label}: twin ${twinPath} answered ${twin.status}`);
  if (!twin.type.startsWith("text/markdown")) fail(`${label}: twin type is ${twin.type}`);
  const negotiated = await get(url, "text/markdown");
  if (negotiated.status !== 200) fail(`${label}: negotiated Markdown answered ${negotiated.status}`);
  if (!negotiated.type.startsWith("text/markdown")) fail(`${label}: Accept text/markdown gave ${negotiated.type}`);
  if (negotiated.body !== twin.body) fail(`${label}: negotiated Markdown differs from ${twinPath}`);
  if (!negotiated.headers.get("vary")?.includes("Accept")) fail(`${label}: negotiated answer lacks Vary: Accept`);
  const wildcard = await get(url, "*/*");
  if (!wildcard.type.startsWith("text/html")) fail(`${label}: */* gave ${wildcard.type}, expected HTML`);
  if (!html.headers.get("link")?.includes(twinPath)) fail(`${label}: no Link header to ${twinPath}`);
  if (!html.body.includes(`href="${twinPath}"`) && !html.body.includes(`href="${twinPath.replace(/^\/index\.md$/, "/index.md")}"`)) {
    fail(`${label}: HTML has no alternate link to ${twinPath}`);
  }
  pages += 1;
}

const llms = await get(`${base}/llms.txt`);
if (llms.status !== 200) fail(`llms.txt answered ${llms.status}`);
const links = [...llms.body.matchAll(/\]\((https?:\/\/[^)]+)\)/g)].map((m) => m[1]);
let resolvedLinks = 0;
for (const link of links) {
  // These paths are owned by the try front, not the guides server.
  const path = link.startsWith(base) ? link.slice(base.length) : null;
  if (path === null || path === "/api" || path.startsWith("/api/") ||
      path === "/mcp" || path.startsWith("/mcp/") ||
      path === "/.well-known/ai-catalog.json") continue;
  const response = await get(link);
  if (response.status !== 200) fail(`llms.txt link ${link} answered ${response.status}`);
  else resolvedLinks += 1;
}
const agentHtml = await get(`${base}/agents`, "text/html");
const agentMarkdown = await get(`${base}/agents.md`);
const htmlOpenapi = agentHtml.body.match(/href="([^"]+)"[^>]*>OpenAPI<\/a>/)?.[1];
const markdownOpenapi = agentMarkdown.body.match(/\[OpenAPI document\]\(([^)]+)\)/)?.[1];
if (!htmlOpenapi || !markdownOpenapi) {
  fail("agent pages do not both publish an OpenAPI link");
} else if (htmlOpenapi !== markdownOpenapi) {
  fail(`agent OpenAPI links differ: ${htmlOpenapi} and ${markdownOpenapi}`);
} else {
  if (!links.includes(htmlOpenapi)) fail("llms.txt does not publish the agent OpenAPI link");
  if (process.env.EXPECT_TRY_ORIGIN && htmlOpenapi !== `${process.env.EXPECT_TRY_ORIGIN.replace(/\/$/, "")}/openapi.json`) {
    fail(`published OpenAPI link does not use the configured try origin: ${htmlOpenapi}`);
  }
  try {
    const schema = await get(htmlOpenapi);
    if (schema.status !== 200) fail(`published OpenAPI link ${htmlOpenapi} answered ${schema.status}`);
    if (!/^application\/json(?:;|$)/i.test(schema.type)) fail(`published OpenAPI link has media type ${schema.type}`);
    try {
      if (!String(JSON.parse(schema.body).openapi || "").startsWith("3.")) fail("published OpenAPI document lacks an OpenAPI 3 version");
    } catch {
      fail("published OpenAPI document is not JSON");
    }
  } catch (error) {
    fail(`published OpenAPI link ${htmlOpenapi} could not be fetched: ${error.message}`);
  }
}
if (!links.includes(`${base}/track.json`)) fail("llms.txt has no link to /track.json");
const track = await get(`${base}/track.json`);
if (track.status !== 200) fail(`track.json answered ${track.status}`);
try {
  const data = JSON.parse(track.body);
  const levels = data.acts.flatMap((act) => act.levels);
  if (data.progress_version !== 1 || levels.length !== 10) fail("track.json lacks progress version 1 or ten levels");
  for (const level of levels) {
    if (!level.id || level.url !== `${base}/tour/${level.id}`) fail(`track.json has an invalid level URL: ${level.id}`);
  }
} catch {
  fail("track.json is not a valid track");
}
const full = await get(`${base}/llms-full.txt`);
if (full.status !== 200) fail(`llms-full.txt answered ${full.status}`);
for (const url of urls.slice(1)) {
  if (!full.body.includes(`Source: ${url}`)) fail(`llms-full.txt lacks the chapter ${url}`);
}

const notFound = await get(`${base}/no-such-page`, "text/markdown");
if (notFound.status !== 404) fail(`unknown page answered ${notFound.status}, expected 404`);

if (failures.length) {
  console.error(`agent smoke failed (${failures.length}):`);
  for (const f of failures) console.error(`  ${f}`);
  process.exit(1);
}
console.log(`agent smoke ok: ${pages} pages, ${resolvedLinks} local llms.txt links, track, twins and published OpenAPI verified`);
