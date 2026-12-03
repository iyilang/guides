// Exercise header casing over actual HTTP/1.1, without a client normalizing it.
import assert from "node:assert/strict";
import { request } from "node:http";

const base = new URL(process.argv[2] || "");
if (!["http:", "https:"].includes(base.protocol)) throw new Error("usage: node ci/header-negotiation.mjs BASE_URL");

async function get(path, name, value) {
  return new Promise((resolve, reject) => {
    const headers = name ? ["Host", base.host, name, value] : ["Host", base.host];
    const req = request(new URL(path, base), { method: "GET", headers, agent: false }, (response) => {
      const chunks = [];
      response.on("data", (chunk) => chunks.push(chunk));
      response.on("end", () => resolve({ status: response.statusCode, headers: response.headers, body: Buffer.concat(chunks).toString("utf8") }));
      response.on("error", reject);
    });
    req.on("error", reject);
    req.end();
  });
}
function type(response, expected, label) {
  assert.equal(response.status, 200, `${label}: status`);
  assert(response.headers["content-type"]?.startsWith(expected), `${label}: got ${response.headers["content-type"]}`);
}
const compare = (actual, expected, label) => {
  assert.equal(actual.status, expected.status, `${label}: status differs`);
  assert.equal(actual.headers["content-type"], expected.headers["content-type"], `${label}: media type differs`);
  assert.equal(actual.body, expected.body, `${label}: body differs`);
};

const twin = await get("/installing.md");
type(twin, "text/markdown", "Markdown twin");
const html = await get("/installing", "Accept", "text/html");
type(html, "text/html", "HTML page");
const defaultPage = await get("/installing");
type(defaultPage, "text/html", "default page");
assert.equal(defaultPage.body, html.body, "default page differs from HTML");

const searchPath = "/search?q=install";
const searchHtml = await get(searchPath, "Accept", "text/html");
type(searchHtml, "text/html", "HTML search");
const defaultSearch = await get(searchPath);
type(defaultSearch, "text/html", "default search");
assert.equal(defaultSearch.body, searchHtml.body, "default search differs from HTML");
const searchMarkdown = await get(searchPath, "Accept", "text/markdown");
type(searchMarkdown, "text/markdown", "canonical Markdown search");
const searchJson = await get(searchPath, "Accept", "application/json");
type(searchJson, "application/json", "canonical JSON search");
const mixedMediaJson = await get(searchPath, "Accept", "Application/JSON");
compare(mixedMediaJson, searchJson, "mixed-case media type JSON search");
const searchPreferences = [
  ["application/json;q=0", searchHtml],
  ["application/json;q=0.000", searchHtml],
  ["application/json;q=0.001", searchJson],
  ["Application/JSON; Q=0, text/markdown;q=0.8", searchMarkdown],
  ["application/json;q=0, text/markdown;q=0, text/html;q=1", searchHtml],
  ["application/json;q=0, text/html;q=0, text/markdown;q=0.8", searchMarkdown],
  ["application/json;q=0.2, text/html;q=0.9", searchHtml],
  ["application/json;q=0.2, text/markdown;q=0.9", searchMarkdown],
  ["application/json;q=0.9, text/markdown;q=0.2", searchJson],
  ["application/json;q=0.7, text/html;q=0.7", searchJson],
  ["text/markdown;q=0.7, text/html;q=0.7", searchMarkdown],
  ["application/json;q=0, application/json;q=0.8", searchJson],
  ["application/json;q=invalid", searchHtml],
  ["application/json;q=0.0001", searchHtml],
  ["application/jsonp", searchHtml],
  ["text/markdown;q=0, text/html;q=0.7", searchHtml],
  ["text/html;q=0, */*;q=1, text/markdown;q=1", searchMarkdown],
  ["application/json;q=0, */*;q=0.7", searchHtml],
];
for (const name of ["Accept", "accept", "AcCePt"]) {
  for (const [accept, expected] of searchPreferences) {
    compare(await get(searchPath, name, accept), expected, `${name}: ${accept}`);
  }
  for (const accept of ["*/*;q=0", "text/html;q=0", "application/json;q=0, text/markdown;q=0, text/html;q=0"]) {
    const refused = await get(searchPath, name, accept);
    assert.equal(refused.status, 406, `${name}: ${accept} should refuse every representation`);
    assert.match(refused.headers.vary || "", /\bAccept\b/i, `${name}: ${accept} missing Vary`);
    assert.equal(refused.headers["cache-control"], "no-store", `${name}: ${accept} must not be cached`);
  }
}
const missingMarkdown = await get("/no-such-guide", "Accept", "text/markdown");
assert.equal(missingMarkdown.status, 404, "missing Markdown status");
assert(missingMarkdown.headers["content-type"]?.startsWith("text/markdown"), "missing page is not Markdown");
const mixedPreference = "text/markdown;q=0.4, text/html;q=0.9";
const expectedPreference = await get("/installing", "Accept", mixedPreference);
type(expectedPreference, "text/html", "HTML q-value preference");
const mixedMediaPage = await get("/installing", "Accept", "Text/Markdown");
type(mixedMediaPage, "text/markdown", "mixed-case media type page");
assert.equal(mixedMediaPage.body, twin.body, "mixed-case media type page differs from Markdown twin");
const defaultWildcard = await get("/installing", "Accept", "*/*");
compare(defaultWildcard, html, "wildcard page");

for (const name of ["accept", "AcCePt"]) {
  const page = await get("/installing", name, "text/markdown");
  type(page, "text/markdown", `${name} page`);
  assert.equal(page.body, twin.body, `${name} page differs from Markdown twin`);
  assert.equal(page.headers["content-location"], "/installing.md", `${name} page missing Content-Location`);
  assert.match(page.headers.vary || "", /\bAccept\b/i, `${name} page missing Vary`);
  compare(await get("/no-such-guide", name, "text/markdown"), missingMarkdown, `${name} missing page`);
  compare(await get("/installing", name, mixedPreference), expectedPreference, `${name} q-value preference`);

  const search = await get(searchPath, name, "text/markdown");
  type(search, "text/markdown", `${name} search`);
  assert(search.body.startsWith("# Search results\n"), `${name} search is not Markdown`);
  assert.match(search.headers.vary || "", /\bAccept\b/i, `${name} search missing Vary`);
  compare(search, searchMarkdown, `${name} Markdown search`);

  const json = await get(searchPath, name, "application/json");
  type(json, "application/json", `${name} JSON search`);
  const data = JSON.parse(json.body);
  assert.equal(data.query, "install", `${name} JSON query`);
  assert(Array.isArray(data.results) && data.results.length > 0, `${name} JSON results`);
  compare(json, searchJson, `${name} JSON search`);
}
const lowerMarkdown = await get(searchPath, "accept", "text/markdown");
const mixedMarkdown = await get(searchPath, "AcCePt", "text/markdown");
assert.equal(lowerMarkdown.body, mixedMarkdown.body, "search Markdown differs by header casing");
const lowerJson = await get(searchPath, "accept", "application/json");
const mixedJson = await get(searchPath, "AcCePt", "application/json");
assert.equal(lowerJson.body, mixedJson.body, "search JSON differs by header casing");
console.log("header negotiation ok: lower and mixed-case page twins, search Markdown/JSON, HTML and defaults");
