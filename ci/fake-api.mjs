// CI fake for the browser smoke. It never executes source, reads recordings,
// or contacts another service. The /__fake controls exist only on this port.
import { createServer } from "node:http";

const port = Number(process.env.FAKE_API_PORT || 8096);
const alphabet = "abcdefghijklmnopqrstuvwxyz234567";
const maxBytes = 65_536;
const problemStatuses = {
  "invalid-request": 400, blocked: 403, "not-found": 404,
  "method-not-allowed": 405, "source-too-large": 413, "stdin-too-large": 413,
  "unsupported-media-type": 415, "unsupported-version": 422,
  "rate-limited": 429, "concurrent-run": 429, "runner-failed": 502,
  busy: 503, "daily-budget-exhausted": 503, "runner-unavailable": 503,
  "guides-unavailable": 503, "runner-timeout": 504, internal: 500,
};
const scriptedKinds = new Set(["pass", "wrong", "compile", "timeout", "truncated", "markup", "problem"]);
let queue = [];
let log = [];
let records = new Map();
let sequence = 0;
let active = 0;

function idFor(n) {
  let value = n;
  let encoded = "";
  do {
    encoded = alphabet[value % 32] + encoded;
    value = Math.floor(value / 32);
  } while (value);
  return `r_${encoded.padStart(26, "a")}`;
}

function json(res, status, body, problem = false, headers = {}) {
  res.writeHead(status, {
    "Content-Type": problem ? "application/problem+json" : "application/json",
    "Cache-Control": "no-store",
    ...headers,
  });
  res.end(JSON.stringify(body));
}

function problem(res, code, retryAfter, script = {}) {
  const status = problemStatuses[code] || 500;
  const body = {
    type: `http://fake.invalid/problems/${code}`,
    title: typeof script.title === "string" ? script.title : `Fake API: ${code}`,
    status,
    detail: typeof script.detail === "string" ? script.detail : `This ${code} response is scripted by the local browser test.`,
  };
  if (retryAfter != null) body.retry_after = retryAfter;
  json(res, status, body, true, retryAfter == null ? {} : { "Retry-After": String(retryAfter) });
}

async function readJSON(req) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 2 * 1024 * 1024) throw new Error("request body too large");
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

function diagnostic(explain) {
  const d = {
    file: "main.iyi", line: 1, column: 1, size: 1,
    message: "Fake compiler: unexpected name", spec: ["III.13"],
  };
  if (explain) {
    d.spec_sections = [{ id: "III.13", title: "Names", excerpt: "Fake spec excerpt", url: "https://example.invalid/spec#III.13" }];
    d.suggested_edit = { line: 1, column: 1, size: 1, replacement: "p" };
    d.fixed_source = 'puts "fixed by fake"\n';
    d.guides = [];
  }
  return d;
}

function answer(mode, input, script) {
  const kind = script.kind || "default";
  let stdout = `fake api: ${mode}\n`;
  let phase = mode === "run" ? "run" : "compile";
  let exitCode = 0;
  let timedOut = false;
  let truncated = false;
  let diagnostics = null;
  if (kind === "pass") stdout = input.expect?.stdout ?? "fake api: pass\n";
  if (kind === "wrong") stdout = "fake wrong output\n";
  if (kind === "markup") stdout = '<img src=x onerror="window.__fake_xss=1"><script>window.__fake_xss=2</script>\n';
  if (kind === "compile") {
    phase = "compile";
    exitCode = 1;
    stdout = "";
    diagnostics = [diagnostic(mode === "explain")];
    if (typeof script.message === "string") diagnostics[0].message = script.message;
  }
  if (kind === "timeout") { timedOut = true; exitCode = null; }
  if (kind === "truncated") truncated = true;
  if (kind === "pass" && input.expect?.exit_code != null) exitCode = input.expect.exit_code;
  const expected = mode === "run" && input.expect && typeof input.expect === "object" ? input.expect : null;
  const stdoutMatches = expected ? expected.stdout == null || stdout === expected.stdout : false;
  const exitMatches = expected ? expected.exit_code == null || exitCode === expected.exit_code : false;
  const result = {
    id: idFor(++sequence),
    version: "0.22.0",
    mode,
    phase,
    exit_code: exitCode,
    signal: timedOut ? 9 : null,
    timed_out: timedOut,
    stdout,
    stderr: kind === "compile" ? "Fake compiler error\n" : "",
    stdout_truncated: truncated,
    stderr_truncated: false,
    diagnostics,
    formatted: mode === "format" ? input.source : null,
    check: expected ? { passed: phase === "run" && !timedOut && !truncated && stdoutMatches && exitMatches, stdout_matches: stdoutMatches, exit_code_matches: exitMatches } : null,
    duration_ms: { compile: 1, run: phase === "run" ? 1 : null, total: 2 },
    cached: false,
    ran_at: new Date().toISOString(),
    limits: { wall_ms: 10_000, output_bytes: maxBytes },
  };
  if (mode === "explain") result.clean = !diagnostics;
  return result;
}

const server = createServer(async (req, res) => {
  const path = new URL(req.url, "http://localhost").pathname;
  try {
    if (path === "/openapi.json" && req.method === "GET") {
      return json(res, 200, { openapi: "3.1.0", info: { title: "CI fake OpenAPI", version: "0.0.0" }, paths: {} });
    }
    if (path === "/__fake/log" && req.method === "GET") return json(res, 200, { requests: log, active });
    if (path === "/__fake/reset" && req.method === "POST") {
      if (active) return json(res, 409, { error: "a request is still active" });
      queue = []; log = []; records = new Map(); sequence = 0;
      return json(res, 200, { reset: true });
    }
    if (path === "/__fake/next" && req.method === "POST") {
      const script = await readJSON(req);
      if (!scriptedKinds.has(script.kind) || (script.kind === "problem" && !problemStatuses[script.code]) ||
          (script.delay_ms != null && (!Number.isInteger(script.delay_ms) || script.delay_ms < 0 || script.delay_ms > 2_000))) {
        return json(res, 400, { error: "unknown fake response" });
      }
      queue.push(script);
      return json(res, 200, { queued: queue.length });
    }
    if (path.startsWith("/__fake/")) return json(res, 404, { error: "unknown fake control" });

    const apiPath = path.startsWith("/api/ci-prefix/api/v1/") ? path.slice("/api/ci-prefix".length) : path;
    const match = /^\/api\/v1\/(run|check|explain|format)$/.exec(apiPath);
    const id = /^\/api\/v1\/runs\/(r_[a-z2-7]{26})$/.exec(apiPath);
    const entry = { method: req.method, path, started_at: Date.now(), active_on_start: ++active, finished_at: null, status: null, body: null };
    log.push(entry);
    res.once("finish", () => { entry.finished_at = Date.now(); entry.status = res.statusCode; active--; });
    if (!match && !id) return problem(res, "not-found");
    if (id) {
      if (req.method !== "GET") return problem(res, "method-not-allowed");
      const stored = records.get(id[1]);
      if (!stored) return problem(res, "not-found");
      return json(res, 200, { ...stored, check: null, cached: true, duration_ms: { ...stored.duration_ms, total: 0 } });
    }
    if (req.method !== "POST") return problem(res, "method-not-allowed");
    if ((req.headers["content-type"] || "").split(";", 1)[0].trim().toLowerCase() !== "application/json") return problem(res, "unsupported-media-type");
    let input;
    try { input = await readJSON(req); } catch { return problem(res, "invalid-request"); }
    entry.body = input;
    if (!input || typeof input.source !== "string" || (input.stdin != null && typeof input.stdin !== "string")) return problem(res, "invalid-request");
    if (Buffer.byteLength(input.source) > maxBytes) return problem(res, "source-too-large");
    if (Buffer.byteLength(input.stdin || "") > maxBytes) return problem(res, "stdin-too-large");
    if (Object.hasOwn(input, "version") && typeof input.version !== "string") return problem(res, "invalid-request");
    if (input.version != null && input.version !== "0.22.0") return problem(res, "unsupported-version");
    const script = queue.shift() || {};
    if (script.delay_ms) await new Promise((resolve) => setTimeout(resolve, script.delay_ms));
    if (script.kind === "problem") return problem(res, script.code, script.retry_after, script);
    const mode = match[1];
    const result = answer(mode, input, script);
    records.set(result.id, result);
    return json(res, 200, result);
  } catch (error) {
    console.error("fake API error:", error);
    if (!res.headersSent) problem(res, "internal");
    else res.end();
  }
});
server.listen(port, "127.0.0.1", () => console.log(`CI fake API listening at http://127.0.0.1:${port}; no code is executed`));
