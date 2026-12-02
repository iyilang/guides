// Exercise /search against an index large enough to distinguish 8 from 20.
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:net";
import { spawn } from "node:child_process";
import assert from "node:assert/strict";

const binary = process.argv[2];
if (!binary) throw new Error("usage: node ci/search-limit.mjs GUIDES_BINARY");
const dir = await mkdtemp(join(tmpdir(), "guides-search-limit-"));
const probe = createServer();
await new Promise((resolve) => probe.listen(0, "127.0.0.1", resolve));
const port = probe.address().port;
await new Promise((resolve, reject) => probe.close((err) => err ? reject(err) : resolve()));
const base = `http://127.0.0.1:${port}`;
const entries = Array.from({ length: 25 }, (_, n) => ({
  t: `Example ${n}`, g: "Test", u: `/example-${n}`, s: "needle", h: [], x: ""
}));
await writeFile(join(dir, "search.json"), JSON.stringify(entries));
const server = spawn(binary, ["serve", dir, "--port", String(port)], {
  env: { ...process.env, PUBLIC_BASE_URL: base }, stdio: "ignore"
});
try {
  let ready = false;
  for (let i = 0; i < 100; i++) {
    if (server.exitCode !== null) throw new Error(`server exited ${server.exitCode}`);
    try { ready = (await fetch(`${base}/health`)).ok; } catch {}
    if (ready) break;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  assert.ok(ready, "server did not start");
  async function search(suffix) {
    const res = await fetch(`${base}/search?q=needle${suffix}`, { headers: { Accept: "application/json" } });
    return { status: res.status, body: await res.json() };
  }
  const absent = await search("");
  assert.equal(absent.status, 200);
  assert.equal(absent.body.results.length, 8, "absent limit defaults to 8");
  const twenty = await search("&limit=20");
  assert.equal(twenty.status, 200);
  assert.equal(twenty.body.results.length, 20, "limit=20 returns 20 matching results");
  const one = await search("&limit=1");
  assert.equal(one.status, 200);
  assert.equal(one.body.results.length, 1, "limit=1 returns one result");
  for (const value of ["21", "0", "-1", "abc", "1.5", "", "999999999999999999999999999"]) {
    const invalid = await search(`&limit=${encodeURIComponent(value)}`);
    assert.equal(invalid.status, 400, `limit=${value} is rejected`);
    assert.equal(invalid.body.status, 400);
  }
  console.log("search limit: default 8, limits 1 and 20, invalid limits rejected");
} finally {
  server.kill();
  await new Promise((resolve) => server.exitCode !== null ? resolve() : server.once("exit", resolve));
  await rm(dir, { recursive: true, force: true });
}
