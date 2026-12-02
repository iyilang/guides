// guides.iyi.dev mock: learn iyi and play in it, on one site. Hash-routed,
// state in memory, no fetch, no frames, so it works inside a Relic's
// sandboxed frame; localStorage is used when the browser allows it. Every result
// shown is a recording of iyi 0.22.0 (records.json); the mock never pretends
// to run a program it has no recording for.
(function () {
  "use strict";
  const D = JSON.parse(document.getElementById("data").textContent);
  const R = D.records;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
  const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const first = (s) => s.split(". ")[0].replace(/\.$/, "") + ".";
  const nokta = `<span class="dot" aria-hidden="true"></span>`;
  // Trailing whitespace changes nothing a program prints, so it does not
  // change which recording answers.
  const norm = (s) => (s || "").replace(/[ \t]+$/gm, "").replace(/\s+$/, "");

  // ------------------------------------------------------------------ state
  const S = {
    theme: "dark", // dark by default, as on iyi.dev
    ws: null, // the playground's editor state, kept across routes
    tours: {}, // per step editor state
    cache: new Map(), // key -> ran_at
    tokens: D.limits.bucket,
    lastRefill: Date.now(),
    inFlight: false,
    simulate: "",
    navOpen: false,
    lastHash: "",
    consumedShare: "",
    front: { stage: 0, firstSource: null }, // the front door's sequence (spec A)
    prog: null, // progress (spec D), loaded below
    racePlayed: false,
    play: null, // the playground's editor (#/play)
    cells: {}, // chapter cells' editors, by program id
    notice: "", // a link that could not be opened says why, once
  };
  const keyOf = (src, stdin) => norm(src) + "\u0000" + (stdin || "").replace(/\n+$/, "");

  // ------------------------------------------------------------- progress
  // Spec D: localStorage["iyi:try:progress"], wrapped as iyi.dev's
  // playground does: a malformed value reads as empty, and a browser that
  // refuses storage (a Relic's sandboxed frame does) never breaks the page;
  // progress then lasts for the visit.
  const STORE_KEY = "iyi:try:progress";
  const MiB = 1024 * 1024;
  const knownIds = () => new Set([...D.tour.map((l) => l.path), "finale"]);
  const storage = (() => {
    try { const s = window.localStorage; s.setItem("iyi:try:probe", "1"); s.removeItem("iyi:try:probe"); return s; } catch { return null; }
  })();
  const emptyProgress = () => ({ v: 1, levels: {}, exercises: {} });
  function cleanProgress(v) {
    const out = emptyProgress();
    if (!v || typeof v !== "object" || v.v !== 1 || typeof v.levels !== "object" || !v.levels) return out;
    const known = knownIds();
    for (const [id, x] of Object.entries(v.levels)) {
      if (!known.has(id) || !x || typeof x !== "object") continue;
      const l = { passed: x.passed === true, source: typeof x.source === "string" && x.source.length <= 65536 ? x.source : "", attempts: [] };
      if (Array.isArray(x.attempts)) l.attempts = x.attempts.filter((a) => a && typeof a.result === "string" && /^r_[a-z2-7]{26}$/.test(a.result) && Number.isFinite(a.at_ms)).slice(-20).map((a) => ({ result: a.result, at_ms: a.at_ms }));
      if (id === "finale") { if (Array.isArray(x.steps)) l.steps = x.steps.filter((n) => Number.isInteger(n) && n >= 1 && n <= 10); if (typeof x.module === "string" && x.module.length <= 200) l.module = x.module; }
      out.levels[id] = l;
    }
    return out;
  }
  function loadProgress() {
    if (!storage) return emptyProgress();
    try { return cleanProgress(JSON.parse(storage.getItem(STORE_KEY) || "null")); } catch { return emptyProgress(); }
  }
  // At most 1 MiB: sources of passed items go first, passed flags never.
  function boundedProgress(p) {
    let s = JSON.stringify(p);
    for (const l of Object.values(p.levels)) { if (s.length <= MiB) break; if (l.passed && l.source) { l.source = ""; s = JSON.stringify(p); } }
    return s.length <= MiB ? s : null;
  }
  function saveProgress() {
    if (!storage) return;
    try { const s = boundedProgress(S.prog); if (s) storage.setItem(STORE_KEY, s); } catch { /* refused: progress lasts for the visit */ }
  }
  S.prog = loadProgress();
  const byKey = new Map();
  for (const [id, r] of Object.entries(R)) if (!byKey.has(keyOf(r.source, r.stdin))) byKey.set(keyOf(r.source, r.stdin), id);
  const recordFor = (src, stdin) => byKey.get(keyOf(src, stdin)) || null;
  const exBySlug = Object.fromEntries(D.examples.map((e) => [e.slug, e]));

  function newEditor(programId, origin = "recorded") {
    const r = R[programId];
    return { source: r.source, stdin: r.stdin || "", origin, programId, result: origin === "recorded" ? recordedResult(programId) : null, explain: null, problem: null, status: "", showInput: !!r.stdin, showCurl: false, check: null };
  }

  // ----------------------------------------------------------- highlighting
  // A stand-in tokenizer for the mock. The real site paints tokens from the
  // compiler's own lexer (POST /api/v1/highlight), classes k t m s n o c i.
  const KW = new Set(("abstract alias annotation as asm begin break case class def do else elsif end ensure enum extend for fun if in include " +
    "lib macro module next of out pointerof private protected require rescue return select self sizeof struct super then type typeof " +
    "uninitialized union unless until when while with yield import using pub trait impl forall derive").split(" "));
  const LIT = new Set(["true", "false", "nil"]);
  const RULE = new Set(D.ruleWords);
  const span = (c, s) => `<span class="t-${c}">${esc(s)}</span>`;
  function lex(src) {
    let out = "", i = 0;
    const n = src.length;
    let prevSig = "";
    while (i < n) {
      const ch = src[i];
      if (ch === " " || ch === "\t" || ch === "\n" || ch === "\r") { out += ch; i++; continue; }
      if (ch === "#" && src[i + 1] !== "{") {
        let j = src.indexOf("\n", i); if (j < 0) j = n;
        out += span("c", src.slice(i, j)); i = j; continue;
      }
      if (ch === '"') {
        let j = i + 1, buf = '"';
        let acc = "";
        while (j < n && src[j] !== '"') {
          if (src[j] === "\\") { buf += src.slice(j, j + 2); j += 2; continue; }
          if (src[j] === "#" && src[j + 1] === "{") {
            acc += span("s", buf); buf = "";
            let depth = 1, k = j + 2;
            while (k < n && depth) { if (src[k] === "{") depth++; else if (src[k] === "}") depth--; if (depth) k++; }
            acc += span("i", "#{") + lex(src.slice(j + 2, k)) + (k < n ? span("i", "}") : "");
            j = k + 1; continue;
          }
          buf += src[j]; j++;
        }
        buf += j < n ? '"' : "";
        out += acc + span("s", buf); i = j + 1; prevSig = "s"; continue;
      }
      if (ch === "'") {
        const m = /^'(\\.|[^'\\])'/.exec(src.slice(i));
        if (m) { out += span("s", m[0]); i += m[0].length; prevSig = "s"; continue; }
      }
      if (/[0-9]/.test(ch)) {
        const m = /^[0-9][0-9_]*(\.[0-9][0-9_]*)?([eE][+-]?[0-9]+)?(_?[iuf](8|16|32|64|128))?/.exec(src.slice(i));
        out += span("n", m[0]); i += m[0].length; prevSig = "n"; continue;
      }
      if (ch === ":" && /[a-z_]/.test(src[i + 1] || "") && src[i - 1] !== ":" && prevSig !== "id") {
        const m = /^:[a-z_]\w*[?!]?/.exec(src.slice(i));
        out += span("n", m[0]); i += m[0].length; prevSig = "n"; continue;
      }
      if (ch === "@") {
        const m = /^@@?[A-Za-z_]\w*/.exec(src.slice(i));
        if (m) { out += esc(m[0]); i += m[0].length; prevSig = "id"; continue; }
      }
      if (/[A-Za-z_]/.test(ch)) {
        const m = /^[A-Za-z_]\w*[?!]?/.exec(src.slice(i));
        let w = m[0];
        if (/[?!]$/.test(w) && src[i + w.length] === "=" && src[i + w.length + 1] !== "=") w = w.slice(0, -1);
        if (LIT.has(w)) out += span("n", w);
        else if (KW.has(w) && prevSig !== ".") out += `<span class="t-k${RULE.has(w) ? " tok-rule" : ""}">${esc(w)}</span>`;
        else if (/^[A-Z]/.test(w)) out += span("t", w);
        else out += span("m", w);
        i += w.length; prevSig = "id"; continue;
      }
      const m = /^(::|\*\*|<<|>>|<=|>=|==|!=|=>|->|&&|\|\||\+=|-=|\*=|\.\.\.?|[-+*\/%=<>!&|^~?:;,.(){}\[\]])/.exec(src.slice(i));
      if (m) { out += span("o", m[0]); i += m[0].length; prevSig = m[0]; continue; }
      out += esc(ch); i++;
    }
    return out;
  }

  // ------------------------------------------------------------- results
  function recordedResult(id) {
    return { programId: id, mode: "run", kind: "recorded", r: R[id], ran_at: null, cached: false };
  }
  // A run that takes a few milliseconds says so; "0.00 s" would read as nothing.
  function fmtS(ms) { return ms >= 1000 ? (ms / 1000).toFixed(1) + " s" : ms >= 100 ? (ms / 1000).toFixed(2) + " s" : ms + " ms"; }
  function plural(n, w) { return `${n} ${w}${n === 1 ? "" : "s"}`; }
  function errorCount(r) {
    const real = (r.diagnostics || []).filter((x) => !/^instantiating /.test(x.message));
    return Math.max(1, real.length);
  }
  function statusFor(res) {
    if (!res) return "";
    if (res.kind === "notrecorded") return "Not recorded in this mock";
    const r = res.r;
    if (res.mode === "check" || res.mode === "explain") return r.diagnostics ? `Did not compile: ${plural(errorCount(r), "error")}` : res.mode === "check" ? "Checked: no errors" : "Nothing to explain";
    if (res.mode === "format") return res.changed ? "Formatted with iyi tool format" : "Already formatted";
    if (r.phase === "compile" && r.exit_code !== 0) return `Did not compile: ${plural(errorCount(r), "error")}`;
    if (r.timed_out) return `Timed out at ${D.limits.wall_ms / 1000} s`;
    let s = `Ran in ${fmtS(r.duration_ms.total)}, exit ${r.exit_code}`;
    if (r.stdout_truncated || r.stderr_truncated) s += ", output truncated";
    return s;
  }
  function stateWord(ed) {
    if (S.inFlight && ed.running) return "Running";
    const res = ed.result;
    if (ed.problem) return ({ "daily-budget-exhausted": "Budget spent", busy: "Busy", "rate-limited": "Rate limited", "concurrent-run": "Already running", "runner-unavailable": "Runner unavailable", "runner-failed": "Runner failed" })[ed.problem.code] || ed.problem.title;
    if (!res) return ed.origin === "shared" ? "Shared, not run" : ed.origin === "recorded" ? "Not run yet" : "Edited";
    if (res.kind === "notrecorded") return "Edited";
    if (res.kind === "recorded") return "Recorded";
    if (res.mode === "run") {
      if (res.r.phase === "compile" && res.r.exit_code !== 0) return "Did not compile";
      if (res.r.timed_out) return "Timed out";
      if (res.r.stdout_truncated) return "Output truncated";
      return res.cached ? "Cached" : "Ran just now";
    }
    if (res.mode === "explain") return res.r.diagnostics ? "Did not compile" : "Checked";
    return res.mode === "check" ? "Checked" : "Formatted";
  }

  // ------------------------------------------------------------ the bucket
  function refill() {
    const now = Date.now();
    const back = Math.floor((now - S.lastRefill) / (D.limits.refill_s * 1000));
    if (back > 0) { S.tokens = Math.min(D.limits.bucket, S.tokens + back); S.lastRefill += back * D.limits.refill_s * 1000; }
    if (S.tokens === D.limits.bucket) S.lastRefill = now;
  }
  function untilNextToken() { return Math.max(1, Math.ceil((S.lastRefill + D.limits.refill_s * 1000 - Date.now()) / 1000)); }
  function untilMidnight() {
    const now = new Date();
    const m = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
    return Math.ceil((m - now.getTime()) / 1000);
  }
  function problem(code, retry) {
    const p = D.problems.find((x) => x.code === code);
    return { ...p, retry_after: retry ?? null, at: Date.now() };
  }

  // ---------------------------------------------------------------- run
  async function act(ed, mode, opts = {}) {
    const root = opts.root;
    if (S.inFlight) {
      ed.problem = problem("concurrent-run", 1);
      ed.result = null; paint(root, ed, { announce: true }); return;
    }
    ed.problem = null;
    if (S.simulate) {
      const sim = D.simulate.find((x) => x.id === S.simulate);
      ed.problem = problem(sim.id, sim.retry === "midnight" ? untilMidnight() : sim.retry);
      ed.result = null; paint(root, ed, { announce: true }); return;
    }
    refill();
    if (S.tokens <= 0) {
      ed.problem = problem("rate-limited", untilNextToken());
      ed.result = null; paint(root, ed, { announce: true }); return;
    }
    S.tokens--;
    paintBucket();
    const id = recordFor(ed.source, ed.stdin);
    if (!id) {
      ed.result = { kind: "notrecorded", mode };
      ed.explain = null;
      paint(root, ed, { announce: true });
      return;
    }
    const r = R[id];
    if (mode === "format") {
      const changed = r.formatted != null && r.formatted !== r.source;
      if (changed) { ed.source = r.formatted; ed.origin = "edited"; }
      ed.result = { kind: "live", mode, r, changed, programId: id };
      paint(root, ed, { announce: true, rebuildEditor: changed });
      return;
    }
    if (mode === "check") {
      ed.result = { kind: "live", mode, r, programId: id };
      paint(root, ed, { announce: true });
      return;
    }
    // run and explain go to the runner (explain checks; run compiles and runs).
    const key = mode + "\u0000" + keyOf(ed.source, ed.stdin);
    const hit = S.cache.get(key);
    if (hit && mode === "run" && !opts.fresh) {
      ed.result = { kind: "live", mode, r, programId: id, cached: true, ran_at: hit };
      if (opts.expect) ed.check = checkOf(r, opts.expect);
      paint(root, ed, { announce: true });
      return;
    }
    S.inFlight = true; ed.running = true;
    const t0 = Date.now();
    const wait = mode === "explain" ? Math.max(120, r.duration_ms.compile) : Math.max(300, r.duration_ms.total);
    paint(root, ed, { running: true });
    const tick = setInterval(() => paintRunning(root, ed, Date.now() - t0), 500);
    await new Promise((res) => setTimeout(res, wait));
    clearInterval(tick);
    S.inFlight = false; ed.running = false;
    const ran_at = new Date().toISOString().replace(/\.\d+Z$/, "Z");
    if (mode === "run") S.cache.set(key, ran_at);
    ed.result = { kind: "live", mode, r, programId: id, cached: false, ran_at };
    if (mode === "explain") ed.explain = explainOf(id);
    if (opts.expect) ed.check = checkOf(r, opts.expect);
    paint(root, ed, { announce: true });
    if (mode === "explain") { const h = $(".explain h3", root); if (h) h.focus(); }
  }

  function checkOf(r, expect) {
    if (r.phase !== "run") return { passed: false, stdout_matches: false, exit_code_matches: null, firstDiff: null };
    const ok = r.stdout === expect.stdout;
    let firstDiff = null;
    if (!ok) {
      const a = r.stdout.split("\n"), b = expect.stdout.split("\n");
      for (let i = 0; i < Math.max(a.length, b.length); i++) if (a[i] !== b[i]) { firstDiff = { line: i + 1, got: a[i] ?? "(nothing)", want: b[i] ?? "(nothing)" }; break; }
    }
    return { passed: ok, stdout_matches: ok, exit_code_matches: null, firstDiff };
  }

  function explainOf(id) {
    const r = R[id];
    if (!r.diagnostics) return { clean: true, diagnostics: [] };
    return {
      clean: false,
      diagnostics: r.diagnostics.map((d) => ({
        ...d,
        spec_sections: (d.spec || []).map((s) => D.spec[s]).filter(Boolean),
        fixed_source: d.suggested_edit && R[id + ".fixed"] ? R[id + ".fixed"].source : null,
        guides: [],
      })),
    };
  }

  // -------------------------------------------------------------- editor
  // One card, as iyi.dev's playground draws it: the source head, the bar of
  // actions, then the editor beside its output.
  const RUN_ICON = `<svg viewBox="0 0 10 10" aria-hidden="true" focusable="false"><path d="M1 0l9 5-9 5z"/></svg>`;
  function tourTools(ed, run, ghost) {
    return run("Run") + ghost("check", "Check") + ghost("explain", "Explain") +
      ghost("solution", "Show me", ` aria-pressed="${!!ed.solutionOpen}"`) + ghost("hint", "Hint", ` aria-expanded="${!!ed.hintShown}"`) +
      ghost("reset", "Start over") + ghost("share", "Share");
  }
  function editorHTML(ed, idp, { path = "main.iyi", toolbar = "full", tour = false, front = false } = {}) {
    const lines = ed.source.split("\n");
    // The chord is shown, not named: Run's accessible name is "Run", and
    // aria-keyshortcuts carries the keys (spec A's zero-reading check).
    const run = (label) => `<button type="button" class="button run${ed.demoteRun ? " button--ghost" : ""}" data-act="run" aria-keyshortcuts="Control+Enter Meta+Enter">${RUN_ICON}${label} <span class="chord" aria-hidden="true">Ctrl + Enter</span></button>`;
    const ghost = (act, label, extra = "") => `<button type="button" class="button button--ghost" data-act="${act}"${extra}>${label}</button>`;
    // Run, Check, Explain and Show me are on every editor. Show me never
    // replaces what you wrote: on a level it opens the recorded solution in
    // a second tab, in a chapter it shows what the program printed when it
    // was recorded, and in the playground it loads an example.
    const tools = toolbar === "full"
      ? run("Run") + ghost("check", "Check") + ghost("explain", "Explain") + ghost("showme", "Show me an example") + ghost("format", "Format") + ghost("share", "Share") +
        ghost("input", "Input", ` aria-expanded="${ed.showInput}" aria-controls="${idp}-stdin-wrap"`)
      : toolbar === "cell"
        ? run("Run") + ghost("check", "Check") + ghost("explain", "Explain") + ghost("restore", "Show me") + ghost("share", "Share")
        : tourTools(ed, run, ghost);
    return `
    <div class="pg-card ed-sheet" data-ed="${idp}">
      <div class="source-head">
        <span class="path"><span id="${idp}-cap">${esc(path)}</span>${front ? "" : ` · iyi ${esc(D.version)}`} · <span class="state" data-slot="state">${esc(stateWord(ed))}</span></span>
        ${front ? "" : `<a href="#/about">runs on our server, in a sandbox</a>`}
      </div>
      <div class="bar"><div class="bar-actions toolbar" role="toolbar" aria-label="Program" aria-controls="${idp}-ta">${tools}</div></div>
      <div class="panes">
        <div class="pane-listing">
          <div class="ed-scroll">
            <div class="ed" style="--lines:${lines.length}">
              <div class="gutter" aria-hidden="true" data-slot="gutter"></div>
              <div class="ed-body">
                <pre class="ed-hl" aria-hidden="true" data-slot="hl"></pre>
                <pre class="ed-marks" aria-hidden="true" data-slot="marks"></pre>
                <textarea id="${idp}-ta" class="ed-ta"${ed.placeholder ? ` placeholder="${esc(ed.placeholder)}"` : ""} aria-labelledby="${idp}-cap" aria-describedby="${idp}-keys" spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off" wrap="off" aria-keyshortcuts="Control+Enter Meta+Enter Control+BracketRight Control+BracketLeft Escape"></textarea>
              </div>
            </div>
          </div>
          ${toolbar === "full" ? `<div class="stdin-wrap" id="${idp}-stdin-wrap" ${ed.showInput ? "" : "hidden"}>
            <label for="${idp}-stdin">input, read by STDIN.gets</label>
            <textarea id="${idp}-stdin" class="stdin" rows="3" spellcheck="false" wrap="off">${esc(ed.stdin)}</textarea>
          </div>` : ""}
        </div>
        <section class="pane-output out" aria-labelledby="${idp}-out-h" data-out="${idp}">
          <div class="out-head"><h2 id="${idp}-out-h">output</h2><p class="status" role="status" aria-live="polite" data-slot="status"></p></div>
          <div class="out-body" data-slot="body"></div>
          ${tour ? `<div data-slot="check"></div>` : ""}
          <div data-slot="explain"></div>
        </section>
      </div>
    </div>
    <p class="small keys" id="${idp}-keys">${front ? `Your program runs <a href="#/about">on our server, in a sandbox</a>. ` : ""}Ctrl or Cmd with Enter runs. Ctrl ] indents, Ctrl [ outdents. Tab leaves the editor; Escape goes to the buttons. <button type="button" class="linkish" data-act="keymap">All keys</button></p>`;
  }

  function streamHTML(label, text, truncated, idp, which) {
    const empty = !text;
    return `<div class="stream ${which}">
      <h3 id="${idp}-${which}">${label}${truncated ? ` <span class="flag">truncated at ${D.limits.output_bytes.toLocaleString("en")} bytes</span>` : ""}</h3>
      ${empty ? `<p class="none">Nothing on ${label.toLowerCase()}.</p>` : `<pre tabindex="0" aria-labelledby="${idp}-${which}">${esc(text)}${truncated ? `<span class="cut">\n[the runner stopped reading here]</span>` : ""}</pre>`}
    </div>`;
  }

  function diagList(r, idp) {
    if (!r.diagnostics) return "";
    return `<div class="diags"><h3 id="${idp}-dg">Diagnostics</h3><ol aria-labelledby="${idp}-dg">` + r.diagnostics.map((d) => {
      const [line1, ...rest] = d.message.split("\n");
      return `<li>${nokta}<div><p class="msg">${esc(line1)}</p>${rest.join("\n").trim() ? `<pre class="more" tabindex="0">${esc(rest.join("\n").trim())}</pre>` : ""}
        <button type="button" class="loc" data-act="goto" data-line="${d.line}" data-col="${d.column}">main.iyi:${d.line}:${d.column}</button>
        ${(d.spec || []).length ? `<span class="spec-ref">SPEC ${d.spec.map(esc).join(", ")}</span>` : ""}</div></li>`;
    }).join("") + `</ol></div>`;
  }

  // When the run cannot happen, a program the page has a recording for shows
  // that recording, labelled, and never called a run (spec section A).
  const FALLBACK = ["busy", "runner-unavailable", "daily-budget-exhausted", "rate-limited"];
  function fallbackHTML(ed, idp) {
    if (!FALLBACK.includes(ed.problem.code)) return "";
    const id = recordFor(ed.source, ed.stdin);
    if (!id) return "";
    const r = R[id];
    return `<div class="fallback"><p class="fallback-h">Recorded with iyi ${esc(D.version)}, not a run</p>
      ${r.phase === "run" ? streamHTML("Stdout", r.stdout, r.stdout_truncated, idp + "-fb", "stdout") + (r.stderr ? streamHTML("Stderr", r.stderr, r.stderr_truncated, idp + "-fb", "stderr") : "") : `<pre tabindex="0" class="rec">${esc(r.stderr)}</pre>`}</div>`;
  }
  function bodyHTML(ed, idp) {
    if (ed.problem) {
      const p = ed.problem;
      const retry = p.retry_after != null ? (p.code === "daily-budget-exhausted"
        ? `<p class="retry">Retry-After: ${p.retry_after} seconds. Runs come back at 00:00 UTC.</p>`
        : `<p class="retry">Retry-After: ${p.retry_after} ${p.retry_after === 1 ? "second" : "seconds"}. <span data-slot="countdown"></span></p>`) : "";
      return `<div class="problem" data-code="${p.code}">
        <p class="p-code"><span class="p-status">${p.status}</span> <a href="#/problems/${p.code}">${p.code}</a></p>
        <h3>${esc(p.title)}</h3>
        <p>${esc(p.meaning)}</p>${retry}
        <p class="p-fix">${esc(p.fix)}</p>
        ${p.code === "rate-limited" ? `<p class="bucket-note">Runs in hand: <span data-slot="tokens"></span> of ${D.limits.bucket}.</p>` : ""}
        <details class="raw"><summary>The answer as JSON</summary><pre tabindex="0">${esc(JSON.stringify({ type: `${D.base}/problems/${p.code}`, title: p.title, status: p.status, detail: p.meaning, ...(p.retry_after != null ? { retry_after: p.retry_after } : {}) }, null, 2))}</pre></details>
      </div>${fallbackHTML(ed, idp)}`;
    }
    const res = ed.result;
    if (!res) {
      if (ed.origin === "shared") return `<p class="quiet">Loaded from a shared link. Nothing has run: read it, then press Run.</p>`;
      if (ed.origin === "recorded") return `<p class="quiet">Not run yet. Press Run, or Ctrl Enter in the editor.</p>`;
      return `<p class="quiet">Edited since the last run. Press Run, or Ctrl Enter in the editor.</p>`;
    }
    if (res.kind === "notrecorded") {
      return `<div class="notrec"><h3>Not recorded in this mock</h3>
        <p>The real page sends this program to the runner and shows what it prints. This mock only holds programs it recorded from iyi ${esc(D.version)}: the examples, the tour steps and their fixes.</p>
        <p>The request it would send:</p><pre tabindex="0" class="curl">${esc(curlFor(ed, res.mode))}</pre>
        <p><button type="button" data-act="restore">Put back the last recorded program</button></p></div>`;
    }
    const r = res.r;
    if (res.mode === "format") {
      return `<p class="quiet">${res.changed ? "The editor now holds the formatted program. Run it to see it still prints the same." : "iyi tool format had nothing to change."}</p>`;
    }
    const meta = [];
    if (res.mode === "check" || res.mode === "explain") {
      meta.push(["Mode", res.mode], ["Exit", r.check_exit]);
    } else {
      meta.push(["Phase", r.phase], ["Exit", r.exit_code == null ? "none" : r.exit_code]);
      if (r.signal) meta.push(["Signal", r.signal]);
      meta.push(["Compile", fmtS(r.duration_ms.compile)]);
      if (r.phase === "run") meta.push(["Run", fmtS(r.duration_ms.run)]);
    }
    let provenance;
    if (res.kind === "recorded") provenance = `Recorded with ${esc(D.compiler)}`;
    else if (res.cached) provenance = `Cached: this exact program ran at ${esc(res.ran_at)}. <button type="button" class="linkish" data-act="fresh">Run it fresh</button>`;
    else provenance = res.mode === "run" ? `Ran just now, at ${esc(res.ran_at)}` : res.mode === "explain" ? "Checked and explained just now. Explain never runs the program." : "Checked just now. Check never runs the program.";
    const showStreams = res.mode === "run";
    return `<dl class="meta">${meta.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl>
      <p class="prov">${provenance}</p>
      ${showStreams && r.timed_out ? `<p class="limit-note">The runner killed the program when the ${D.limits.wall_ms / 1000} second wall clock ran out. Everything it printed before then is below.</p>` : ""}
      ${showStreams && r.stdout_truncated ? `<p class="limit-note">The program printed more than ${D.limits.output_bytes.toLocaleString("en")} bytes. The runner kept the first ${D.limits.output_bytes.toLocaleString("en")} and stopped the program.</p>` : ""}
      ${showStreams ? streamHTML("Stdout", r.stdout, r.stdout_truncated, idp, "stdout") : ""}
      ${showStreams && (r.stderr || r.phase === "run") ? streamHTML("Stderr", r.stderr, r.stderr_truncated, idp, "stderr") : ""}
      ${ed.explain ? "" : diagList(r, idp)}
      ${res.mode !== "run" && !r.diagnostics ? `<p class="quiet">The type check found nothing to say.</p>` : ""}`;
  }

  function explainHTML(ed) {
    const x = ed.explain;
    if (!x) return "";
    if (x.clean) return `<div class="explain"><h3 tabindex="-1">Explained</h3><p>The compiler has nothing to correct in this program.</p></div>`;
    return `<div class="explain"><h3 tabindex="-1">Explained</h3>` + x.diagnostics.map((d, i) => {
      const [line1, ...rest] = d.message.split("\n");
      const ctx = /^instantiating /.test(line1);
      const src = ed.source.split("\n");
      const line = src[d.line - 1] ?? "";
      let fix = "";
      if (d.suggested_edit) {
        const e = d.suggested_edit;
        const after = (line.slice(0, e.column - 1) + e.replacement + line.slice(e.column - 1 + e.size)).split("\n");
        fix = `<div class="fix"><p class="fix-h">The compiler suggests</p>
          <pre class="diff" tabindex="0" aria-label="Suggested edit at line ${d.line}"><span class="del">- ${esc(line)}</span>\n${after.map((l) => `<span class="add">+ ${esc(l)}</span>`).join("\n")}</pre>
          ${d.fixed_source ? `<button type="button" class="b-apply" data-act="apply" data-i="${i}">Apply the fix</button>` : ""}</div>`;
      }
      const specs = d.spec_sections.length
        ? d.spec_sections.map((s) => `<div class="spec"><p class="spec-h">SPEC ${esc(s.id)}, ${esc(s.title)}</p><blockquote>${esc(s.excerpt)}</blockquote><a href="${esc(s.url)}">Read ${esc(s.id)} in SPEC.md at v${esc(D.version)}</a></div>`).join("")
        : ctx ? "" : `<p class="spec-none">The compiler cites no SPEC section for this one.</p>`;
      const guides = d.spec_sections.length ? `<p class="spec-none">No guide chapter lists ${esc(d.spec_sections.map((s) => s.id).join(", "))} yet.</p>` : "";
      return `<article class="ex-item${ctx ? " ctx" : ""}">
        <p class="where"><button type="button" class="loc" data-act="goto" data-line="${d.line}" data-col="${d.column}">main.iyi:${d.line}:${d.column}</button>${ctx ? " the call that led here" : ""}</p>
        <p class="msg">${esc(line1)}</p>${rest.join("\n").trim() ? `<pre class="more" tabindex="0">${esc(rest.join("\n").trim())}</pre>` : ""}
        ${fix}${specs}${guides}</article>`;
    }).join("") + `</div>`;
  }

  function checkHTML(ed, step) {
    const c = ed.check;
    if (!c) return `<p class="goal-wait">The check runs when you press Run.</p>`;
    if (c.passed) return `<div class="verdict pass">${nokta}<div><p class="v-h">Passed</p><p>The output matches the goal exactly.</p>${step.next === "finale" ? `<p><a href="#/tour/finale">On to the finale</a></p>` : step.next ? `<p><a href="#/tour/${step.next}">Next level</a></p>` : `<p><a href="#/tour">Back to the track</a></p>`}</div></div>`;
    if (!c.firstDiff) return `<div class="verdict"><div><p class="v-h">Not yet</p><p>The program has to compile and run before the output can match.</p></div></div>`;
    return `<div class="verdict"><div><p class="v-h">Not yet</p><p>Line ${c.firstDiff.line} of the output differs.</p>
      <dl class="cmp"><div><dt>Wanted</dt><dd><code>${esc(c.firstDiff.want)}</code></dd></div><div><dt>Got</dt><dd><code>${esc(c.firstDiff.got)}</code></dd></div></dl></div></div>`;
  }

  // Paint everything that depends on the editor state.
  function paint(root, ed, o = {}) {
    if (!root) return;
    const idp = root.dataset.idp;
    const sheet = $(".ed-sheet", root);
    const ta = $(".ed-ta", root);
    if (o.rebuildEditor && ta.value !== ed.source) ta.value = ed.source;
    paintEditor(root, ed);
    $("[data-slot=state]", sheet).textContent = o.running ? "Running" : stateWord(ed);
    const out = $(".out", root);
    const status = $("[data-slot=status]", out);
    const body = $("[data-slot=body]", out);
    if (o.running) {
      body.innerHTML = `<p class="running">Running...</p>`;
      status.textContent = "Running";
    } else {
      body.innerHTML = bodyHTML(ed, idp);
      const p = ed.problem;
      status.textContent = p ? (p.code === "daily-budget-exhausted" ? "Budget spent. Runs come back at 00:00 UTC."
        : `${p.title}. ${p.retry_after != null ? `Try again in ${p.retry_after} ${p.retry_after === 1 ? "second" : "seconds"}.` : ""}`) : statusFor(ed.result);
    }
    $("[data-slot=explain]", out).innerHTML = o.running ? "" : explainHTML(ed);
    const ck = $("[data-slot=check]", out);
    if (ck && root.step) ck.innerHTML = checkHTML(ed, root.step);
    paintBucket();
    startCountdown(root, ed);
    if (root.onPaint) root.onPaint();
  }
  function paintRunning(root, ed, ms) {
    const p = $(".running", root);
    if (!p || reduced()) return;
    p.textContent = ms > 2000 ? `Running... ${Math.floor(ms / 1000)} s. After a quiet spell the first run also starts the sandbox.` : "Running...";
  }
  let cdTimer = null;
  function startCountdown(root, ed) {
    clearInterval(cdTimer);
    const slot = $("[data-slot=countdown]", root);
    if (!slot || !ed.problem || ed.problem.retry_after == null) return;
    const end = ed.problem.at + ed.problem.retry_after * 1000;
    const tick = () => {
      const left = Math.ceil((end - Date.now()) / 1000);
      slot.textContent = left > 0 ? `About ${left} s left.` : "You can run again now.";
      if (left <= 0) clearInterval(cdTimer);
    };
    tick();
    cdTimer = setInterval(tick, 1000);
  }
  function paintBucket() {
    refill();
    for (const el of $$("[data-slot=tokens]")) el.textContent = String(S.tokens);
  }

  function paintEditor(root, ed) {
    const hl = $("[data-slot=hl]", root);
    const marks = $("[data-slot=marks]", root);
    const gutter = $("[data-slot=gutter]", root);
    const src = ed.source;
    const lines = src.split("\n");
    hl.innerHTML = lex(src) + "\n";
    // The red marks sit on the same grid as the text, in their own layer.
    const res = ed.result;
    const r = res && res.r && res.mode !== "format" && res.kind !== "notrecorded" && recordFor(ed.source, ed.stdin) === res.programId ? res.r : null;
    const diags = r && r.diagnostics ? r.diagnostics.filter((d) => !/^instantiating /.test(d.message)) : [];
    const byLine = {};
    for (const d of diags) (byLine[d.line] ||= []).push(d);
    marks.innerHTML = lines.map((l, i) => {
      const ds = byLine[i + 1];
      if (!ds) return esc(l);
      const d = ds[0];
      let size = d.size;
      if (!size) { const m = /^[\w"'@:.]+/.exec(l.slice(d.column - 1)); size = m ? m[0].length : 1; }
      const a = d.column - 1, b = Math.min(l.length, a + size);
      return esc(l.slice(0, a)) + `<span class="mk">${esc(l.slice(a, b) || " ")}</span>` + esc(l.slice(b));
    }).join("\n") + "\n";
    gutter.innerHTML = lines.map((_, i) => byLine[i + 1] ? `<span class="g-err">${nokta}<span class="visually-hidden">error on line </span>${i + 1}</span>` : `<span>${i + 1}</span>`).join("");
    const longest = lines.reduce((m, l) => Math.max(m, l.length), 0);
    $(".ed", root).style.setProperty("--lines", lines.length);
    $(".ed", root).style.setProperty("--cols", longest + 2);
  }

  function mountEditor(root, ed, opts = {}) {
    const ta = $(".ed-ta", root);
    ta.value = ed.source;
    paint(root, ed);
    const stdin = $(".stdin", root);
    ta.addEventListener("input", () => {
      ed.source = ta.value; ed.origin = "edited"; ed.result = null; ed.explain = null; ed.problem = null; ed.check = null;
      paintEditor(root, ed);
      $("[data-slot=state]", root).textContent = "Edited";
      $("[data-slot=body]", root).innerHTML = bodyHTML(ed, root.dataset.idp);
      $("[data-slot=explain]", root).innerHTML = "";
      const ck = $("[data-slot=check]", root); if (ck && root.step) ck.innerHTML = checkHTML(ed, root.step);
      if (root.onPaint) root.onPaint();
    });
    if (stdin) stdin.addEventListener("input", () => { ed.stdin = stdin.value; ed.result = null; $("[data-slot=state]", root).textContent = "Edited"; if (root.onPaint) root.onPaint(); });
    ta.addEventListener("keydown", (e) => {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key === "Enter") { e.preventDefault(); opts.run(); return; }
      if (e.key === "Escape") { e.preventDefault(); $(".bar button", root).focus(); return; }
      if (e.ctrlKey && (e.key === "]" || e.key === "[")) { e.preventDefault(); indent(ta, e.key === "]"); return; }
      if (e.key === "Enter" && !mod && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        const before = ta.value.slice(0, ta.selectionStart);
        const line = before.slice(before.lastIndexOf("\n") + 1);
        insert(ta, "\n" + /^\s*/.exec(line)[0]);
      }
    });
    root.addEventListener("click", (e) => {
      const b = e.target.closest("button[data-act]");
      if (!b || !root.contains(b)) return;
      const a = b.dataset.act;
      if (a === "run") opts.run();
      else if (a === "fresh") act(ed, "run", { root, fresh: true, expect: opts.expect });
      else if (a === "check") act(ed, "check", { root });
      else if (a === "format") act(ed, "format", { root });
      else if (a === "explain") { if (opts.explain) opts.explain(); else act(ed, "explain", { root }); }
      else if (a === "share") share(ed, opts.sharePath || "/");
      else if (a === "keymap") openDialog("keymap");
      else if (a === "input") {
        ed.showInput = !ed.showInput;
        b.setAttribute("aria-expanded", String(ed.showInput));
        $(".stdin-wrap", root).hidden = !ed.showInput;
        if (ed.showInput) $(".stdin", root).focus();
      } else if (a === "goto") gotoLoc(ta, +b.dataset.line, +b.dataset.col);
      else if (a === "apply") {
        const d = ed.explain.diagnostics[+b.dataset.i];
        ed.source = d.fixed_source; ed.origin = "edited"; ed.result = null; ed.explain = null; ed.check = null;
        ta.value = ed.source;
        paint(root, ed);
        $("[data-slot=status]", root).textContent = `Fix applied at line ${d.line}. Run it to see.`;
        gotoLoc(ta, d.line, d.column);
      } else if (a === "restore") {
        const id = ed.programId; const r = R[id];
        ed.source = r.source; ed.stdin = r.stdin || ""; ed.origin = "recorded"; ed.result = recordedResult(id); ed.explain = null;
        ta.value = ed.source; if (stdin) stdin.value = ed.stdin;
        paint(root, ed);
      } else if (opts.extra && opts.extra[a]) opts.extra[a](b);
    });
  }
  function insert(ta, text) {
    ta.focus();
    if (!document.execCommand("insertText", false, text)) {
      ta.setRangeText(text, ta.selectionStart, ta.selectionEnd, "end");
      ta.dispatchEvent(new Event("input"));
    }
  }
  function indent(ta, more) {
    const v = ta.value;
    const s = v.lastIndexOf("\n", ta.selectionStart - 1) + 1;
    let e = v.indexOf("\n", ta.selectionEnd); if (e < 0) e = v.length;
    const next = v.slice(s, e).split("\n").map((l) => more ? "  " + l : l.replace(/^ {1,2}/, "")).join("\n");
    ta.setSelectionRange(s, e);
    insert(ta, next);
    ta.setSelectionRange(s, s + next.length);
  }
  function gotoLoc(ta, line, col) {
    const lines = ta.value.split("\n");
    let pos = 0;
    for (let i = 0; i < line - 1 && i < lines.length; i++) pos += lines[i].length + 1;
    pos += Math.max(0, col - 1);
    ta.focus();
    ta.setSelectionRange(pos, pos);
  }

  // ---------------------------------------------------------- share links
  // Spec E: the path names the page and the fragment carries the content,
  // which never reaches a server: src= (the program), in= (stdin), log= (a
  // race), p= (progress). Every payload is at most 8,192 characters of strict
  // base64url, inflates to at most 65,536 bytes, must be UTF-8, and is only
  // ever rendered as text. A link never runs anything.
  const b64url = (bytes) => { let s = ""; for (const b of bytes) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
  function unb64url(s) {
    if (!/^[A-Za-z0-9_-]*$/.test(s) || s.length % 4 === 1) throw new TypeError("not base64url");
    return Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
  }
  async function pipe(bytes, stream) {
    const out = await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer();
    return new Uint8Array(out);
  }
  const INFLATE_CAP = 65536;
  async function inflateCapped(bytes, cap) {
    const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
    const parts = [];
    let n = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      n += value.length;
      if (n > cap) { try { await reader.cancel(); } catch { /* already done */ } throw new RangeError("over the cap"); }
      parts.push(value);
    }
    const out = new Uint8Array(n);
    let at = 0; for (const p of parts) { out.set(p, at); at += p.length; }
    return out;
  }
  async function encodePayload(text) { return "v1." + b64url(await pipe(new TextEncoder().encode(text), new CompressionStream("deflate-raw"))); }
  // Answers {text} or {why}: a sentence the page shows instead of the content.
  async function decodePayload(value, what) {
    if (value.length > D.limits.share_chars) return { why: `This link's ${what} is ${value.length.toLocaleString("en")} characters, and a link holds at most ${D.limits.share_chars.toLocaleString("en")}, so it was not opened.` };
    let bytes;
    let legacy = false;
    try {
      if (value.startsWith("v1.")) bytes = unb64url(value.slice(3));
      else if (what === "program") { bytes = unb64url(value); legacy = true; } // iyi.dev's codec-byte format
      else throw new TypeError("no version");
    } catch { return { why: `This link's ${what} is not in a format this page reads, so it was not opened.` }; }
    let raw;
    try {
      if (legacy) {
        if (bytes[0] === 0) raw = bytes.subarray(1);
        else if (bytes[0] === 1) raw = await inflateCapped(bytes.subarray(1), INFLATE_CAP);
        else return { why: `This link's ${what} names a codec this page does not know, so it was not opened.` };
        if (raw.length > INFLATE_CAP) throw new RangeError("over the cap");
      } else raw = await inflateCapped(bytes, INFLATE_CAP);
    } catch (e) {
      return { why: e instanceof RangeError ? `This link's ${what} unpacks to more than ${INFLATE_CAP.toLocaleString("en")} bytes, so it was not opened.` : `This link's ${what} is damaged and does not unpack, so it was not opened.` };
    }
    try { return { text: new TextDecoder("utf-8", { fatal: true }).decode(raw) }; } catch { return { why: `This link's ${what} is not UTF-8 text, so it was not opened.` }; }
  }
  // A fragment's parameters, split on & and =; the first occurrence wins.
  function params(q) {
    const m = new Map();
    for (const part of (q || "").split("&")) { const i = part.indexOf("="); if (i < 1) continue; const k = part.slice(0, i); if (!m.has(k)) m.set(k, part.slice(i + 1)); }
    return m;
  }
  const realURL = (path, key, payload) => `${D.base}${path === "/" ? "/" : path}#${key}=${payload}`;
  const mockHref = (path, key, payload) => `#${path}?${key}=${payload}`;

  // The static card a chat app shows for a page (spec E): one per route,
  // never with shared code in it.
  function cardHTML(path) {
    const m = /^\/tour\/([^/]+)/.exec(path);
    const L = m && levelByPath[m[1]];
    const a = L && actById[L.act];
    const goal = L ? L.goal : m && m[1] === "finale" ? D.finale.goal : null;
    return `<figure class="og-card"><div class="og" aria-hidden="true">
      <div class="og-text"><p class="og-eyebrow">guides.iyi.dev · ${L ? `Level ${L.n} · Act ${a.id}, ${esc(a.title)}` : m && m[1] === "finale" ? "Keep the dots · Finale" : "Playground"}</p>
      <p class="og-title">${L ? esc(L.title) : m && m[1] === "finale" ? "Keep the dots" : "Write iyi. Run it on our server."}</p>
      ${goal ? `<pre class="og-goal">${esc(goal.replace(/\n$/, ""))}</pre>` : ""}</div>
      <img src="${D.img.mascot}" alt="" class="og-heart"></div>
      <figcaption class="small">The card a chat app shows for this link: the page's own card, rendered once at build. The code is not in it; it stays after the #.</figcaption></figure>`;
  }
  async function share(ed, path = "/") {
    const payload = await encodePayload(ed.source);
    const url = realURL(path, "src", payload);
    const L = levelByPath[(path.split("/")[2] || "")];
    const title = L ? `Level ${L.n}, ${L.title}, on the iyi tour` : path === "/tour/finale" ? "Keep the dots, the iyi tour's finale" : "A program on the iyi playground";
    const forum = "```iyi\n" + ed.source.replace(/\n$/, "") + "\n```\n\n" + url;
    const chat = `${title}: ${url}`;
    const dlg = $("#dlg-share");
    $("[data-slot=share-body]", dlg).innerHTML = payload.length > D.limits.share_chars
      ? `<p>This program is too long for a link: its code is ${payload.length.toLocaleString("en")} characters, and a link holds at most ${D.limits.share_chars.toLocaleString("en")}. Copy the program itself instead.</p>`
      : `<p>The program lives in the link, after the #, which never reaches a server. Opening the link loads the code and runs nothing.</p>
         <label for="share-url">Link, ${url.length.toLocaleString("en")} characters</label>
         <textarea id="share-url" class="copy-src" readonly rows="3">${esc(url)}</textarea>
         <p class="dlg-actions"><button type="button" class="button" data-copy="#share-url">Copy link</button> <button type="button" class="button button--ghost" data-copy="#share-forum">Copy for the forum</button> <button type="button" class="button button--ghost" data-copy="#share-chat">Copy for chat</button> <a class="button button--ghost" href="${esc(mockHref(path, "src", payload))}" data-close>Open it here</a></p>
         <details class="formats"><summary>What the other two copy</summary>
           <label for="share-forum">For the forum: the program in a fenced block, then the link</label><textarea id="share-forum" class="copy-src" readonly rows="5">${esc(forum)}</textarea>
           <label for="share-chat">For chat: the title and the link</label><textarea id="share-chat" class="copy-src" readonly rows="3">${esc(chat)}</textarea></details>
         ${cardHTML(path)}`;
    openDialog("share");
  }
  async function shareRace(path) {
    const payload = await encodePayload(JSON.stringify(D.race));
    const url = realURL(`/tour/${path}/race`, "log", payload);
    $("[data-slot=share-body]", $("#dlg-share")).innerHTML = `<p>A race link carries the agent's attempts, at most twenty: each one's program and its result id. The page asks the server for every outcome, so a link cannot claim a pass it did not get.</p>
      <label for="share-url">Link, ${url.length.toLocaleString("en")} characters</label>
      <textarea id="share-url" class="copy-src" readonly rows="4">${esc(url)}</textarea>
      <p class="dlg-actions"><button type="button" class="button" data-copy="#share-url">Copy link</button> <a class="button button--ghost" href="${esc(mockHref(`/tour/${path}/race`, "log", payload))}" data-close>Open it here</a></p>`;
    openDialog("share");
  }

  // ------------------------------------------------------ progress, shared
  // Spec D: a progress link is byte 0 = progress_version, then one bit per
  // level in track order. It names passed levels and never carries code.
  function progressPayload() {
    const bytes = new Uint8Array(1 + Math.ceil(D.tour.length / 8));
    bytes[0] = D.track.progress_version;
    D.tour.forEach((l, i) => { if (passed(l.path)) bytes[1 + (i >> 3)] |= 1 << (i & 7); });
    return "v1." + b64url(bytes);
  }
  function decodeProgress(value) {
    let bytes;
    try {
      if (value.length > D.limits.share_chars || !value.startsWith("v1.")) throw new TypeError("shape");
      bytes = unb64url(value.slice(3));
    } catch { return { why: "This progress link is not in a format this page reads, so nothing was marked." }; }
    if (bytes[0] !== D.track.progress_version) return { why: "This progress link was written for another order of levels, so it cannot be read here. Nothing was marked." };
    const levels = D.tour.filter((l, i) => 1 + (i >> 3) < bytes.length && bytes[1 + (i >> 3)] & (1 << (i & 7)));
    return { levels };
  }
  const listOf = (ns) => (ns.length < 2 ? ns.join("") : ns.slice(0, -1).join(", ") + " and " + ns[ns.length - 1]);
  function askMerge(levels) {
    const fresh = levels.filter((l) => !passed(l.path));
    const body = $("[data-slot=merge-body]");
    if (!levels.length) body.innerHTML = `<p>This progress link marks no levels.</p><p class="dlg-actions"><button type="button" class="button" data-close>Close</button></p>`;
    else if (!fresh.length) body.innerHTML = `<p>${levels.length === 1 ? "The level" : "Every level"} in this link, ${listOf(levels.map((l) => l.n))}, is already passed in this browser.</p><p class="dlg-actions"><button type="button" class="button" data-close>Close</button></p>`;
    else body.innerHTML = `<p>Mark ${fresh.length === 1 ? "level" : "levels"} ${listOf(fresh.map((l) => l.n))} as passed in this browser?</p><p class="small">It only adds: nothing you already passed is removed, and no code comes with it.</p>
      <p class="dlg-actions"><button type="button" class="button" data-merge="${fresh.map((l) => l.path).join(" ")}">Mark them</button> <button type="button" class="button button--ghost" data-close>Not now</button></p>`;
    openDialog("merge");
  }
  function exportJSON() {
    const levels = {};
    for (const [id, l] of Object.entries(S.prog.levels)) levels[id] = { passed: l.passed, source: l.source, ...(l.steps ? { steps: l.steps } : {}), ...(l.module ? { module: l.module } : {}) };
    return JSON.stringify({ format: "iyi-try-progress", version: 1, compiler: D.version, levels, exercises: S.prog.exercises }, null, 1);
  }
  function paintProgressDialog() {
    const n = passedCount();
    const json = exportJSON();
    const payload = progressPayload();
    const url = realURL("/tour", "p", payload);
    let blob = "";
    try { blob = URL.createObjectURL(new Blob([json], { type: "application/json" })); } catch { blob = ""; }
    $("[data-slot=progress-body]").innerHTML = `
      <p>${n} of ${D.tour.length} dots kept${n ? `: ${n === 1 ? "level" : "levels"} ${listOf(D.tour.filter((l) => passed(l.path)).map((l) => l.n))}` : ""}.</p>
      <p class="small">${storage ? "Saved in this browser, under <code>iyi:try:progress</code>." : "This page cannot use this browser's storage here, so your progress lasts until you close it. Keep it as a link or a file."}</p>
      <h3>As a link</h3>
      <p class="small">The link names the levels you passed and nothing else: no code. Opening it asks before it marks anything.</p>
      <textarea id="prog-url" class="copy-src" readonly rows="2" aria-label="Progress link">${esc(url)}</textarea>
      <p class="dlg-actions"><button type="button" class="button" data-copy="#prog-url">Copy link</button> <a class="button button--ghost" href="${esc(mockHref("/tour", "p", payload))}" data-close>Open it here</a></p>
      <h3>As a file</h3>
      <p class="small">Your passed levels and the code in each, as <code>iyi-progress.json</code>.</p>
      <p class="dlg-actions">${blob ? `<a class="button" href="${blob}" download="iyi-progress.json">Download my progress</a>` : ""} <button type="button" class="button button--ghost" data-copy="#prog-json">Copy it instead</button></p>
      <details class="formats"><summary>What the file holds</summary><textarea id="prog-json" class="copy-src" readonly rows="6" aria-label="The progress file">${esc(json)}</textarea></details>
      <h3>Bring progress back</h3>
      <p class="small">A file of at most 1 MiB, in this format. It adds passed levels, loads code into the editors without running it, and asks before it replaces code you have.</p>
      <p><label class="file-pick">Choose a file <input type="file" id="imp-file" accept="application/json,.json"></label></p>
      <label for="imp-text">or paste it</label><textarea id="imp-text" class="copy-src" rows="3" spellcheck="false"></textarea>
      <p class="dlg-actions"><button type="button" class="button button--ghost" data-act="import">Import</button></p>
      <div data-slot="import-result" aria-live="polite"></div>
      <p class="small">${PRIVACY_LINE}</p>`;
  }
  function openProgress() { paintProgressDialog(); openDialog("progress"); }
  // Import (spec D): at most 1 MiB, exact format and version, strings only,
  // known ids only; merges passed flags; replaces stored code only after asking.
  let pendingImport = null;
  function importProgress(text) {
    const out = $("[data-slot=import-result]");
    const say = (h) => { out.innerHTML = h; };
    if (new TextEncoder().encode(text).length > MiB) return say(`<p class="refuse">That file is over 1 MiB, so it was not read.</p>`);
    let v;
    try { v = JSON.parse(text); } catch { return say(`<p class="refuse">That is not JSON, so nothing was imported.</p>`); }
    if (!v || v.format !== "iyi-try-progress" || v.version !== 1 || typeof v.levels !== "object" || !v.levels) return say(`<p class="refuse">That is not an iyi-try-progress file of version 1, so nothing was imported.</p>`);
    const known = knownIds();
    let ignored = 0;
    const marked = [], loaded = [], conflicts = [];
    for (const [id, x] of Object.entries(v.levels)) {
      if (!known.has(id) || !x || typeof x !== "object" || (x.source != null && typeof x.source !== "string") || (x.passed != null && typeof x.passed !== "boolean")) { ignored++; continue; }
      const mine = S.prog.levels[id] || (S.prog.levels[id] = { passed: false, source: "", attempts: [] });
      if (x.passed && !mine.passed) { mine.passed = true; marked.push(id); }
      if (x.source && x.source.length <= 65536 && x.source !== mine.source) {
        if (mine.source) conflicts.push([id, x.source]); else { mine.source = x.source; loaded.push(id); delete S.tours[id]; }
      }
    }
    saveProgress();
    paintTittles();
    const name = (id) => (id === "finale" ? "the finale" : `level ${levelByPath[id].n}`);
    let h = `<p>${marked.length ? `Marked ${marked.map(name).join(", ")} as passed.` : "No new levels to mark."} ${loaded.length ? `Loaded code into ${loaded.map(name).join(", ")}, not run.` : ""} ${ignored ? `Ignored ${ignored} ${ignored === 1 ? "entry" : "entries"} this track does not know.` : ""}</p>`;
    if (conflicts.length) {
      pendingImport = conflicts;
      h += `<p>The file has different code for ${conflicts.map(([id]) => name(id)).join(", ")}. Replace yours with the file's?</p><p class="dlg-actions"><button type="button" class="button button--ghost" data-act="import-replace">Replace mine</button> <button type="button" class="button button--ghost" data-act="import-keep">Keep mine</button></p>`;
    }
    say(h);
  }

  // ------------------------------------------------------------- dialogs
  function openDialog(name) {
    const d = $("#dlg-" + name);
    d.showModal();
    const f = $("textarea, button:not(.dlg-x), a", d) || $(".dlg-x", d);
    if (f) f.focus();
  }
  document.addEventListener("click", async (e) => {
    const c = e.target.closest("[data-copy]");
    if (c) {
      const src = $(c.dataset.copy);
      const text = src.value ?? src.textContent;
      let ok = false;
      try { await navigator.clipboard.writeText(text); ok = true; } catch { ok = false; }
      if (!ok) {
        // Inside a sandboxed frame the clipboard refuses: select it instead.
        if (src.select) { const det = src.closest("details"); if (det) det.open = true; src.focus(); src.select(); } else { const rg = document.createRange(); rg.selectNodeContents(src); const s = getSelection(); s.removeAllRanges(); s.addRange(rg); }
      }
      $("#copy-status").textContent = ok ? "Copied." : "Selected. Press Ctrl C or Cmd C to copy.";
      c.dataset.done = ok ? "Copied" : "Selected";
      setTimeout(() => { delete c.dataset.done; }, 2400);
      return;
    }
    const x = e.target.closest("[data-close]");
    if (x) { const d = x.closest("dialog"); if (d) d.close(); }
    const sim = e.target.closest("[data-sim]");
    if (sim) {
      S.simulate = sim.dataset.sim;
      for (const b of $$("[data-sim]")) b.setAttribute("aria-pressed", String(b.dataset.sim === S.simulate));
      $("#sim-label").textContent = S.simulate ? `Next answers: ${S.simulate}` : "Answers normally";
    }
    if (e.target.closest("[data-act=theme]")) cycleTheme();
    if (e.target.closest("[data-act=nav]")) { S.navOpen = !S.navOpen; paintNav(); }
    if (e.target.closest("[data-act=keymap-global]")) openDialog("keymap");
    if (e.target.closest("[data-act=simulate]")) openDialog("simulate");
    if (e.target.closest("[data-act=devnotes]")) openDialog("devnotes");
    if (e.target.closest("[data-act=progress]")) openProgress();
    if (e.target.closest("[data-act=replay]")) playRace(true);
    if (e.target.closest("[data-act=share-race]")) shareRace(location.hash.split("?")[0].split("/")[2]);
    if (e.target.closest("[data-act=import]")) {
      const f = $("#imp-file").files[0];
      importProgress(f ? await f.text() : $("#imp-text").value);
    }
    const rep = e.target.closest("[data-act=import-replace], [data-act=import-keep]");
    if (rep && pendingImport) {
      if (rep.dataset.act === "import-replace") for (const [id, src] of pendingImport) { S.prog.levels[id].source = src; delete S.tours[id]; }
      pendingImport = null;
      saveProgress();
      $("[data-slot=import-result]").innerHTML = `<p>${rep.dataset.act === "import-replace" ? "Replaced. The editors hold the file's code, not run." : "Kept yours."}</p>`;
      if (location.hash.startsWith("#/tour")) render();
    }
    const mg = e.target.closest("[data-merge]");
    if (mg) {
      for (const id of mg.dataset.merge.split(" ")) (S.prog.levels[id] || (S.prog.levels[id] = { passed: false, source: "", attempts: [] })).passed = true;
      saveProgress();
      mg.closest("dialog").close();
      render();
    }
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "?" && !e.target.closest("textarea, input, select") && !$("dialog[open]")) { e.preventDefault(); openDialog("keymap"); }
  });

  // --------------------------------------------------------------- theme
  // iyi.dev's switch: dark unless <html> says data-theme="light". The real
  // site remembers the choice; the mock keeps it for this visit.
  function cycleTheme() {
    S.theme = S.theme === "dark" ? "light" : "dark";
    applyTheme();
  }
  function applyTheme() {
    const el = document.documentElement;
    if (S.theme === "light") el.dataset.theme = "light"; else el.removeAttribute("data-theme");
  }
  function paintNav() {
    $("[data-act=nav]").setAttribute("aria-expanded", String(S.navOpen));
    $(".masthead").dataset.open = String(S.navOpen);
  }

  // --------------------------------------------------------- curl & twins
  const jsonStr = (o) => JSON.stringify(o);
  const shq = (s) => "'" + s.replace(/'/g, "'\\''") + "'";
  function curlFor(ed, mode = "run") {
    const body = { source: ed.source };
    if (ed.stdin) body.stdin = ed.stdin;
    return `curl -s ${D.api}/api/v1/${mode} \\\n  -H 'Content-Type: application/json' \\\n  -d ${shq(jsonStr(body))}`;
  }
  function apiResponse(id, mode = "run") {
    const r = R[id];
    return {
      id: D.ids[mode][id], version: D.version, mode, phase: r.phase, exit_code: r.exit_code, signal: r.signal, timed_out: r.timed_out,
      stdout: r.stdout, stderr: r.stderr, stdout_truncated: r.stdout_truncated, stderr_truncated: r.stderr_truncated,
      diagnostics: r.diagnostics, formatted: null, check: null, duration_ms: r.duration_ms, cached: false,
      ran_at: D.recorded_at, limits: { wall_ms: D.limits.wall_ms, output_bytes: D.limits.output_bytes },
    };
  }
  const fence = (lang, body) => "```" + lang + "\n" + body.replace(/\n$/, "") + "\n```";
  const outFence = (r) => `Recorded with ${D.compiler}:\n\n` + fence("output", (r.phase === "run" ? r.stdout : r.stderr) || "(no output)");

  function twin(path) {
    const url = D.base + (path === "/" ? "/" : path);
    const head = (t) => `# ${t}\n\nSource: ${url}\n\n`;
    const parts = path.split("/").filter(Boolean);
    if (path === "/") {
      const ed = S.ws || newEditor("ex/hello");
      const id = recordFor(ed.source, ed.stdin);
      return head("iyi guides") + `Learn iyi and play in it. The first page holds a program you can run; its twin gives the API call that does the same thing.\n\n## The program on the first page\n\n` +
        fence("iyi", ed.source) + "\n\n## Run it\n\n" + fence("sh", curlFor(ed)) + "\n\n" + (id ? outFence(R[id]) + "\n\n" : "") +
        `## Learn\n\n- [Keep the dots, the story track](${D.base}/tour.md)\n- [The chapters](${D.base}/guides.md)\n\n## Play\n\n- [Playground](${D.base}/play.md)\n- [Examples](${D.base}/examples.md)\n\n## More\n\n- [For agents](${D.base}/agents.md)\n- [Limits and privacy](${D.base}/about.md)\n- [llms.txt](${D.base}/llms.txt)\n`;
    }
    if (path === "/play") {
      const ed = S.play || blankEditor();
      return head("Playground") + `An empty editor that runs iyi ${D.version} on a server, in a confined sandbox. try.iyi.dev redirects here. A link can carry a program (src=), an input (in=) and progress (p=) after the #.\n\n## The program in the editor\n\n` +
        fence("iyi", ed.source) + "\n\n## Run it\n\n" + fence("sh", curlFor(ed)) + "\n\n" + `## Examples\n\n` + D.examples.map((e) => `- [${e.title}](${D.base}/examples/${e.slug}.md): ${e.line}`).join("\n") + "\n";
    }
    if (parts[0] === "guides" && parts[1]) {
      const c = chBySlug[parts[1]]; if (!c) return twin("/404");
      const p = partById[c.part];
      return head(c.title) + `Part ${p.n}, ${p.title}. ${c.summary}\n\nTry it first:\n\n` + fence("iyi", R[D.tryit[c.slug]].source) + "\n\n" + outFence(R[D.tryit[c.slug]]) + "\n\n" + c.md.trim() + "\n";
    }
    if (parts[0] === "guides") {
      return head("The chapters") + D.parts.map((p) => `## Part ${p.n}: ${p.title}\n\n` + p.chapters.map((s) => `- [${chBySlug[s].title}](${D.base}/guides/${s}.md): ${chBySlug[s].summary}`).join("\n")).join("\n\n") + "\n";
    }
    if (parts[0] === "examples" && parts[1]) {
      const ex = exBySlug[parts[1]]; if (!ex) return twin("/404");
      const r = R[ex.program];
      return head(ex.title) + ex.line + "\n\n" + fence("iyi", r.source) + "\n\n" + (r.stdin ? "Input:\n\n" + fence("text", r.stdin) + "\n\n" : "") + outFence(r) + "\n\n## Run it\n\n" + fence("sh", curlFor({ source: r.source, stdin: r.stdin })) + "\n";
    }
    if (parts[0] === "examples") {
      return head("Examples") + D.groups.map((g) => `## ${g.title}\n\n${g.line}\n\n` + D.examples.filter((e) => e.group === g.id).map((e) => `- [${e.title}](${D.base}/examples/${e.slug}.md): ${e.line}`).join("\n")).join("\n\n") + "\n";
    }
    // A level's twin has fixed sections (spec F), so an agent can read any
    // level the same way.
    const checkIt = (goal) => fence("sh", `curl -s ${D.api}/api/v1/run \\\n  -H 'Content-Type: application/json' \\\n  -d ${shq(jsonStr({ source: "<your program>", expect: { stdout: goal } }))}`);
    const starterDoes = (r) => `Recorded with ${D.compiler}:\n\n` + fence("output", (r.phase === "run" ? r.stdout : r.stderr) || "(no output)");
    if (parts[0] === "tour" && parts[1] === "finale") {
      const F = D.finale, r = R[F.start];
      return `# Finale: keep the dots\n\nSource: ${url}\n\n${F.prompt}\n\n## Goal\n\n` + fence("output", F.goal) + "\n\n## Starter\n\n" + fence("iyi", r.source) + "\n\n## What the starter does\n\n" + starterDoes(r) + "\n\n## Check it\n\n" + checkIt(F.goal) +
        "\n\n## On your machine\n\nWhat iyi " + D.version + " printed on " + D.ritual.host + " for each step; `someone` stands for your GitHub name.\n\n" +
        D.ritual.steps.map((s) => `${s.n}. ${s.title}\n\n` + s.items.map((it) => it.command ? fence("sh", "$ " + it.command + "\n" + (it.stdout + it.stderr).replace(/\n+$/, "")) : `${it.file}:\n\n` + fence("iyi", it.text)).join("\n\n")).join("\n\n") +
        "\n\n8. Push it to a public GitHub repository named for the module, tag it, push the tags, add the topic `iyi`.\n9. In a fresh project: `iyi get github.com/<you>/<name>` (not recorded: it needs a real public module).\n10. Show it on the forum: https://forum.iyi.dev/new-topic\n";
    }
    if (parts[0] === "tour" && parts[2] === "race") {
      const L = levelByPath[parts[1]]; if (!L) return twin("/404");
      return `# Race: level ${L.n}, ${L.title}\n\nSource: ${url}\n\nA learner's attempts beside an agent's, from a race link: \`${D.base}/tour/${L.path}/race#log=v1.<...>\`. The log is \`{"v":1,"level":"<id>","by":"<label>","steps":[{"source":"...","result":"r_...","at_ms":0}]}\`, at most 20 steps. Each outcome comes from \`GET ${D.api}/api/v1/runs/{id}\`; \`by\` and \`at_ms\` are reported by the link.\n\n## The agent lane in this mock\n\n` +
        D.race.steps.map((s, i) => { const o = stepOutcome(s.result, L.goal); return `${i + 1}. ${o.label} (${s.result})${o.detail ? `: ${o.detail}` : ""}`; }).join("\n") + "\n";
    }
    if (parts[0] === "tour" && parts[1]) {
      const L = levelByPath[parts[1]]; if (!L) return twin("/404");
      const r = R[L.start];
      const ch = chapterSlug(L.chapter);
      return `# Level ${L.n}: ${L.title}\n\nSource: ${url}\n\nAct ${L.act}, ${actById[L.act].title}. ${L.prompt}\n\n## Goal\n\n` + fence("output", L.goal) + "\n\n## Starter\n\n" + fence("iyi", r.source) + "\n\n## What the starter does\n\n" + starterDoes(r) +
        "\n\n## Check it\n\n" + checkIt(L.goal) + "\n\nThe answer passes when `check.passed` is true.\n\n## Read more\n\n" +
        [ch && D.chapterTitles[ch] ? `- [${D.chapterTitles[ch]}](${D.base}/guides/${ch}.md)` : "- No guide chapter teaches this yet.", L.learn ? `- [iyi.dev/learn, ${L.learn}: ${D.learn[L.learn].title}](${learnURL(L.learn)})` : ""].filter(Boolean).join("\n") + "\n";
    }
    if (parts[0] === "tour") return head("Tour: keep the dots") + `The heart has an i on each cheek, and in Turkish the dot is what makes it i and not ı. Ten levels in five acts; each one you pass keeps a dot. Every level is always open. The track as JSON: ${D.base}/track.json.\n\n` +
      D.acts.map((a) => `## Act ${a.id}: ${a.title}\n\n${a.card}\n\n` + levelsOf(a.id).map((t) => `${t.n}. [${t.title}](${D.base}/tour/${t.path}.md): ${first(t.prompt)}`).join("\n")).join("\n\n") +
      `\n\n## Finale\n\n- [Keep the dots](${D.base}/tour/finale.md): ${first(D.finale.prompt)}\n\n## Your progress\n\nYour progress lives in this browser and in the files and links you choose to make. None of it is sent to us.\n\n## Bring your agent\n\n` +
      fence("sh", `claude mcp add --transport http iyi-try ${D.api}/mcp\nclaude mcp add iyi -- iyi mcp`) + `\n\nMCP tools for the track: list_levels, read_level, share_link. Check each attempt with run_snippet and the level's expect.\n`;
    if (parts[0] === "problems" && parts[1]) {
      const p = D.problems.find((x) => x.code === parts[1]); if (!p) return twin("/404");
      return head(`${p.status} ${p.code}`) + `${p.title}.\n\n${p.meaning}\n\nWhat to do: ${p.fix}\n\n` + fence("json", JSON.stringify({ type: `${D.base}/problems/${p.code}`, title: p.title, status: p.status, detail: p.meaning }, null, 2)) + "\n";
    }
    if (parts[0] === "problems") return head("Problems") + "Every error the API answers is an RFC 9457 problem, `application/problem+json`, and its `type` is a page here.\n\n" + D.problems.map((p) => `- [${p.status} ${p.code}](${D.base}/problems/${p.code}.md): ${p.title}`).join("\n") + "\n";
    if (parts[0] === "agents") return D.llmsTxt.replace(/^# .*\n/, head("For agents"));
    if (parts[0] === "about") return head("Limits and privacy") + D.aboutMd;
    return head("Not found") + "There is no page here. Start from " + D.base + "/.\n";
  }

  // --------------------------------------------------------------- views
  // Layouts follow iyi.dev's playground: a page hero with the eyebrow and the
  // mascot, the program list beside the bench, cards and consoles on the bench.
  const twinLink = (p) => `<p class="twin-link"><a href="#${p === "/" ? "/index" : p}.md">This page as Markdown</a>, as <code>${esc(p === "/" ? "/index.md" : p + ".md")}</code> or <code>Accept: text/markdown</code> answers it.</p>`;
  const eyebrow = (label) => `<p class="eyebrow"><img src="${D.img.mascot80}" alt="" width="20" height="19">${esc(label)}</p>`;
  function hero(label, title, lede, { mascot = false, actions = "" } = {}) {
    return `<header class="page-hero"><div class="copytext">${eyebrow(label)}<h1>${title}</h1>${lede ? `<p class="lede">${lede}</p>` : ""}${actions ? `<div class="hero-actions">${actions}</div>` : ""}</div>
      ${mascot ? `<img class="hero-mascot" src="${D.img.mascot}" alt="The iyi mascot: a smiling red heart with yellow gloves, waving" width="210" height="198">` : ""}</header>`;
  }
  const pad2 = (n) => String(n).padStart(2, "0");
  function consoleHTML(id, caption, body, { note = "", copy = true, wrap = false } = {}) {
    return `<div class="console"><div class="console-chrome"><span>${caption}</span>${copy ? `<button type="button" class="copy" data-copy="#${id}">Copy<span class="visually-hidden">: ${caption}</span></button>` : ""}</div>
      <pre tabindex="0" id="${id}"${wrap ? ` class="wrap"` : ""}>${esc(body)}</pre>${note ? `<p class="console-note">${note}</p>` : ""}</div>`;
  }

  // The front door (learning spec, section A): the program, Run and one line
  // from the heart, all in the first viewport; nothing else asks for
  // attention, and at most twelve words come before Run.
  function frontLine(ed) {
    const F = D.front, G = D.generic;
    if (ed.problem) {
      if (ed.problem.code === "rate-limited") return fill(G.rate, slots(ed, null));
      if (FALLBACK.includes(ed.problem.code) && recordFor(ed.source, ed.stdin)) return fill(G.busy, slots(ed, null));
    }
    if (S.front.stage >= 2) return fill(F.second, slots(ed, null));
    if (S.front.stage === 1) return fill(F.first, slots(ed, null));
    return fill(F.open, slots(ed, null));
  }
  function frontCoach(ed) {
    const go = S.front.stage >= 2 ? `<p class="bubble-action"><a class="button" href="#/tour/${D.tour[0].path}">Start level 1 →</a></p>` : "";
    return coachHTML(frontLine(ed), { action: go, mood: moodOf(outcomeOf(ed)) }).replace('class="coach"', 'class="coach coach--front"');
  }
  // The first-run landing (learning spec A): the program, Run and one line
  // from the heart in the first viewport. Below the fold: the story path,
  // the chapters, and the same run without a browser.
  function viewLanding() {
    if (!S.ws) { S.ws = newEditor("ex/hello"); S.ws.result = null; }
    const ed = S.ws;
    ed.demoteRun = S.front.stage >= 2;
    const n = passedCount();
    return `<div class="landing">
    <h1 class="visually-hidden">Learn iyi</h1>
    <div class="front ws" data-idp="ws">
      <div data-slot="coach" aria-live="polite">${frontCoach(ed)}</div>
      ${editorHTML(ed, "ws", { path: "main.iyi", front: true })}
    </div>
    <section class="landing-sec" aria-labelledby="path-h">
      <h2 id="path-h">Keep the dots</h2>
      <p class="lede">The heart has an i on each cheek, and in Turkish the dot is what makes it i and not ı. Ten levels in five acts, each one a real compiler behaviour; each level you pass keeps a dot.</p>
      <ol class="path-acts">${D.acts.map((a) => `<li><span class="act-n">Act ${a.id}</span><a href="#/tour/${levelsOf(a.id)[0].path}">${esc(a.title)}</a><p>${esc(a.card)}</p>${tittles(levelsOf(a.id))}</li>`).join("")}</ol>
      <p class="kept-line"><span data-slot="kept">${n}</span> of ${D.tour.length} dots kept. <a href="#/tour">The whole track</a> · <button type="button" class="linkish" data-act="progress">Your progress</button></p>
    </section>
    <section class="landing-sec" aria-labelledby="chapters-h">
      <h2 id="chapters-h">The chapters</h2>
      <p class="lede">Sixteen chapters in six parts go deeper than the track. Each opens with a program that runs, and every example in the text runs too.</p>
      <ol class="parts">${partCards()}</ol>
    </section>
    <section class="landing-sec" aria-labelledby="play-h">
      <h2 id="play-h">Play</h2>
      <p class="lede">An empty editor, the examples, an input box and share links. <a href="#/play">Open the playground</a>.</p>
      <ul class="chips">${D.examples.map((e) => `<li><a class="chip-link" href="#/play" data-open="${e.slug}">${esc(e.slug)}</a></li>`).join("")}</ul>
      ${consoleHTML("ws-curl", "sh · the program above, without a browser", "", { note: `Agents and scripts get everything this site does, with no key and no CAPTCHA. <a href="#/agents">Bring your agent</a>` })}
    </section>
    ${twinLink("/")}
    </div>`;
  }

  function mountLanding() {
    const root = $(".ws");
    const ed = S.ws;
    const repaintCoach = () => { $("[data-slot=coach]", root).innerHTML = frontCoach(ed); };
    root.onPaint = () => { $("#ws-curl").textContent = curlFor(ed); if (!ed.running) repaintCoach(); };
    mountEditor(root, ed, {
      run: async () => {
        await act(ed, "run", { root });
        const res = ed.result;
        const ok = res && res.kind === "live" && res.mode === "run" && res.r.phase === "run" && res.r.exit_code === 0;
        if (S.front.stage === 0 && ok) { S.front.stage = 1; S.front.firstSource = ed.source; }
        else if (S.front.stage === 1 && !ed.problem && ed.source !== S.front.firstSource) {
          S.front.stage = 2;
          const run = $(".ws .bar .run"); if (run) run.classList.add("button--ghost");
          ed.demoteRun = true;
        }
        repaintCoach();
      },
      sharePath: "/play",
      extra: { showme: () => { S.play = newEditor(nextExample().program); location.hash = "#/play"; } },
    });
  }

  // ------------------------------------------------------------- play mode
  // The playground: an empty editor, the examples beside it, an input box,
  // format and share. try.iyi.dev redirects here, links and all.
  let exAt = -1;
  const nextExample = () => D.examples[(exAt = (exAt + 1) % D.examples.length)];
  function blankEditor() {
    return { ...newEditor("play/blank"), origin: "recorded", result: null, placeholder: "Write a program here, or press Show me an example." };
  }
  function viewPlay() {
    if (!S.play) S.play = blankEditor();
    const ed = S.play;
    return `<div class="playmode" data-idp="pl">
      <div class="bench">
        <div class="pg-title"><h1>Playground</h1><p class="small">Write anything and run it on our server, with iyi ${esc(D.version)}. In this mock every answer is a recording.</p></div>
        ${editorHTML(ed, "pl", { path: "main.iyi" })}
        ${consoleHTML("pl-curl", "sh · the same run, without a browser", "", { note: `The same request an agent sends. <a href="#/agents">Everything for agents</a>` })}
        ${twinLink("/play")}
      </div>
      <aside class="playmode-side" aria-labelledby="pl-ex-h">
        <h2 id="pl-ex-h">Examples</h2>
        ${D.groups.map((g) => `<div><p class="small">${esc(g.title)}</p><ul>${D.examples.filter((e) => e.group === g.id).map((e) => `<li><button type="button" class="ex-load" data-act="load" data-ex="${e.slug}">${esc(e.slug)}</button></li>`).join("")}</ul></div>`).join("")}
        <p class="small"><a href="#/examples">Every example, with what it prints</a></p>
        <button type="button" class="button button--ghost" data-act="blank">Empty the editor</button>
      </aside>
    </div>`;
  }
  function mountPlay() {
    const root = $(".playmode");
    const ed = S.play;
    root.onPaint = () => { $("#pl-curl").textContent = curlFor(ed); };
    const load = (ex) => {
      S.play = newEditor(ex.program);
      render();
      $(".playmode .ed-ta").focus();
      $(".playmode [data-slot=status]").textContent = `Loaded ${ex.slug}. The output shown is recorded; press Run to run it.`;
    };
    mountEditor(root, ed, {
      run: () => act(ed, "run", { root }),
      sharePath: "/play",
      extra: {
        load: (b) => load(exBySlug[b.dataset.ex]),
        showme: () => load(nextExample()),
        blank: () => { S.play = blankEditor(); render(); $(".playmode .ed-ta").focus(); },
      },
    });
    root.onPaint();
  }

  // -------------------------------------------------------------- chapters
  // The chapters are the deeper Learn pages. Each opens with a try-it cell
  // (C.TRYIT) and every iyi block that ran with 0.22.0, or fails on purpose,
  // is a runnable cell in the prose. Blocks that are one file of a project
  // stay plain code.
  const chBySlug = Object.fromEntries(D.chapters.map((c, i) => [c.slug, Object.assign(c, { n: i + 1 })]));
  const partById = Object.fromEntries(D.parts.map((p) => [p.id, p]));
  const CH_HEART = D.chapterHeart;
  function cellEditor(id, key = id) {
    if (!S.cells[key]) { const ed = newEditor(id); ed.result = null; S.cells[key] = ed; }
    return S.cells[key];
  }
  function partCards() {
    return D.parts.map((p) => `<li class="card"><div class="card__bar"><strong id="part-${p.id}">${esc(p.title)}</strong><span>part ${p.n} · ${p.chapters.length} chapters</span></div>
      <ol aria-labelledby="part-${p.id}">${p.chapters.map((s) => { const c = chBySlug[s]; return `<li><a href="#/guides/${s}"><span class="num">${pad2(c.n)}</span><b>${esc(c.title)}</b><span class="sum">${esc(c.summary)}</span></a></li>`; }).join("")}</ol></li>`).join("");
  }
  function viewGuides() {
    return `${hero("Learn", "The chapters", "Sixteen chapters in six parts, each opening with a program you can run. Read Part I in order; after that, read whatever your program needs next.")}
    <div class="page"><ol class="parts">${partCards()}</ol>${twinLink("/guides")}</div>`;
  }
  function viewChapter(slug) {
    const c = chBySlug[slug];
    if (!c) return viewNotFound();
    const p = partById[c.part];
    const prev = D.chapters[c.n - 2], next = D.chapters[c.n];
    const status = c.checks
      ? `<p class="lesson-status"><span class="chip chip--warn">${c.checks} to check</span>The examples ran against iyi ${esc(D.version)} on macOS arm64, except where marked.</p>`
      : `<p class="lesson-status"><span class="chip chip--ok">ran on ${esc(D.version)}</span>Every example ran against iyi ${esc(D.version)} on macOS arm64, and the output is what it printed.</p>`;
    const levels = D.tour.filter((l) => chapterSlug(l.chapter) === slug);
    return `<article class="chapter lesson" aria-labelledby="chapter-title">
      <header class="lesson-head">
        <p class="small"><a href="#/guides">Chapters</a> · Part ${p.n}, ${esc(p.title)} · chapter ${c.n} of ${D.chapters.length}</p>
        <h1 id="chapter-title" tabindex="-1">${esc(c.title)}</h1>
        <p class="lede">${esc(c.summary)}</p>
        ${status}
      </header>
      <section class="tryit" id="try-it" aria-labelledby="try-it-h">
        <h2 class="tryit-h" id="try-it-h">Try it</h2>
        <div data-slot="coach" aria-live="polite"></div>
        <div class="cell-ed" data-idp="try"></div>
      </section>
      <div class="prose" data-slot="prose"></div>
      <footer class="lesson-foot">
        ${levels.length ? `<p class="small">Practise it on the story track: ${levels.map((l) => `<a href="#/tour/${l.path}">level ${l.n}, ${esc(l.title)}</a>`).join(", ")}.</p>` : ""}
        <nav class="pager" aria-label="Chapters">
          ${prev ? `<a class="button button--ghost prev" href="#/guides/${prev.slug}" rel="prev"><span><span class="dir">previous</span>${esc(prev.title)}</span></a>` : `<a class="button button--ghost prev" href="#/guides"><span><span class="dir">previous</span>All chapters</span></a>`}
          ${next ? `<a class="button next" href="#/guides/${next.slug}" rel="next"><span><span class="dir">next</span>${esc(next.title)}</span></a>` : `<a class="button next" href="#/tour"><span><span class="dir">next</span>Keep the dots</span></a>`}
        </nav>
        ${twinLink("/guides/" + slug)}
      </footer>
    </article>`;
  }
  function mountCell(root, ed, id, coachSlot) {
    const H = R[id].phase === "run" ? CH_HEART.runs : CH_HEART.fails;
    const repaintCoach = () => {
      if (!coachSlot) return;
      const o = outcomeOf(ed);
      const d = o.cls === "compile" ? lastDiag(o.r) : null;
      coachSlot.innerHTML = coachHTML(fill(heartLine(H, ed, null), slots(ed, null)), { says: d ? { text: d.message.split("\n")[0], line: d.line, column: d.column } : null, mood: moodOf(o) });
    };
    root.onPaint = () => { if (!ed.running) repaintCoach(); };
    mountEditor(root, ed, { run: () => act(ed, "run", { root }), sharePath: "/play" });
    repaintCoach();
  }
  function mountChapter(slug, anchor) {
    const article = $(".chapter");
    const prose = $("[data-slot=prose]", article);
    prose.appendChild(document.getElementById("ch-" + slug).content.cloneNode(true));
    const tid = D.tryit[slug];
    const tryRoot = $(".tryit .cell-ed", article);
    const ted = cellEditor(tid, "try:" + slug);
    tryRoot.innerHTML = editorHTML(ted, "try", { path: `${slug}.iyi`, toolbar: "cell" });
    mountCell(tryRoot, ted, tid, $(".tryit [data-slot=coach]", article));
    $$(".cell[data-cell]", prose).forEach((cell, i) => {
      const id = cell.dataset.cell;
      const ed = cellEditor(id);
      const idp = `c${i + 1}`;
      cell.innerHTML = `<div class="cell-ed" data-idp="${idp}">${editorHTML(ed, idp, { path: `${id.split("/")[1]}.iyi`, toolbar: "cell" })}</div>`;
      mountCell($(".cell-ed", cell), ed, id, null);
    });
    if (anchor) {
      const t = document.getElementById(anchor);
      if (t) { t.setAttribute("tabindex", "-1"); t.scrollIntoView({ block: "start" }); t.focus({ preventScroll: true }); return true; }
    }
    return false;
  }

  function firstLine(r) {
    const lines = ((r.phase === "run" ? r.stdout : r.stderr) || "").split("\n");
    return (r.phase === "run" ? lines.find((l) => l.trim()) : lines.find((l) => l.startsWith("Error:"))) || "";
  }
  function viewExamples() {
    let n = 0;
    return `${hero("Playground", "Examples", `Programs to change and run again, mistakes to read, and limits to meet on purpose. Every output here was recorded by running the program with ${esc(D.compiler)}.`)}
    <div class="page">
      ${D.groups.map((g, gi) => `<section class="sec" aria-labelledby="g-${g.id}"><div class="sec__head"><span class="num">${pad2(gi + 1)}</span><h2 id="g-${g.id}">${g.title}</h2><p>${g.line}</p></div>
        <ul class="items">${D.examples.filter((e) => e.group === g.id).map((e) => { n++; return `<li${n === 1 ? ` class="lead"` : ""}><span class="num">${n}</span><a class="name" href="#/examples/${e.slug}">${esc(e.slug)}</a><p class="desc">${esc(e.line)}</p><p class="first"><span class="visually-hidden">First line of output: </span>${esc(firstLine(R[e.program]))}</p><a class="open" href="#/play" data-open="${e.slug}">Open in the playground<span class="visually-hidden">: ${esc(e.title)}</span></a></li>`; }).join("")}</ul></section>`).join("")}
      ${twinLink("/examples")}
    </div>`;
  }
  function viewExample(slug) {
    const e = exBySlug[slug]; if (!e) return viewNotFound();
    const r = R[e.program];
    const idx = D.examples.indexOf(e);
    const out = (r.phase === "run" ? r.stdout : r.stderr);
    return `<div class="pg pg--solo">
      <div class="bench">
        <div class="pg-title"><p class="small"><a href="#/play">Playground</a> · <a href="#/examples">Examples</a> · ${idx + 1} of ${D.examples.length}</p><h1>${esc(slug)}</h1><p class="lede">${esc(e.line)}${e.from ? ` From <code>${esc(e.from)}</code> in the iyi ${esc(D.version)} release, Apache-2.0.` : ""}</p></div>
        <div class="pg-card">
          <div class="source-head"><span class="path">programs/${esc(slug)}.iyi · recorded with iyi ${esc(D.version)}</span><button type="button" class="copy" data-copy="#ex-src">Copy</button></div>
          <div class="panes">
            <div class="pane-listing"><pre class="ed-static" tabindex="0" id="ex-src" aria-label="The program"><code>${lex(r.source)}</code></pre>
              ${r.stdin ? `<div class="stdin-wrap"><span class="micro">input</span><pre tabindex="0">${esc(r.stdin)}</pre></div>` : ""}</div>
            <section class="pane-output" aria-labelledby="rec-h"><div class="out-head"><h2 id="rec-h">recorded output</h2><p class="status">${r.phase === "run" ? `exit ${r.exit_code == null ? "none" : r.exit_code}${r.timed_out ? ", timed out" : ""}${r.stdout_truncated ? ", truncated" : ""}` : "did not compile"}</p></div>
              <div class="out-body"><pre tabindex="0" class="rec">${esc(out.slice(0, 4000))}${out.length > 4000 ? `<span class="cut">\n[${(out.length - 4000).toLocaleString("en")} more bytes on the page]</span>` : ""}</pre>
              ${r.diagnostics ? diagList(r, "exd").replace(/<button[^>]*class="loc"[^>]*>([^<]*)<\/button>/g, "<code>$1</code>") : ""}</div></section>
          </div>
        </div>
        <p class="hero-actions"><a class="button" href="#/play" data-open="${e.slug}">Open in the playground →</a></p>
        ${twinLink("/examples/" + slug)}
      </div>
    </div>`;
  }

  // ------------------------------------------------------------ the track
  // "Keep the dots" (learning spec, section B). Ten levels in five acts; a
  // pass fills the level's tittle, the dot on the i. Every level is always
  // reachable: the story has an order, and nothing locks.
  const actById = Object.fromEntries(D.acts.map((a) => [a.id, a]));
  const levelByPath = Object.fromEntries(D.tour.map((l) => [l.path, l]));
  const levelsOf = (actId) => D.tour.filter((l) => l.act === actId);
  const chapterSlug = (c) => (c ? c.split("#")[0] : null);
  const chapterURL = (c) => `#/guides/${c.replace("#", "/")}`;
  const learnURL = (id) => `https://iyi.dev/learn/${D.learn[id].slug}/`;
  const passed = (path) => !!(S.prog.levels[path] && S.prog.levels[path].passed);
  const passedCount = () => D.tour.filter((l) => passed(l.path)).length;
  const nextUnpassed = () => D.tour.find((l) => !passed(l.path)) || null;

  // A bubble's slots are filled from the run response and the limits,
  // never typed by hand (B.2). Values that a program printed go in code.
  function fill(line, v) {
    return esc(line).replace(/\{([a-z_]+)\}/g, (_, k) => {
      const x = v[k];
      if (x == null || x === "") return "";
      return ["got_line", "expected_line", "headline"].includes(k) ? `<code>${esc(x)}</code>` : esc(x);
    });
  }
  const lastDiag = (r) => (r && r.diagnostics && r.diagnostics.length ? r.diagnostics[r.diagnostics.length - 1] : null);
  function outcomeOf(ed) {
    if (ed.problem) return { cls: "problem", code: ed.problem.code };
    const res = ed.result;
    if (!res || res.kind === "recorded") return { cls: "idle" };
    if (res.kind === "notrecorded") return { cls: "notrecorded" };
    const r = res.r;
    if (res.mode === "explain") return { cls: "explain", r };
    if (res.mode !== "run") return { cls: "other", r };
    if (r.timed_out) return { cls: "timeout", r };
    if (r.phase === "compile" && r.exit_code !== 0) return { cls: "compile", r };
    if (r.stdout_truncated) return { cls: "truncated", r };
    if (ed.check && ed.check.passed) return { cls: "pass", r };
    if (ed.check) return { cls: "wrong", r };
    return { cls: "ran", r };
  }
  function slots(ed, level) {
    const o = outcomeOf(ed);
    const d = lastDiag(o.r);
    const c = ed.check && ed.check.firstDiff;
    const ch = level && chapterSlug(level.chapter);
    return {
      line: d && d.line, column: d && d.column, headline: d ? d.message.split("\n")[0] : "",
      n: c && c.line, expected_line: c && c.want, got_line: c && c.got,
      version: D.version, wall_s: D.limits.wall_ms / 1000, output_kib: D.limits.output_bytes / 1024, refill_s: D.limits.refill_s,
      retry: ed.problem && ed.problem.retry_after, chapter: ch ? D.chapterTitles[ch] : "",
    };
  }
  // One line per outcome class, in the spec's priority order (B.4).
  function heartLine(H, ed, level) {
    const G = D.generic;
    const o = outcomeOf(ed);
    switch (o.cls) {
      case "problem":
        if (o.code === "rate-limited") return G.rate;
        if (FALLBACK.includes(o.code) && recordFor(ed.source, ed.stdin)) return G.busy;
        return H.open;
      case "timeout": return G.timeout;
      case "compile": return H.compile || G.compile;
      case "truncated": return G.truncated;
      case "wrong": return H.wrong || G.wrong;
      case "pass": return H.pass;
      case "ran": return H.ran || H.open;
      case "notrecorded": return G.notRecorded;
      case "explain": {
        const x = ed.explain;
        if (!x || x.clean) return H.open;
        if (x.diagnostics.some((d) => d.spec_sections.length)) return G.explainSpec;
        return level && level.chapter ? G.explainChapter : G.explainNone;
      }
      default: return H.open;
    }
  }
  // The two voices, kept apart: the heart in a bubble, the compiler verbatim.
  // The heart reacts to the outcome (data-mood): a lift on a pass, a lean on
  // a failure, a tilt while it reads an explanation. Same waving drawing.
  const moodOf = (o) => (o.cls === "pass" || o.cls === "ran" ? "pass" : o.cls === "explain" ? "explain" : ["compile", "wrong", "timeout", "truncated", "problem"].includes(o.cls) ? "fail" : "");
  function coachHTML(line, { says = null, action = "", mood = "" } = {}) {
    return `<div class="coach"${mood ? ` data-mood="${mood}"` : ""}>
      <img class="coach-heart" src="${D.img.mascot}" alt="" width="64" height="60">
      <div class="bubble"><p class="bubble-line" data-slot="say">${line}</p>${action}</div>
      ${says ? `<div class="says"><p class="says-who">The compiler says</p><pre tabindex="0">${esc(says.text)}</pre><p class="says-at">main.iyi:${says.line}:${says.column}</p></div>` : ""}
    </div>`;
  }
  function levelCoach(L, ed) {
    const o = outcomeOf(ed);
    const d = o.cls === "compile" ? lastDiag(o.r) : null;
    return coachHTML(fill(heartLine(L.heart, ed, L), slots(ed, L)), { says: d ? { text: d.message.split("\n")[0], line: d.line, column: d.column } : null, mood: moodOf(o) });
  }

  // The track's tittles: one per level, on the hairline of its act, the same
  // dot that ends every section rule on iyi.dev. Filled in --brand on a pass.
  function tittles(levels, current = null) {
    return `<div class="tittles" aria-hidden="true">${levels.map((l) => `<span class="tittle${passed(l.path) ? " on" : ""}${l.path === current ? " here" : ""}" data-tittle="${l.path}"></span>`).join("")}</div>`;
  }
  function paintTittles() {
    for (const t of $$("[data-tittle]")) t.classList.toggle("on", passed(t.dataset.tittle));
    for (const c of $$("[data-slot=kept]")) c.textContent = String(passedCount());
  }

  function actCardHTML(a) {
    const ls = levelsOf(a.id);
    const i = D.acts.indexOf(a);
    const next = D.acts[i + 1];
    const ch = a.chapter;
    const nextHref = next ? `#/tour/${levelsOf(next.id)[0].path}` : "#/tour/finale";
    return `<section class="act-card" aria-labelledby="act-${a.id}-h">
      <img class="coach-heart" src="${D.img.mascot}" alt="" width="64" height="60">
      <div>
        <p class="eyebrow-plain">End of act ${a.id} · ${ls.filter((l) => passed(l.path)).length} of ${ls.length} dots kept</p>
        <h2 id="act-${a.id}-h">${esc(a.title)}</h2>
        <p>${esc(a.card)}</p>
        <p class="small">${D.chapterTitles[ch] ? `Chapter: <a href="${chapterURL(ch)}">${esc(D.chapterTitles[ch])}</a>` : ""}${a.learn && D.learn[a.learn] ? ` · iyi.dev/learn, ${esc(a.learn)}: <a href="${learnURL(a.learn)}">${esc(D.learn[a.learn].title)}</a>` : ""}</p>
        ${a.id === "IV" ? `<p class="small">Before act V, the sandbox's limits: <a href="#/examples/never-stops">never-stops</a> and <a href="#/examples/too-much-output">too-much-output</a>, recorded.</p>` : ""}
        <p class="hero-actions"><a class="button" href="${nextHref}">${next ? `Next act: ${esc(next.title)} →` : "Next: the finale →"}</a>${D.chapterTitles[ch] ? ` <a class="button button--ghost" href="${chapterURL(ch)}">Read more</a>` : ""}</p>
      </div>
    </section>`;
  }

  const PRIVACY_LINE = `Your progress stays in this browser and in the links and files you make; none of it is sent to us. <a href="#/about">What we keep</a>.`;

  function viewTour() {
    const n = passedCount();
    const nx = nextUnpassed();
    const fr = R[D.finale.start];
    const forever = R["err/forever"];
    return `${hero("Learn · Story track", "Keep the dots.", "The heart has an i on each cheek, and in Turkish the dot is what makes it i and not ı. Ten levels in five acts; each one you pass keeps a dot.", { mascot: true,
      actions: `<a class="button" href="#/tour/${(nx || D.tour[0]).path}">${n === 0 ? "Start level 1" : nx ? `Continue with level ${nx.n}` : "Go to the finale"} →</a> <button type="button" class="button button--ghost" data-act="progress">Your progress</button>` })}
    <div class="page">
      <p class="kept-line"><span data-slot="kept">${n}</span> of ${D.tour.length} dots kept. ${PRIVACY_LINE}</p>
      ${D.acts.map((a) => `<section class="sec act" aria-labelledby="act-h-${a.id}"><div class="sec__head"><span class="num">${a.id}</span><h2 id="act-h-${a.id}">${esc(a.title)}</h2><p>${esc(a.card)}</p>${tittles(levelsOf(a.id))}</div>
        <ol class="items" start="${levelsOf(a.id)[0].n}">${levelsOf(a.id).map((l) => `<li${passed(l.path) ? ` class="lead"` : ""}><span class="num">${l.n}</span><a class="name" href="#/tour/${l.path}"><span class="visually-hidden">Level ${l.n}: </span>${esc(l.slug)}</a><p class="desc">${esc(first(l.prompt))}</p><p class="state${passed(l.path) ? "" : " todo"}">${passed(l.path) ? "dot kept" : l.starter_phase === "compile" ? "starts with a compile error" : "starts with the wrong output"}</p></li>`).join("")}</ol></section>
        ${a.id === "IV" ? `<aside class="interlude" aria-labelledby="interlude-h"><h2 id="interlude-h">Between acts: the sandbox's limits</h2><p>Two recordings, not levels: each run of the first spends the whole wall clock.</p>
          <ul><li><a href="#/examples/never-stops">never-stops</a>: stopped after ${forever.duration_ms.total.toLocaleString("en")} ms, ${esc(forever.signal || "")}</li><li><a href="#/examples/too-much-output">too-much-output</a>: stdout cut at ${D.limits.output_bytes.toLocaleString("en")} bytes</li></ul></aside>` : ""}`).join("")}
      <section class="sec act finale-row" aria-labelledby="act-h-finale"><div class="sec__head"><span class="num">İ</span><h2 id="act-h-finale">Finale</h2><p>Keep the dots in a module of your own, then publish it.</p></div>
        <ol class="items"><li><span class="num">·</span><a class="name" href="#/tour/finale">keep-the-dots</a><p class="desc">${esc(first(D.finale.prompt))}</p><p class="state todo">${fr.phase === "compile" ? "starts with a compile error" : ""}</p></li></ol></section>
      ${agentPanelHTML(levelByPath[D.race.level])}
      ${twinLink("/tour")}
    </div>`;
  }

  function levelEditor(L) {
    if (!S.tours[L.path]) {
      const ed = newEditor(L.start);
      ed.result = null; ed.fails = 0; ed.tab = "mine";
      const saved = S.prog.levels[L.path];
      if (saved && saved.source && saved.source !== ed.source) { ed.source = saved.source; ed.origin = "edited"; }
      S.tours[L.path] = ed;
    }
    return S.tours[L.path];
  }
  function solutionPanel(solveId, idp) {
    const r = R[solveId];
    return `<div class="pg-card"><div class="source-head"><span class="path">Solution · recorded with iyi ${esc(D.version)}</span><button type="button" class="copy" data-copy="#${idp}-solsrc">Copy<span class="visually-hidden">: the solution</span></button></div>
      <pre class="ed-static" tabindex="0" id="${idp}-solsrc" aria-label="The solution"><code>${lex(r.source)}</code></pre>
      <p class="small sol-note">It prints the goal. Your program, in the other tab, is unchanged.</p></div>`;
  }
  function tabsHTML(ed, idp) {
    if (!ed.solutionOpen) return "";
    const t = (k, label) => `<button type="button" role="tab" id="${idp}-tab-${k}" aria-controls="${idp}-panel-${k}" aria-selected="${ed.tab === k}" tabindex="${ed.tab === k ? 0 : -1}" data-act="tab" data-tab="${k}">${label}</button>`;
    return `<div class="tabs" role="tablist" aria-label="Program">${t("mine", "Your program")}${t("sol", "Solution")}</div>`;
  }
  function benchFor({ ed, idp, solveId, goal, hint, coach, toolbarPath }) {
    const tabbed = ed.solutionOpen;
    return `
      <div class="goal"><p class="label">goal: the program prints exactly</p><pre tabindex="0">${esc(goal)}</pre></div>
      <div data-slot="coach" aria-live="polite">${coach}</div>
      ${tabsHTML(ed, idp)}
      <div class="panel" id="${idp}-panel-mine"${tabbed ? ` role="tabpanel" aria-labelledby="${idp}-tab-mine"` : ""}${tabbed && ed.tab !== "mine" ? " hidden" : ""}>
        ${editorHTML(ed, idp, { path: toolbarPath, toolbar: "tour", tour: true })}
      </div>
      ${tabbed ? `<div class="panel" id="${idp}-panel-sol" role="tabpanel" aria-labelledby="${idp}-tab-sol"${ed.tab !== "sol" ? " hidden" : ""}>${solutionPanel(solveId, idp)}</div>` : ""}
      <div data-slot="hint">${ed.hintShown ? `<div class="hint"><p class="label">hint</p><p>${esc(hint)}</p></div>` : ""}</div>`;
  }

  // Guided steps: three checks the page can see, each passed or failed in
  // place. The last one is the level's goal.
  function stepsHTML(L, ed) {
    const o = outcomeOf(ed);
    const done = passed(L.path) || o.cls === "pass";
    const item = (cls, text, note, word) => `<li class="${cls}"><p class="st-text">${text}${note ? `<span class="st-note">${note}</span>` : ""}</p><span class="st-state">${word}</span></li>`;
    const compileStart = L.starter_phase === "compile";
    const s1 = ed.ranOnce || done
      ? item("pass", "Run the starter as it is.", "", "Passed")
      : item("todo", "Run the starter as it is.", "Press Run, or Ctrl and Enter in the editor.", "Not run");
    const readText = compileStart ? "Read what the compiler says." : "Compare what it printed with the goal.";
    const s2 = ed.readOnce || done
      ? item("pass", readText, "", "Passed")
      : item("todo", readText, compileStart ? "Explain shows the rule it cites and any fix it suggests. Changing the program and running it again counts too." : "The first line that differs is marked under the output. Changing the program and running it again counts too.", "Not yet");
    let s3;
    if (done) s3 = item("pass", "Make it print the goal.", "The dot for this level is kept.", "Passed");
    else if (o.cls === "compile") { const d = lastDiag(o.r); s3 = item("fail", "Make it print the goal.", d ? `It does not compile yet: line ${d.line}, column ${d.column}.` : "It does not compile yet.", "Failed"); }
    else if (o.cls === "wrong") { const c = ed.check && ed.check.firstDiff; s3 = item("fail", "Make it print the goal.", c ? `Line ${c.line} of the output differs from the goal.` : "The output differs from the goal.", "Failed"); }
    else s3 = item("todo", "Make it print the goal.", "", "Not yet");
    return s1 + s2 + s3;
  }
  function hintHTML(hint, shown) {
    return shown ? `<div class="hint"><p class="label">hint</p><p>${esc(hint)}</p></div>` : "";
  }
  // A level is a split: what to do and how far you are on the left, your
  // program and what it printed on the right.
  function viewLevel(path) {
    const i = D.tour.findIndex((t) => t.path === path); if (i < 0) return viewNotFound();
    const L = D.tour[i];
    const a = actById[L.act];
    const ed = levelEditor(L);
    const idp = `t${L.n}`;
    const prev = D.tour[i - 1], next = D.tour[i + 1];
    const last = levelsOf(a.id).slice(-1)[0] === L;
    const tabbed = ed.solutionOpen;
    const ch = chapterSlug(L.chapter);
    return `<div class="level" data-idp="${idp}">
      <div class="split">
        <div class="teach">
          <div class="pg-title"><p class="small"><a href="#/tour">Keep the dots</a> · Level ${L.n} of ${D.tour.length} · Act ${a.id}, ${esc(a.title)}</p><h1>${esc(L.title)}</h1></div>
          <p class="prompt">${esc(L.prompt)}</p>
          <div class="goal"><p class="label">goal: the program prints exactly</p><pre tabindex="0">${esc(L.goal)}</pre></div>
          <section aria-labelledby="${idp}-steps-h"><h2 class="lesson-label" id="${idp}-steps-h">Steps</h2><ol class="steps-guided" data-slot="steps">${stepsHTML(L, ed)}</ol></section>
          <div data-slot="hint">${hintHTML(L.hint, ed.hintShown)}</div>
        </div>
        <div class="teach teach-more">
          <div data-slot="actcard">${last && passed(path) ? actCardHTML(a) : ""}</div>
          ${ch && D.chapterTitles[ch] ? `<p class="small">Goes deeper: <a href="${chapterURL(L.chapter)}">${esc(D.chapterTitles[ch])}</a>, a chapter with programs to run.</p>` : ""}
          <p class="level-actions"><button type="button" class="button button--ghost" data-act="progress">Your progress</button>${L.path === D.race.level ? ` <a class="button button--ghost" href="#/tour/${L.path}/race">Race an agent on this level</a>` : ""}</p>
          ${agentPanelHTML(L, true)}
          <nav class="pager" aria-label="Levels">${prev ? `<a class="button button--ghost" href="#/tour/${prev.path}">← ${esc(prev.title)}</a>` : `<a class="button button--ghost" href="#/tour">← Keep the dots</a>`}${next ? `<a class="button button--ghost next" href="#/tour/${next.path}">${esc(next.title)} →</a>` : `<a class="button button--ghost next" href="#/tour/finale">The finale →</a>`}</nav>
          ${twinLink("/tour/" + path)}
        </div>
        <div class="play">
          <div data-slot="coach" aria-live="polite">${levelCoach(L, ed)}</div>
          ${tabsHTML(ed, idp)}
          <div class="panel" id="${idp}-panel-mine"${tabbed ? ` role="tabpanel" aria-labelledby="${idp}-tab-mine"` : ""}${tabbed && ed.tab !== "mine" ? " hidden" : ""}>
            ${editorHTML(ed, idp, { path: `tour/${L.path}.iyi`, toolbar: "tour", tour: true })}
          </div>
          ${tabbed ? `<div class="panel" id="${idp}-panel-sol" role="tabpanel" aria-labelledby="${idp}-tab-sol"${ed.tab !== "sol" ? " hidden" : ""}>${solutionPanel(L.solve, idp)}</div>` : ""}
        </div>
      </div>
    </div>`;
  }

  // Shared by a level and the finale: run, check, count, and repaint the
  // parts that depend on the outcome. A pass fills the dot.
  function mountBench(root, ed, { key, H, level, startId, expect, onPass, sharePath }) {
    root.step = { next: level ? (D.tour[level.n] ? D.tour[level.n].path : "finale") : null };
    const repaintCoach = () => {
      const o = outcomeOf(ed);
      const d = o.cls === "compile" ? lastDiag(o.r) : null;
      $("[data-slot=coach]", root).innerHTML = coachHTML(fill(heartLine(H, ed, level), slots(ed, level)), { says: d ? { text: d.message.split("\n")[0], line: d.line, column: d.column } : null, mood: moodOf(o) });
      const steps = $("[data-slot=steps]", root);
      if (steps && level) steps.innerHTML = stepsHTML(level, ed);
    };
    root.onPaint = () => { if (!ed.running) repaintCoach(); };
    const after = (mode) => {
      const o = outcomeOf(ed);
      const store = S.prog.levels[key] || (S.prog.levels[key] = { passed: false, source: "", attempts: [] });
      store.source = ed.source;
      if (mode === "run" && ed.result && ed.result.kind === "live") {
        store.attempts.push({ result: D.ids.run[ed.result.programId], at_ms: Date.now() });
        if (store.attempts.length > 20) store.attempts.splice(0, store.attempts.length - 20);
      }
      if (mode === "run" && ed.result) {
        ed.ranOnce = true;
        // Reading counts once the learner changes the program after a
        // failure and runs it again, or asks for an explanation.
        if (ed.failSource != null && ed.source !== ed.failSource) ed.readOnce = true;
        if (o.cls === "compile" || o.cls === "wrong") { ed.fails = (ed.fails || 0) + 1; ed.failSource = ed.source; }
      }
      if (mode === "explain") ed.readOnce = true;
      if (o.cls === "pass" && !store.passed) {
        store.passed = true;
        for (const t of $$(`[data-tittle="${key}"]`)) { t.classList.add("on"); if (!reduced()) t.classList.add("fill"); }
        if (onPass) onPass();
      }
      saveProgress();
      repaintCoach();
    };
    mountEditor(root, ed, {
      run: async () => { await act(ed, "run", { root, expect }); after("run"); },
      explain: async () => { await act(ed, "explain", { root }); after("explain"); },
      expect, sharePath,
      extra: {
        reset: () => { const fresh = newEditor(startId); fresh.result = null; fresh.fails = 0; fresh.tab = "mine"; S.tours[key] = fresh; render(); const ta = $(".ed-ta"); if (ta) ta.focus(); },
        hint: (b) => { ed.hintShown = !ed.hintShown; b.setAttribute("aria-expanded", String(ed.hintShown)); $("[data-slot=hint]", root).innerHTML = hintHTML((level || D.finale).hint, ed.hintShown); },
        solution: () => { ed.solutionOpen = !ed.solutionOpen || ed.tab !== "sol"; ed.tab = ed.solutionOpen ? "sol" : "mine"; render(); const t = $("[role=tab][aria-selected=true]") || $(".ed-ta"); if (t) t.focus(); },
        tab: (b) => { ed.tab = b.dataset.tab; render(); const t = $(`[role=tab][data-tab="${ed.tab}"]`); if (t) t.focus(); },
      },
    });
    // Arrow keys move between the two tabs, as a tablist does.
    root.addEventListener("keydown", (e) => {
      const t = e.target.closest("[role=tab]");
      if (!t || (e.key !== "ArrowRight" && e.key !== "ArrowLeft")) return;
      e.preventDefault(); ed.tab = ed.tab === "mine" ? "sol" : "mine"; render(); const n = $(`[role=tab][data-tab="${ed.tab}"]`); if (n) n.focus();
    });
  }
  function mountLevel(path) {
    const L = levelByPath[path];
    const ed = S.tours[path];
    const root = $(".level");
    mountBench(root, ed, {
      key: path, H: L.heart, level: L, startId: L.start, expect: { stdout: L.goal }, sharePath: `/tour/${path}`,
      onPass: () => {
        const a = actById[L.act];
        if (levelsOf(a.id).slice(-1)[0] === L) $("[data-slot=actcard]", root).innerHTML = actCardHTML(a);
        paintTittles();
      },
    });
  }

  // ---------------------------------------------------------------- finale
  function viewFinale() {
    const F = D.finale;
    const ed = S.tours.finale || (S.tours.finale = Object.assign(newEditor(F.start), { result: null, fails: 0, tab: "mine" }));
    const steps = D.ritual.steps;
    const ticks = (S.prog.levels.finale && S.prog.levels.finale.steps) || [];
    const cmdBlock = (it, k) => it.command
      ? consoleHTML(`rit-${k}`, `$ ${esc(it.command)}`, (it.stdout + it.stderr).replace(/\n+$/, "") || "(no output)", { note: `exit ${it.exit}`, copy: false })
      : consoleHTML(`rit-${k}`, esc(it.file), it.text.replace(/\n+$/, ""), { copy: false });
    const tick = (n, label) => `<label class="step-tick"><input type="checkbox" data-step="${n}"${ticks.includes(n) ? " checked" : ""}> <span>${label}</span></label>`;
    return `<div class="pg pg--solo finale" data-idp="fin">
      <div class="bench">
        <div class="pg-title"><p class="small"><a href="#/tour">Keep the dots</a> · Finale</p><h1>Keep the dots</h1><p class="lede">${esc(F.prompt)}</p></div>
        <h2 class="part-h">1. In the browser</h2>
        ${benchFor({ ed, idp: "fin", solveId: F.solve, goal: F.goal, hint: F.hint, coach: coachHTML(fill(heartLine(F.heart, ed, null), slots(ed, null))), toolbarPath: "tour/finale.iyi" })}
        <section class="ritual" aria-labelledby="rit-h">
          <h2 class="part-h" id="rit-h">2. On your machine</h2>
          <p>Publish a module that keeps the dots. <code>noktali</code>, dotted, is the worked example; your own idea is better. Every output below is what iyi ${esc(D.version)} printed on ${esc(D.ritual.host)} when we ran these steps, and <code>someone</code> stands for your GitHub name. Tick each step in this browser as you go.</p>
          <ol class="steps">
            ${steps.map((s) => `<li>${tick(s.n, esc(s.title))}${s.items.map((it, k) => cmdBlock(it, `${s.n}-${k}`)).join("")}</li>`).join("")}
            <li>${tick(8, "Push it to a public GitHub repository named for the module, tag it, push the tags, and add the topic <code>iyi</code>")}<p class="small">GitHub's part, so nothing is recorded here. The packs catalog finds public repositories by their <code>iyi.mod</code> and that topic.</p></li>
            <li>${tick(9, "In a fresh project, get it back with <code>iyi get</code>")}<p class="small">Not recorded: proving <code>iyi get</code> end to end needs a real public module, and this mock never publishes a test one.</p></li>
            <li>${tick(10, "Show it on the forum")}</li>
          </ol>
          <div class="published">
            <label for="mod-path">I published it. Its module path:</label>
            <div class="published-row"><input id="mod-path" type="text" inputmode="url" spellcheck="false" autocomplete="off" placeholder="github.com/someone/noktali" value="${esc((S.prog.levels.finale && S.prog.levels.finale.module) || "")}"><button type="button" class="button" data-act="published">Check its shape</button></div>
            <div data-slot="published" aria-live="polite"></div>
          </div>
        </section>
        ${twinLink("/tour/finale")}
      </div>
    </div>`;
  }
  const MOD_SHAPE = /^github\.com\/[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})\/[A-Za-z0-9._-]{1,100}$/;
  function publishedHTML(path) {
    if (!MOD_SHAPE.test(path)) return `<p class="refuse">That is not the shape of a module path. It looks like <code>github.com/&lt;you&gt;/&lt;name&gt;</code>, with no https:// and no trailing slash. Nothing was checked online: this page makes no calls to GitHub or packs.</p>`;
    const title = `Show and tell: ${path}`;
    const body = `I published ${path}, the module I wrote at the end of the try.iyi.dev tour.\n\n    iyi get ${path}\n`;
    const url = `https://forum.iyi.dev/new-topic?title=${encodeURIComponent(title)}&category=community&body=${encodeURIComponent(body)}`;
    return `<p>The shape is right. Only the shape was checked: this page makes no calls to GitHub or packs.</p>
      ${consoleHTML("get-line", "sh · in a fresh project", `iyi get ${path}`)}
      <p class="copy-row"><a class="button button--ghost" href="${esc(url)}" target="_blank" rel="noopener">Post it on the forum</a> <span class="small">A new topic on forum.iyi.dev, filled in and not posted until you press Create Topic there. The link is ${url.length.toLocaleString("en")} characters.</span></p>`;
  }
  function mountFinale() {
    const F = D.finale;
    const ed = S.tours.finale;
    const root = $(".finale");
    mountBench(root, ed, { key: "finale", H: F.heart, level: null, startId: F.start, expect: { stdout: F.goal }, sharePath: "/tour/finale", onPass: paintTittles });
    root.addEventListener("change", (e) => {
      const c = e.target.closest("[data-step]");
      if (!c) return;
      const f = S.prog.levels.finale || (S.prog.levels.finale = { passed: false, source: "", attempts: [] });
      const set = new Set(f.steps || []);
      if (c.checked) set.add(+c.dataset.step); else set.delete(+c.dataset.step);
      f.steps = [...set].sort((a, b) => a - b);
      saveProgress();
    });
    root.addEventListener("click", (e) => {
      if (!e.target.closest("[data-act=published]")) return;
      const v = $("#mod-path").value.trim();
      const f = S.prog.levels.finale || (S.prog.levels.finale = { passed: false, source: "", attempts: [] });
      if (MOD_SHAPE.test(v)) { f.module = v; saveProgress(); }
      $("[data-slot=published]", root).innerHTML = publishedHTML(v);
    });
  }

  // ------------------------------------------------------------ the race
  // A learner's attempts beside an agent's, from a race log (spec F). Each
  // step's outcome is the server's answer for its result id; "by" and the
  // times are only what the link reports.
  const progByRun = Object.fromEntries(Object.entries(D.ids.run).map(([p, id]) => [id, p]));
  function stepOutcome(resultId, goal) {
    const pid = progByRun[resultId];
    if (!pid) return { cls: "expired", label: "result expired", detail: "Result expired. Run it to see it again." };
    const r = R[pid];
    if (r.phase === "compile" && r.exit_code !== 0) return { cls: "compile", label: "did not compile", detail: lastDiag(r).message.split("\n")[0], source: r.source };
    if (r.stdout === goal) return { cls: "pass", label: "passed", detail: r.stdout.split("\n")[0], source: r.source };
    return { cls: "wrong", label: "wrong output", detail: r.stdout.split("\n")[0], source: r.source };
  }
  function laneHTML(title, note, steps, goal, lane) {
    const outs = steps.map((s) => ({ ...s, o: stepOutcome(s.result, goal) }));
    const toPass = outs.findIndex((s) => s.o.cls === "pass");
    const classes = [...new Set(outs.map((s) => s.o.label))];
    return `<section class="lane" aria-labelledby="lane-${lane}-h"><h2 id="lane-${lane}-h">${esc(title)}</h2><p class="small">${note}</p>
      ${outs.length ? `<ol class="race-steps">${outs.map((s, i) => `<li class="race-step ${s.o.cls}" data-i="${i}"><p class="rs-h"><span class="rs-n">${i + 1}</span> <span class="rs-cls">${esc(s.o.label)}</span>${s.at_ms != null && lane === "agent" ? ` <span class="rs-at">at ${(s.at_ms / 1000).toFixed(1)} s, reported by the link</span>` : ""}</p>
        ${s.o.detail ? `<pre tabindex="0" class="rs-detail">${esc(s.o.detail)}</pre>` : ""}${s.o.source ? `<details><summary>The program</summary><pre tabindex="0"><code>${lex(s.o.source)}</code></pre></details>` : ""}</li>`).join("")}</ol>` : `<p class="quiet">No attempts in this browser yet. <a href="#/tour/${D.race.level}">Do the level</a>, then come back.</p>`}
      <dl class="meta race-sum"><div><dt>Attempts</dt><dd>${outs.length}</dd></div><div><dt>Runs to pass</dt><dd>${toPass >= 0 ? toPass + 1 : "not yet"}</dd></div><div><dt>Outcomes hit</dt><dd>${classes.length ? esc(classes.join(", ")) : "none"}</dd></div></dl></section>`;
  }
  function viewRace(path, log) {
    const L = levelByPath[path];
    if (!L) return viewNotFound();
    const agent = log || D.race;
    const mine = ((S.prog.levels[path] && S.prog.levels[path].attempts) || []).map((a) => ({ result: a.result, at_ms: null }));
    return `${hero("Learn · Race", `${esc(L.title)}: you and an agent`, `Your attempts at level ${L.n} beside an agent's. Every outcome is the server's answer for that attempt's result id, not what the link claims.`)}
    <div class="page race">
      <p class="honesty">iyi.dev's race on <a href="https://iyi.dev/agents/">/agents</a> is a replay of a measured result with illustrative code. This one shows real result ids. In this mock, the agent lane is three attempts written for the mock and recorded with iyi ${esc(D.version)}; it is not a live agent.</p>
      <p><button type="button" class="button button--ghost" data-act="replay">Replay</button> <button type="button" class="button button--ghost" data-act="share-race">This race as a link</button></p>
      <div class="lanes">
        ${laneHTML("You", "From this browser's progress.", mine, L.goal, "you")}
        ${laneHTML(`Agent: ${agent.by}`, "From the race link. The label and the times are reported by the link.", agent.steps, L.goal, "agent")}
      </div>
      <p class="small">Back to <a href="#/tour/${L.path}">${esc(L.slug)}</a>, or see what an agent can do on <a href="https://iyi.dev/agents/">iyi.dev/agents</a>: context, check, fix and test.</p>
    </div>`;
  }
  // Plays once when seen; Replay plays it again; reduced motion shows the
  // settled race (iyi.dev's AgentRace rules).
  function playRace(force) {
    const steps = $$(".race-step");
    if (reduced() || (S.racePlayed && !force)) { for (const s of steps) s.classList.add("shown"); return; }
    S.racePlayed = true;
    for (const s of steps) s.classList.remove("shown");
    steps.forEach((s) => setTimeout(() => s.classList.add("shown"), 250 + 450 * +s.dataset.i));
  }

  // ---------------------------------------------------- bring your agent
  function agentPanelHTML(L, collapsed = false) {
    const md = `${D.base}/tour/${L.path}.md`;
    const goalJson = JSON.stringify(L.goal);
    const http = `curl -s ${md}\ncurl -s -X POST ${D.api}/api/v1/run -H 'Content-Type: application/json' \\\n  -d "$(jq -n --rawfile s main.iyi '{source:$s, expect:{stdout:${goalJson.replace(/"/g, '\\"')}}}')" | jq '{check, id}'`;
    const mcp = `claude mcp add --transport http iyi-try ${D.api}/mcp   # levels, runs, explain, guides\nclaude mcp add iyi -- iyi mcp                                     # local: check, fix, context, test, doc`;
    const prompt = `Do level ${L.n} of the iyi tour at ${md}. Check each attempt with run_snippet and the goal's expect until check.passed is true, then call share_link with every attempt as steps and give me the link.`;
    const id = `ag-${L.n}`;
    const inner = `<p>Everything a person does on ${collapsed ? "this level" : `a level, such as level ${L.n} here`}, an agent does over MCP or plain HTTP: read the level as Markdown, check each attempt against the goal, and hand back a race link. No account, no key, no CAPTCHA.</p>
      ${consoleHTML(`${id}-mcp`, "sh · connect over MCP", mcp)}
      <div class="stack">${consoleHTML(`${id}-http`, "sh · or plain HTTP", http)}</div>
      <div class="stack">${consoleHTML(`${id}-prompt`, "a prompt to paste", prompt, { wrap: true })}</div>
      <p class="small">The local <code>iyi mcp</code> server's five tools were measured with iyi ${esc(D.version)}. The remote server has been driven by a scripted client only, so interop with each MCP client is not yet proven. ${L.path === D.race.level ? `<a href="#/tour/${L.path}/race">See a race on this level</a>.` : `The race page shows an agent's attempts beside yours, as on <a href="#/tour/${D.race.level}/race">level ${levelByPath[D.race.level].n}</a>.`}</p>`;
    return collapsed
      ? `<details class="agent-panel"><summary>Bring your agent</summary>${inner}</details>`
      : `<section class="agent-panel" aria-labelledby="agent-h"><h2 id="agent-h">Bring your agent</h2>${inner}</section>`;
  }

  function viewApi() {
    const hello = apiResponse("ex/hello");
    const mcpList = `curl -s ${D.api}/mcp \\\n  -H 'Content-Type: application/json' \\\n  -H 'Mcp-Method: tools/list' \\\n  -d '${jsonStr({ jsonrpc: "2.0", id: 1, method: "tools/list", params: { _meta: { "io.modelcontextprotocol/protocolVersion": "2026-07-28" } } })}'`;
    const mcpCall = `curl -s ${D.api}/mcp \\\n  -H 'Content-Type: application/json' \\\n  -H 'Mcp-Method: tools/call' \\\n  -H 'Mcp-Name: run_snippet' \\\n  -d '${jsonStr({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "run_snippet", arguments: { source: "puts 6 * 7" }, _meta: { "io.modelcontextprotocol/protocolVersion": "2026-07-28" } } })}'`;
    const blocks = [
      ["run", "sh · run a program", curlFor({ source: R["ex/hello"].source })],
      ["check", "sh · check it without running", `curl -s ${D.api}/api/v1/check \\\n  -H 'Content-Type: application/json' \\\n  -d ${shq(jsonStr({ source: R["err/typo"].source }))}`],
      ["explain", "sh · explain what is wrong", `curl -s ${D.api}/api/v1/explain \\\n  -H 'Content-Type: application/json' \\\n  -d ${shq(jsonStr({ source: R["err/unsafe"].source }))}`],
      ["limits", "sh · ask what your limits are", `curl -s ${D.api}/api/v1/limits`],
      ["twin", "sh · read any page as Markdown", `curl -s -H 'Accept: text/markdown' ${D.base}/tour`],
    ];
    return `${hero("Learn and play", "For agents", "Everything a person does here, an agent does with <code>curl</code> or an MCP client: no browser, no CAPTCHA, no account, no key. The limits are the same for both, and every refusal says why in JSON.")}
    <div class="page two">
      <div>
        <section aria-labelledby="a-run"><h2 id="a-run">Run code</h2>
          ${blocks.map(([k, t, c]) => `<div class="stack">${consoleHTML("c-" + k, t, c)}</div>`).join("")}
          <h3>What a run answers</h3><p>Keys always in this order, <code>null</code> when they do not apply. This one is the Merhaba example, recorded.</p>
          ${consoleHTML("c-answer", "json · 200 OK", JSON.stringify(hello, null, 2))}
        </section>
        <section aria-labelledby="a-err"><h2 id="a-err">When it says no</h2>
          <p>Every error is an RFC 9457 problem, <code>application/problem+json</code>. Every <code>type</code> is a page, and every page has a Markdown twin. A 429 or 503 carries <code>Retry-After</code>.</p>
          ${consoleHTML("c-problem", "json · 429 Too Many Requests", JSON.stringify({ type: `${D.base}/problems/rate-limited`, title: "Too many runs from you", status: 429, detail: "Your ten runs in hand are used up. One comes back every 6 seconds.", retry_after: 4 }, null, 2))}
          <p class="copy-row"><a href="#/problems">All ${D.problems.length} problems</a></p>
        </section>
        <section aria-labelledby="a-mcp"><h2 id="a-mcp">MCP</h2>
          <p><code>POST ${D.api}/mcp</code>, streamable HTTP, JSON answers, protocol revision 2026-07-28. Clients on 2025-11-25 and 2025-06-18 are answered too. Same limits as the API, same buckets.</p>
          <table class="prose-table"><thead><tr><th scope="col">Tool</th><th scope="col">Takes</th><th scope="col">Answers</th><th scope="col">Note</th></tr></thead><tbody>
          ${D.mcpTools.map((t) => `<tr><th scope="row"><code>${t.name}</code></th><td><code>${esc(t.input)}</code></td><td>${esc(t.output)}</td><td>${esc(t.note)}</td></tr>`).join("")}</tbody></table>
          ${consoleHTML("c-mcp1", "sh · list the tools", mcpList)}
          <div class="stack">${consoleHTML("c-mcp2", "sh · run a snippet", mcpCall)}</div>
        </section>
      </div>
      <div>
        <section aria-labelledby="a-ep"><h2 id="a-ep">Endpoints</h2>
          <ul class="endpoints">${D.api.map(([m, p, w]) => `<li><span class="m m-${m.toLowerCase()}">${m}</span> <code>${esc(p)}</code><span>${esc(w)}</span></li>`).join("")}</ul>
          <p class="small">Only <code>application/json</code> is accepted. Every answer carries <code>RateLimit-Limit</code>, <code>RateLimit-Remaining</code> and <code>RateLimit-Reset</code>. The whole surface is in <code>/openapi.json</code>, OpenAPI 3.1.</p>
        </section>
        <section aria-labelledby="a-twin"><h2 id="a-twin">Every page in Markdown</h2>
          <p>Add <code>.md</code> to any path, or send <code>Accept: text/markdown</code>. The two answers are the same bytes. A page that only makes sense in a browser, like the editor, documents the API call instead.</p>
          <p><a href="#/agents.md">This page's twin</a>. <a href="#/index.md">The landing page's twin</a>.</p>
        </section>
        <section aria-labelledby="a-llms"><h2 id="a-llms">llms.txt</h2>
          <p>Where to start, for a model. Also <code>/llms-full.txt</code>, <code>/sitemap.xml</code> and <code>/robots.txt</code>.</p>
          ${consoleHTML("c-llms", "llms.txt", D.llmsTxt)}
        </section>
      </div>
    </div>
    ${twinLink("/api")}`;
  }

  function viewAbout() {
    return `${hero("Learn and play", "Limits and privacy", "Your program runs on our server, not in your browser. Here is what it can do there, how much of it everyone gets, and what we keep.")}
    <div class="page about">
      ${D.aboutHtml}
      <section class="about-sec" aria-labelledby="ab-now"><h2 id="ab-now">Your bucket right now</h2><p>In this mock: <span data-slot="tokens"></span> of ${D.limits.bucket} runs in hand. Press Run eleven times in a row in the playground and the eleventh answers <a href="#/problems/rate-limited">rate-limited</a>.</p></section>
      ${twinLink("/about")}
    </div>`;
  }

  function viewProblems() {
    return `${hero("Learn and play", "Problems", "Every error the API answers is one of these, as <code>application/problem+json</code>. The editors show the same ones in words.")}
    <div class="page">
      <table class="prose-table"><thead><tr><th scope="col">Status</th><th scope="col">Code</th><th scope="col">Means</th></tr></thead><tbody>
      ${D.problems.map((p) => `<tr><td><code>${p.status}</code></td><th scope="row"><a href="#/problems/${p.code}"><code>${p.code}</code></a></th><td>${esc(p.title)}</td></tr>`).join("")}</tbody></table>
      ${twinLink("/problems")}
    </div>`;
  }
  function viewProblem(code) {
    const p = D.problems.find((x) => x.code === code); if (!p) return viewNotFound();
    return `${hero(`Problem · ${p.status}`, esc(p.title), esc(p.meaning))}
    <div class="page">
      <p class="small"><a href="#/problems">All problems</a> · <code>${p.code}</code></p>
      <section aria-labelledby="pr-do"><h2 id="pr-do">What to do</h2><p>${esc(p.fix)}</p></section>
      <section aria-labelledby="pr-json"><h2 id="pr-json">As the API answers it</h2>${consoleHTML("pr-body", `json · ${p.status}`, JSON.stringify({ type: `${D.base}/problems/${p.code}`, title: p.title, status: p.status, detail: p.meaning }, null, 2))}</section>
      ${twinLink("/problems/" + code)}
    </div>`;
  }
  function viewTwin(path) {
    const md = twin(path);
    return `${hero("Markdown twin", `<code>${esc(path === "/" ? "/index.md" : path + ".md")}</code>`, `What <code>GET ${esc(path === "/" ? "/index.md" : path + ".md")}</code> answers, <code>Content-Type: text/markdown; charset=utf-8</code>. A request for <code>${esc(path)}</code> with <code>Accept: text/markdown</code> gets the same bytes.`, { actions: `<a class="button button--ghost" href="#${path}">← Back to the page</a>` })}
    <div class="page twin">${consoleHTML("twin-md", "text/markdown", md)}</div>`;
  }
  function viewNotFound() {
    const words = decodeURIComponent(location.hash.replace(/^#\/?(guides\/|tour\/)?/, "")).replace(/[-_/]+/g, " ").toLowerCase().split(/\s+/).filter((t) => t.length >= 3);
    const near = words.length ? searchIndex(words.join(" ")).filter((r) => r.kind !== "text").slice(0, 3) : [];
    return `<div class="missing">
      <div class="missing-copy">
        <p class="eyebrow"><img src="${D.img.mascot80}" alt="" width="20" height="19">Learn and play</p>
        <h1 tabindex="-1">No page here</h1>
        <p>Nothing lives at <code>${esc(location.hash || "#/")}</code>. It may have moved, or the link may have a typo in it.</p>
        ${near.length ? `<p>These share a word with that address:</p><ul>${near.map((r) => `<li><a href="${r.href}">${esc(r.title)}</a></li>`).join("")}</ul>` : ""}
        <p class="hero-actions"><a class="button" href="#/">Start from the first page →</a> <a class="button button--ghost" href="#/play">Open the playground</a></p>
      </div>
      <img src="${D.img.mascot}" alt="The iyi mascot, a red heart, waving" width="628" height="591">
    </div>`;
  }

  // ------------------------------------------------------ sidebar, search
  // One sidebar for the whole site: the story track with its dots, the
  // chapters by part, and the playground's pages. Search covers all three.
  const openParts = new Set();
  const CHEVRON = '<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M6 3.5 10.5 8 6 12.5"></path></svg>';
  function renderTree(current) {
    const segs = current.slice(1).split("/").filter(Boolean);
    const key = ["guides", "tour", "examples", "problems"].includes(segs[0]) ? "#/" + segs.slice(0, 2).join("/") : "#/" + (segs[0] || "");
    const curCh = segs[0] === "guides" && chBySlug[segs[1]];
    if (curCh) openParts.add(curCh.part);
    const cur = (href) => (href === key ? ' aria-current="page"' : "");
    const link = (href, label) => `<li><a href="${href}"${cur(href)}><span class="num"></span><span>${label}</span></a></li>`;
    const level = (l) => `<li><a href="#/tour/${l.path}"${cur("#/tour/" + l.path)}><span class="tittle${passed(l.path) ? " on" : ""}" data-tittle="${l.path}" aria-hidden="true"></span><span>${l.n}. ${esc(l.title)}<span class="visually-hidden">${passed(l.path) ? ", passed" : ""}</span></span></a></li>`;
    const n = passedCount();
    $(".tree").innerHTML = `
      <div class="tree-sec"><ul class="tree-list">${link("#/", "First steps")}</ul></div>
      <div class="tree-sec"><p class="tree-h"><a href="#/tour"${cur("#/tour")}>Keep the dots</a></p>
        <ul class="tree-list">${D.acts.map((a) => `<li class="tree-act">Act ${a.id} · ${esc(a.title)}</li>` + levelsOf(a.id).map(level).join("")).join("")}
          <li><a href="#/tour/finale"${cur("#/tour/finale")}><span class="num"></span><span>Finale</span></a></li></ul>
        <p class="tree-progress"><span data-slot="kept">${n}</span> of ${D.tour.length} dots kept · <button type="button" class="linkish" data-act="progress">Your progress</button></p></div>
      <div class="tree-sec"><p class="tree-h"><a href="#/guides"${cur("#/guides")}>Chapters</a></p>
        ${D.parts.map((p) => {
          const isOpen = openParts.has(p.id);
          return `<div class="part" data-part="${p.id}"><button type="button" class="part-toggle" aria-expanded="${isOpen}" aria-controls="p-${p.id}"><span>${esc(p.title)}<small>part ${p.n} · ${p.chapters.length} chapters</small></span>${CHEVRON}</button>` +
            `<ol id="p-${p.id}"${isOpen ? "" : " hidden"}>${p.chapters.map((s) => { const c = chBySlug[s]; return `<li><a href="#/guides/${s}"${cur("#/guides/" + s)}><span class="num">${c.n}</span><span>${esc(c.title)}</span></a></li>`; }).join("")}</ol></div>`;
        }).join("")}</div>
      <div class="tree-sec"><p class="tree-h">Play</p>
        <ul class="tree-list">${link("#/play", "Playground")}${link("#/examples", "Examples")}${link("#/agents", "For agents")}${link("#/about", "Limits and privacy")}${link("#/problems", "Problems")}
          <li><button type="button" data-act="keymap-global" aria-keyshortcuts="Shift+Slash"><span class="num"></span><span>Keys <kbd>?</kbd></span></button></li></ul></div>`;
  }
  $(".tree").addEventListener("click", (e) => {
    const b = e.target.closest(".part-toggle");
    if (!b) return;
    const id = b.closest(".part").dataset.part;
    const now = b.getAttribute("aria-expanded") !== "true";
    b.setAttribute("aria-expanded", String(now));
    document.getElementById("p-" + id).hidden = !now;
    if (now) openParts.add(id); else openParts.delete(id);
  });

  const drawerBtn = $(".contents-toggle");
  const scrim = $(".scrim");
  const drawerMode = () => getComputedStyle($("#sidebar")).position === "fixed";
  function setDrawer(open, focus = true) {
    // The drawer starts under the bar that opened it, wherever the page is scrolled.
    if (open) document.documentElement.style.setProperty("--drawer-top", Math.max(0, $(".guidebar").getBoundingClientRect().bottom) + "px");
    document.body.classList.toggle("drawer", open);
    drawerBtn.setAttribute("aria-expanded", String(open));
    scrim.hidden = !open;
    if (open && focus) { const c = $('.tree [aria-current="page"]') || $(".tree a"); if (c) c.focus(); }
    else if (!open && focus && drawerMode()) drawerBtn.focus();
  }
  document.addEventListener("click", (e) => {
    if (e.target.closest("[data-act=drawer]")) setDrawer(!document.body.classList.contains("drawer"));
    else if (e.target.closest("[data-act=drawer-close]")) setDrawer(false);
  });

  // Copy on every plain code panel in a chapter.
  document.addEventListener("click", async (e) => {
    const b = e.target.closest("figure.code .copy");
    if (!b) return;
    const fig = b.closest("figure.code");
    const pre = $("pre", fig);
    const raw = pre.innerText;
    const text = fig.dataset.lang === "console" ? raw.split("\n").filter((l) => l.startsWith("$ ")).map((l) => l.slice(2)).join("\n") : raw;
    let ok = false;
    try { await navigator.clipboard.writeText(text); ok = true; } catch { ok = false; }
    if (!ok) { const rg = document.createRange(); rg.selectNodeContents(pre); const s = getSelection(); s.removeAllRanges(); s.addRange(rg); }
    $("#copy-status").textContent = ok ? "Copied." : "Selected. Press Ctrl C or Cmd C to copy.";
    const label = $("span", b); label.textContent = ok ? "Copied" : "Selected";
    setTimeout(() => { label.textContent = "Copy"; }, 1600);
  });

  const FOLD = { "ı": "i", "İ": "i", "ş": "s", "Ş": "s", "ç": "c", "Ç": "c", "ğ": "g", "Ğ": "g", "ö": "o", "Ö": "o", "ü": "u", "Ü": "u", "’": "'" };
  const fold = (s) => Array.from(s, (ch) => { if (FOLD[ch]) return FOLD[ch]; const l = ch.toLowerCase(); return l.length === 1 ? l : ch; }).join("");
  const INDEX = [];
  for (const l of D.tour) INDEX.push({ kind: "level", href: `#/tour/${l.path}`, title: `${l.n}. ${l.title}`, where: `level ${l.n} · act ${l.act}, ${actById[l.act].title}`, hay: fold(l.title + " " + l.prompt + " " + l.slug), weight: 3 });
  INDEX.push({ kind: "level", href: "#/tour/finale", title: "Finale: keep the dots", where: "the end of the track", hay: fold("finale keep the dots publish module " + D.finale.prompt), weight: 3 });
  for (const c of D.chapters) {
    const p = partById[c.part];
    INDEX.push({ kind: "chapter", href: `#/guides/${c.slug}`, title: c.title, where: `chapter ${c.n} · part ${p.n}, ${p.title}`, hay: fold(c.title + " " + c.summary), weight: 3 });
    for (const h of c.headings) INDEX.push({ kind: "heading", href: `#/guides/${c.slug}/${h.id}`, title: h.text, where: `in ${c.title}`, hay: fold(h.text), weight: 2 });
    INDEX.push({ kind: "text", href: `#/guides/${c.slug}`, slug: c.slug, title: c.title, where: "", text: c.text, hay: fold(c.text), weight: 1 });
  }
  for (const e of D.examples) INDEX.push({ kind: "play", href: `#/examples/${e.slug}`, title: e.title, where: `example · ${e.line}`, hay: fold(e.title + " " + e.slug + " " + e.line), weight: 2 });
  for (const [href, title, words] of [["#/play", "Playground", "playground play editor empty run share stdin input format try"], ["#/agents", "For agents", "agents api mcp curl llms markdown twin bring your agent"], ["#/about", "Limits and privacy", "limits privacy progress storage kept sandbox"], ["#/problems", "Problems", "problems errors rate limited busy budget"]])
    INDEX.push({ kind: "play", href, title, where: "page", hay: fold(title + " " + words), weight: 2 });
  function searchIndex(q) {
    const terms = fold(q).split(/\s+/).filter(Boolean);
    if (!terms.length) return [];
    const out = [];
    for (const it of INDEX) {
      if (!terms.every((t) => it.hay.includes(t))) continue;
      let score = it.weight * 10;
      if (fold(it.title).startsWith(terms[0])) score += 5;
      if (terms.every((t) => fold(it.title).includes(t))) score += 8;
      out.push({ ...it, score });
    }
    out.sort((a, b) => b.score - a.score);
    const seen = new Set(out.filter((r) => r.kind === "chapter" || r.kind === "heading").map((r) => r.href.split("/").slice(0, 3).join("/")));
    return out.filter((r) => r.kind !== "text" || (!seen.has(r.href) && seen.add(r.href)));
  }
  function markup(text, q) {
    const terms = fold(q).split(/\s+/).filter(Boolean);
    const f = fold(text);
    const hits = [];
    for (const t of terms) { let i = f.indexOf(t); while (i >= 0) { hits.push([i, i + t.length]); i = f.indexOf(t, i + t.length); } }
    hits.sort((a, b) => a[0] - b[0]);
    let out = "", at = 0;
    for (const [s, e] of hits) { if (s < at) continue; out += esc(text.slice(at, s)) + "<mark>" + esc(text.slice(s, e)) + "</mark>"; at = e; }
    return out + esc(text.slice(at));
  }
  function snippet(text, q) {
    const t = fold(q).split(/\s+/).filter(Boolean)[0];
    const i = fold(text).indexOf(t);
    let s = Math.max(0, i - 50), e = Math.min(text.length, i + 100);
    if (s > 0) { const sp = text.indexOf(" ", s); if (sp > 0 && sp < i) s = sp + 1; }
    if (e < text.length) { const sp = text.lastIndexOf(" ", e); if (sp > i + t.length) e = sp; }
    return (s > 0 ? "\u2026" : "") + text.slice(s, e).trim() + (e < text.length ? "\u2026" : "");
  }
  const form = $(".search");
  const input = $("#q");
  const results = $("#results");
  let active = -1;
  function closeResults() {
    results.hidden = true;
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
    active = -1;
  }
  function showResults() {
    const q = input.value.trim();
    if (!q) { closeResults(); return; }
    const found = searchIndex(q).slice(0, 14);
    active = found.length ? 0 : -1;
    if (!found.length) results.innerHTML = `<p>Nothing in the guide matches \u201c${esc(q)}\u201d.</p>`;
    else {
      const groups = [["level", "story track"], ["chapter", "chapters"], ["heading", "sections"], ["play", "playground and pages"], ["text", "in the text"]];
      let html = "", n = 0;
      for (const [kind, label] of groups) {
        const g = found.filter((r) => r.kind === kind);
        if (!g.length) continue;
        html += `<p class="group" role="presentation">${label}</p>`;
        for (const r of g) {
          const sub = r.kind === "text" ? markup(snippet(r.text, q), q) : esc(r.where);
          html += `<a class="result" role="option" id="r-${n}" href="${r.href}" aria-selected="false"><span class="r-title">${markup(r.title, q)}</span><span class="r-where">${sub}</span></a>`;
          n++;
        }
      }
      results.innerHTML = html;
    }
    results.hidden = false;
    input.setAttribute("aria-expanded", "true");
    highlightResult();
  }
  function highlightResult() {
    results.querySelectorAll(".result").forEach((a, i) => a.setAttribute("aria-selected", String(i === active)));
    if (active >= 0) {
      input.setAttribute("aria-activedescendant", "r-" + active);
      const a = document.getElementById("r-" + active);
      if (a) a.scrollIntoView({ block: "nearest" });
    } else input.removeAttribute("aria-activedescendant");
  }
  input.addEventListener("input", showResults);
  input.addEventListener("focus", () => { if (input.value.trim()) showResults(); });
  input.addEventListener("keydown", (e) => {
    const n = results.querySelectorAll(".result").length;
    if (e.key === "ArrowDown" && n) { e.preventDefault(); active = (active + 1) % n; highlightResult(); }
    else if (e.key === "ArrowUp" && n) { e.preventDefault(); active = (active - 1 + n) % n; highlightResult(); }
    else if (e.key === "Escape") { if (!results.hidden) closeResults(); else { input.value = ""; input.blur(); } }
    else if (e.key === "Enter") { e.preventDefault(); form.dispatchEvent(new SubmitEvent("submit", { bubbles: true, cancelable: true })); }
  });
  // Enter submits the form. In a Relic, the page-level handler raises the
  // submit event the sandbox would otherwise swallow.
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const a = document.getElementById("r-" + Math.max(active, 0));
    if (!a) return;
    const h = a.getAttribute("href");
    input.value = "";
    input.blur();
    closeResults();
    if (location.hash === h) dispatchEvent(new HashChangeEvent("hashchange")); else location.hash = h;
  });
  results.addEventListener("mousedown", (e) => { if (e.target.closest(".result")) e.preventDefault(); });
  document.addEventListener("click", (e) => { if (!form.contains(e.target)) closeResults(); });
  document.addEventListener("keydown", (e) => {
    const t = e.target;
    const typing = t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable);
    if (e.key === "/" && !typing && !e.metaKey && !e.ctrlKey && !e.altKey && !$("dialog[open]")) {
      e.preventDefault();
      if (drawerMode()) setDrawer(true, false);
      input.focus();
      input.select();
    } else if (e.key === "Escape" && document.body.classList.contains("drawer")) setDrawer(false);
  });

  // -------------------------------------------------------------- router
  // A loaded link: its program goes into the page's editor, not run; a
  // progress code asks before it marks anything; a race log is checked for
  // shape. Anything that cannot be read says why, once.
  function sharedEditor(text, fallbackId) {
    return { ...newEditor(fallbackId), source: text, stdin: "", origin: "shared", programId: recordFor(text, "") || fallbackId, result: null, explain: null, problem: null, check: null, fails: 0, tab: "mine", showInput: false };
  }
  async function consumeFragment(path, P) {
    const parts = path.split("/").filter(Boolean);
    if (P.has("src")) {
      const r = await decodePayload(P.get("src"), "program");
      if (r.why) S.notice = r.why;
      else {
        let stdin = "";
        if (P.has("in")) { const i = await decodePayload(P.get("in"), "input"); if (i.why) S.notice = i.why; else stdin = i.text; }
        const L = parts[0] === "tour" && levelByPath[parts[1]];
        const ed = sharedEditor(r.text, L ? L.start : parts[1] === "finale" ? D.finale.start : "play/blank");
        if (stdin) { ed.stdin = stdin; ed.showInput = true; ed.programId = recordFor(r.text, stdin) || ed.programId; }
        if (L) S.tours[L.path] = ed;
        else if (parts[0] === "tour" && parts[1] === "finale") S.tours.finale = ed;
        else S.play = ed;
      }
    }
    if (P.has("p")) {
      const r = decodeProgress(P.get("p"));
      if (r.why) S.notice = r.why; else S.pendingMerge = r.levels;
    }
    if (P.has("log") && parts[2] === "race") {
      const r = await decodePayload(P.get("log"), "race log");
      let log = null;
      try { log = r.text != null ? JSON.parse(r.text) : null; } catch { log = null; }
      const ok = log && log.v === 1 && log.level === parts[1] && typeof log.by === "string" && log.by.length <= 40 && Array.isArray(log.steps) && log.steps.length <= 20 &&
        log.steps.every((s) => s && typeof s.source === "string" && s.source.length <= 65536 && typeof s.result === "string" && Number.isFinite(s.at_ms));
      if (ok) S.raceLog = { path: parts[1], log };
      else S.notice = r.why || "This race link is not a race log for this level, so its lane is not shown.";
    }
  }
  async function render() {
    let h = location.hash || "#/";
    // try.iyi.dev redirects here: /#src=... lands in the playground, and
    // /tour#p=... on the track, arriving as a bare fragment.
    if (/^#(src|in|p|log)=/.test(h)) h = (h.startsWith("#p=") ? "#/tour?" : "#/play?") + h.slice(1);
    const qAt = h.indexOf("?");
    let path = (qAt < 0 ? h.slice(1) : h.slice(1, qAt)) || "/";
    const P = params(qAt < 0 ? "" : h.slice(qAt + 1));
    if (P.has("src") && path === "/") path = "/play";
    if (P.size && h !== S.consumedShare) {
      S.consumedShare = h;
      await consumeFragment(path, P);
      // A sandboxed frame may refuse to rewrite its URL; the page still works.
      if (!P.has("log")) { try { history.replaceState(null, "", "#" + path); } catch { /* keep the address */ } }
    }
    if (path === "/index.md") path = "/.md";
    const isTwin = path.endsWith(".md");
    const base = isTwin ? (path === "/.md" ? "/" : path.slice(0, -3)) : path;
    const parts = base.split("/").filter(Boolean);
    let html, title, mount = null, mode = "learn", wide = false, where = "";
    if (isTwin) { html = viewTwin(base); title = "Markdown twin"; mode = ""; where = "Markdown twin"; }
    else if (base === "/") { html = viewLanding(); title = "Learn iyi"; mount = mountLanding; wide = true; where = "First steps"; }
    else if (parts[0] === "play") { html = viewPlay(); title = "Playground"; mount = mountPlay; mode = "play"; wide = true; where = "Playground"; }
    else if (parts[0] === "track.json") { html = viewTrackJSON(); title = "track.json"; mode = ""; where = "For agents"; }
    else if (parts[0] === "examples" && parts[1]) { html = viewExample(parts[1]); title = exBySlug[parts[1]]?.title || "Not found"; mode = "play"; where = "Playground · Examples"; }
    else if (parts[0] === "examples") { html = viewExamples(); title = "Examples"; mode = "play"; where = "Playground · Examples"; }
    else if (parts[0] === "tour" && parts[1] === "finale") { html = viewFinale(); title = "Finale: keep the dots"; mount = mountFinale; where = "Keep the dots · Finale"; }
    else if (parts[0] === "tour" && parts[1] && parts[2] === "race") {
      const log = S.raceLog && S.raceLog.path === parts[1] ? S.raceLog.log : null;
      html = viewRace(parts[1], log); title = "Race"; mount = () => playRace(false); where = "Keep the dots · Race";
    }
    else if (parts[0] === "tour" && parts[1]) {
      const L = levelByPath[parts[1]];
      html = viewLevel(parts[1]); title = L ? `Level ${L.n}: ${L.title}` : "Not found";
      if (L) { mount = () => mountLevel(parts[1]); where = `Keep the dots · Level ${L.n} of ${D.tour.length}`; }
    }
    else if (parts[0] === "tour") { html = viewTour(); title = "Keep the dots"; where = "Keep the dots"; }
    else if (parts[0] === "guides" && parts[1] && chBySlug[parts[1]]) {
      const c = chBySlug[parts[1]];
      html = viewChapter(parts[1]); title = c.title; where = `Chapter ${c.n} · ${c.title}`;
      mount = () => { if (mountChapter(parts[1], parts[2])) S.anchored = true; };
    }
    else if (parts[0] === "guides" && !parts[1]) { html = viewGuides(); title = "The chapters"; where = "The chapters"; }
    else if (parts[0] === "agents") { html = viewApi(); title = "For agents"; mode = ""; where = "For agents"; }
    else if (parts[0] === "about") { html = viewAbout(); title = "Limits and privacy"; mode = ""; where = "Limits and privacy"; }
    else if (parts[0] === "problems" && parts[1]) { html = viewProblem(parts[1]); title = parts[1]; mode = ""; where = "Problems"; }
    else if (parts[0] === "problems") { html = viewProblems(); title = "Problems"; mode = ""; where = "Problems"; }
    else { html = viewNotFound(); title = "Not found"; mode = ""; }
    const main = $("#main");
    main.innerHTML = (S.notice ? `<p class="link-notice" role="status">${esc(S.notice)}</p>` : "") + html;
    S.notice = "";
    main.dataset.route = isTwin ? "twin" : (parts[0] || "landing");
    document.body.classList.toggle("wide-main", wide);
    document.body.dataset.view = isTwin ? "twin" : (parts[0] || "landing");
    document.title = `${title}: iyi guides`;
    // The masthead says which half of the site you are in: Learn or Playground.
    for (const a of $$("#site-nav a[data-mode]")) a.setAttribute("aria-current", a.dataset.mode === mode ? "page" : "false");
    $(".guidebar-play").setAttribute("aria-current", mode === "play" ? "page" : "false");
    $("[data-slot=where]").textContent = where;
    renderTree("#" + base);
    $("#twin-foot").href = "#" + (base === "/" ? "/index" : base) + ".md";
    $("#twin-foot").textContent = (base === "/" ? "/index" : base) + ".md";
    S.anchored = false;
    if (mount) mount();
    paintBucket();
    S.navOpen = false; paintNav();
    setDrawer(false, false);
    closeResults();
    // Move focus to the page's heading on navigation, not on first load.
    if (S.lastHash && S.lastHash !== location.hash && !S.anchored) {
      const h1 = $("#main h1");
      if (h1) { h1.setAttribute("tabindex", "-1"); h1.focus({ preventScroll: true }); }
      window.scrollTo(0, 0);
    }
    S.lastHash = location.hash;
    if (S.pendingMerge) { const l = S.pendingMerge; S.pendingMerge = null; askMerge(l); }
  }
  function viewTrackJSON() {
    return `${hero("For agents", "<code>/track.json</code>", "The track as data: acts, levels, goals, starters and chapters. <code>list_levels</code> over MCP answers the same.")}
    <div class="page">${consoleHTML("track-json", "application/json", JSON.stringify(D.track, null, 1))}</div>`;
  }
  // "Open in the playground" links carry the example to load.
  document.addEventListener("click", (e) => {
    const a = e.target.closest("a[data-open]");
    if (a) S.play = newEditor(exBySlug[a.dataset.open].program);
  }, true);
  window.addEventListener("hashchange", render);
  setInterval(paintBucket, 1000);
  applyTheme();
  render();
})();
