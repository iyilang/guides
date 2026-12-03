// Verify request header casing through the local development proxy.
import assert from "node:assert/strict";
import { request } from "node:http";

const base = new URL(process.argv[2] || "");
if (base.protocol !== "http:" || !["127.0.0.1", "localhost", "[::1]"].includes(base.hostname)) {
  throw new Error("usage: node ci/proxy-header.mjs LOOPBACK_GUIDES_URL");
}
const body = JSON.stringify({ source: 'puts "hello"\n' });
for (const name of ["content-type", "CoNtEnT-TyPe"]) {
  const response = await new Promise((resolve, reject) => {
    const req = request(new URL("/api/v1/run", base), {
      method: "POST", agent: false,
      headers: ["Host", base.host, name, "application/json", "content-length", String(Buffer.byteLength(body))],
    }, (res) => {
      const chunks = [];
      res.on("data", (chunk) => chunks.push(chunk));
      res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString("utf8") }));
      res.on("error", reject);
    });
    req.on("error", reject); req.end(body);
  });
  assert.equal(response.status, 200, `${name}: proxy did not forward the content type`);
  assert.match(response.headers["content-type"] || "", /^application\/json(?:;|$)/i, `${name}: proxy returned the wrong media type`);
  const result = JSON.parse(response.body);
  assert.equal(result.phase, "run", `${name}: fake front did not execute its test program`);
  assert.equal(result.stdout, "hello\n", `${name}: wrong fake-front output`);
}
console.log("proxy headers ok: lowercase and mixed-case Content-Type requests");
