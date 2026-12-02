// Exercise the public search endpoint over HTTP, including hostile query text.
import assert from "node:assert/strict";

const base = process.argv[2];
if (!base) throw new Error("usage: node ci/search-security.mjs BASE_URL");
const query = "needle\n# injected heading\n<script>alert(1)</script>";
const url = `${base}/search?q=${encodeURIComponent(query)}`;
const cases = [
  ["text/markdown", "text/markdown"],
  ["text/html", "text/html"],
  ["application/json", "application/json"],
];
for (const [accept, expectedType] of cases) {
  const response = await fetch(url, { headers: { Accept: accept } });
  const body = await response.text();
  assert.equal(response.status, 200, `${accept}: search failed`);
  assert(response.headers.get("content-type")?.startsWith(expectedType), `${accept}: wrong media type`);
  if (accept === "text/markdown") {
    assert(body.startsWith("# Search results\n"), "Markdown query escaped its heading");
    assert(!body.includes("# injected heading") && !body.includes("<script>"), "Markdown reflects hostile markup");
  } else if (accept === "text/html") {
    assert(!body.includes("<script>alert(1)</script>"), "HTML reflects an executable script");
  } else {
    assert.equal(JSON.parse(body).query, query, "JSON must preserve the query as data");
  }
  assert(response.headers.get("content-security-policy")?.includes("default-src 'none'"), `${accept}: missing CSP`);
  assert.equal(response.headers.get("x-content-type-options"), "nosniff", `${accept}: missing nosniff`);
  assert.equal(response.headers.get("referrer-policy"), "strict-origin-when-cross-origin", `${accept}: missing referrer policy`);
  assert(response.headers.get("cache-control")?.includes("no-store"), `${accept}: search is cacheable`);
  assert.equal(response.headers.get("vary"), "Accept", `${accept}: missing Vary: Accept`);
}
for (const suffix of ["", "?q=needle&limit=0"]) {
  const response = await fetch(`${base}/search${suffix}`, { headers: { Accept: "text/markdown" } });
  assert.equal(response.status, 400, `${suffix}: expected an invalid search`);
  assert(response.headers.get("content-security-policy")?.includes("default-src 'none'"), `${suffix}: error missing CSP`);
  assert.equal(response.headers.get("x-content-type-options"), "nosniff", `${suffix}: error missing nosniff`);
  assert.equal(response.headers.get("vary"), "Accept", `${suffix}: error missing Vary: Accept`);
}
console.log("search security ok: HTML, Markdown, JSON and 2 invalid queries");
