// Progressive enhancement for the static programs in the guides.
(function (root) {
  "use strict";

  const MAX_TEXT = 65536;
  const MAX_FRAGMENT = 8192;
  const MAX_IMPORT = 1024 * 1024;
  const STORE_KEY = "iyi:try:progress";
  const SCRATCH_KEY = "iyi:try:scratch";
  const RESULT_ID = /^r_[a-z2-7]{26}$/;
  const encoder = new TextEncoder();
  const size = (value) => encoder.encode(value).length;
  const isRecord = (value) => value !== null && typeof value === "object" && !Array.isArray(value);

  function base64url(bytes) {
    let binary = "";
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  function unbase64url(value) {
    if (typeof value !== "string" || !/^[A-Za-z0-9_-]*$/.test(value) || value.length % 4 === 1) throw new TypeError("Invalid base64url");
    let binary;
    try { binary = atob(value.replace(/-/g, "+").replace(/_/g, "/")); } catch { throw new TypeError("Invalid base64url"); }
    const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
    if (base64url(bytes) !== value) throw new TypeError("Noncanonical base64url");
    return bytes;
  }

  async function inflateCapped(bytes, cap = MAX_TEXT) {
    const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
    const chunks = [];
    let length = 0;
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        length += value.length;
        if (length > cap) {
          try { await reader.cancel(); } catch { /* The stream may already be closed. */ }
          throw new RangeError("Decoded text is too large");
        }
        chunks.push(value);
      }
    } finally {
      reader.releaseLock();
    }
    const result = new Uint8Array(length);
    let offset = 0;
    for (const chunk of chunks) { result.set(chunk, offset); offset += chunk.length; }
    return result;
  }

  async function encodePayload(text) {
    if (typeof text !== "string" || size(text) > MAX_TEXT) throw new RangeError("Text exceeds 65,536 bytes");
    const stream = new Blob([encoder.encode(text)]).stream().pipeThrough(new CompressionStream("deflate-raw"));
    const encoded = "v1." + base64url(new Uint8Array(await new Response(stream).arrayBuffer()));
    if (encoded.length > MAX_FRAGMENT) throw new RangeError("Link exceeds 8,192 characters");
    return encoded;
  }

  async function decodePayload(value, what = "program") {
    if (typeof value !== "string" || value.length > MAX_FRAGMENT) return { why: "This link's " + what + " is too long to open." };
    let bytes, legacy = false;
    try {
      if (value.startsWith("v1.")) bytes = unbase64url(value.slice(3));
      else if (what === "program") { bytes = unbase64url(value); legacy = true; }
      else throw new TypeError("Missing version");
    } catch { return { why: "This link's " + what + " has an invalid format." }; }
    let raw;
    try {
      if (!legacy) raw = await inflateCapped(bytes);
      else if (bytes[0] === 0) {
        raw = bytes.subarray(1);
        if (raw.length > MAX_TEXT) throw new RangeError("Decoded text is too large");
      } else if (bytes[0] === 1) raw = await inflateCapped(bytes.subarray(1));
      else return { why: "This link's " + what + " uses an unknown codec." };
    } catch (error) {
      return { why: error instanceof RangeError ? "This link's " + what + " expands beyond 65,536 bytes." : "This link's " + what + " could not be decompressed." };
    }
    try { return { text: new TextDecoder("utf-8", { fatal: true }).decode(raw) }; }
    catch { return { why: "This link's " + what + " is not valid UTF-8." }; }
  }

  function encodeProgress(progress, ids, version) {
    if (!Number.isInteger(version) || version < 1 || version > 255) throw new TypeError("Invalid progress version");
    const bytes = new Uint8Array(1 + Math.ceil(ids.length / 8));
    bytes[0] = version;
    ids.forEach((id, index) => {
      if (progress.levels[id] && progress.levels[id].passed === true) bytes[1 + (index >> 3)] |= 1 << (index & 7);
    });
    return "v1." + base64url(bytes);
  }

  function decodeProgress(value, ids, version) {
    let bytes;
    try {
      if (typeof value !== "string" || value.length > MAX_FRAGMENT || !value.startsWith("v1.")) throw new TypeError("Invalid progress");
      bytes = unbase64url(value.slice(3));
    } catch { return { why: "This progress link has an invalid format. Nothing was marked." }; }
    if (bytes[0] !== version) return { why: "This progress link uses a different level order. Nothing was marked." };
    if (bytes.length !== 1 + Math.ceil(ids.length / 8) || (ids.length % 8 && (bytes[bytes.length - 1] >> (ids.length % 8)))) {
      return { why: "This progress link has invalid level data. Nothing was marked." };
    }
    return { levels: ids.filter((id, index) => Boolean(bytes[1 + (index >> 3)] & (1 << (index & 7)))) };
  }

  function emptyProgress() { return { v: 1, levels: Object.create(null), exercises: Object.create(null) }; }

  function cleanProgress(value, ids) {
    const out = emptyProgress();
    if (!isRecord(value) || value.v !== 1 || !isRecord(value.levels)) return out;
    const known = new Set([...ids, "finale"]);
    for (const [id, item] of Object.entries(value.levels)) {
      if (!known.has(id) || !isRecord(item)) continue;
      const source = typeof item.source === "string" && size(item.source) <= MAX_TEXT ? item.source : "";
      const level = { passed: item.passed === true, source, source_saved: item.source_saved === true || (item.source_saved !== false && !!source), attempts: [] };
      if (Array.isArray(item.attempts)) {
        level.attempts = item.attempts.filter((a) => isRecord(a) && RESULT_ID.test(a.result) && Number.isFinite(a.at_ms) && a.at_ms >= 0).slice(-20).map((a) => ({ result: a.result, at_ms: a.at_ms }));
      }
      if (id === "finale") {
        if (Array.isArray(item.steps)) level.steps = [...new Set(item.steps.filter((n) => Number.isInteger(n) && n >= 1 && n <= 10))].sort((a, b) => a - b);
        if (typeof item.module === "string" && size(item.module) <= 200) level.module = item.module;
      }
      out.levels[id] = level;
    }
    return out;
  }

  function validateImport(text, ids) {
    if (typeof text !== "string" || size(text) > MAX_IMPORT) return { why: "The progress file exceeds 1 MiB." };
    let value;
    try { value = JSON.parse(text); } catch { return { why: "The progress file is not valid JSON." }; }
    if (!isRecord(value) || value.format !== "iyi-try-progress" || value.version !== 1 || !isRecord(value.levels)) {
      return { why: "This is not a version 1 iyi progress file." };
    }
    const known = new Set([...ids, "finale"]);
    const levels = Object.create(null);
    let ignored = 0;
    for (const [id, item] of Object.entries(value.levels)) {
      if (!known.has(id)) { ignored++; continue; }
      if (!isRecord(item) || (item.passed !== undefined && typeof item.passed !== "boolean") ||
          (item.source !== undefined && (typeof item.source !== "string" || size(item.source) > MAX_TEXT)) ||
          (item.source_saved !== undefined && typeof item.source_saved !== "boolean") ||
          (item.source_saved === true && typeof item.source !== "string")) {
        return { why: "A level in the progress file has invalid data. Nothing was imported." };
      }
      const level = { passed: item.passed === true, source: item.source || "", source_saved: item.source_saved === true || (item.source_saved !== false && !!item.source) };
      if (id === "finale") {
        if (item.steps !== undefined && (!Array.isArray(item.steps) || item.steps.some((n) => !Number.isInteger(n) || n < 1 || n > 10))) return { why: "The finale steps are invalid. Nothing was imported." };
        if (item.module !== undefined && (typeof item.module !== "string" || size(item.module) > 200)) return { why: "The finale module is invalid. Nothing was imported." };
        if (item.steps) level.steps = [...new Set(item.steps)].sort((a, b) => a - b);
        if (item.module) level.module = item.module;
      }
      levels[id] = level;
    }
    return { levels, ignored };
  }

  function classifyOutcome(result) {
    if (!isRecord(result)) return "problem";
    if (result.timed_out === true) return "timeout";
    if (result.phase === "compile" && (result.mode === "run" || result.exit_code !== 0)) return "compile";
    if (result.stdout_truncated === true || result.stderr_truncated === true) return "truncated";
    if (result.mode === "run" && result.phase === "run" && isRecord(result.check)) return result.check.passed === true ? "pass" : "wrong";
    if (result.mode === "explain") return "explain";
    return "ran";
  }

  function successfulRun(result) {
    return isRecord(result) && result.mode === "run" && result.phase === "run" && result.exit_code === 0 &&
      result.timed_out !== true && result.stdout_truncated !== true && result.stderr_truncated !== true && !result.signal;
  }

  function firstDifference(got, expected) {
    const a = String(got).split("\n"), b = String(expected).split("\n");
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
      if (a[i] !== b[i]) return { line: i + 1, got: a[i] === undefined ? "(nothing)" : a[i], expected: b[i] === undefined ? "(nothing)" : b[i] };
    }
    return null;
  }

  function byteColumnOffset(source, line, column) {
    const lines = source.split("\n");
    const index = Math.max(0, Math.min(lines.length - 1, Number.isFinite(line) ? Math.floor(line) - 1 : 0));
    let offset = 0;
    for (let i = 0; i < index; i++) offset += lines[i].length + 1;
    const target = Math.max(0, Number.isFinite(column) ? Math.floor(column) - 1 : 0);
    let bytes = 0;
    for (const character of lines[index]) {
      const code = character.codePointAt(0);
      const width = code <= 0x7f ? 1 : code <= 0x7ff ? 2 : code <= 0xffff ? 3 : 4;
      if (bytes + width > target) break;
      bytes += width;
      offset += character.length;
    }
    return offset;
  }

  function validateRaceLog(value, level) {
    if (!isRecord(value) || value.v !== 1 || value.level !== level || typeof value.by !== "string" || value.by.length > 40 ||
        !Array.isArray(value.steps) || value.steps.length > 20) return null;
    const steps = [];
    for (const step of value.steps) {
      if (!isRecord(step) || typeof step.source !== "string" || size(step.source) > MAX_TEXT || typeof step.result !== "string" || !RESULT_ID.test(step.result) ||
          !Number.isFinite(step.at_ms) || step.at_ms < 0) return null;
      steps.push({ source: step.source, result: step.result, at_ms: step.at_ms });
    }
    return { v: 1, level, by: value.by, steps };
  }

  function raceOutcome(result, expected, exitCode) {
    if (!isRecord(result)) return "unavailable";
    if (result.timed_out === true) return "timeout";
    if (result.phase === "compile") return "compile";
    if (result.stdout_truncated === true || result.stderr_truncated === true) return "truncated";
    if (result.phase !== "run") return "unavailable";
    return result.stdout === expected && (exitCode === null || result.exit_code === exitCode) ? "pass" : "wrong";
  }

  function stepStates(ran, read, passed, outcome) {
    return [
      ran || passed ? "Passed" : "Not run",
      read || passed ? "Passed" : "Not yet",
      passed ? "Passed" : outcome === "compile" || outcome === "wrong" ? "Failed" : "Not yet"
    ];
  }

  function validModulePath(value) {
    return typeof value === "string" && /^github\.com\/[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})\/[A-Za-z0-9._-]{1,100}$/.test(value);
  }

  const helpers = { MAX_TEXT, MAX_FRAGMENT, MAX_IMPORT, RESULT_ID, base64url, unbase64url, inflateCapped, encodePayload, decodePayload, encodeProgress, decodeProgress, cleanProgress, validateImport, classifyOutcome, successfulRun, firstDifference, byteColumnOffset, validateRaceLog, raceOutcome, stepStates, validModulePath };
  if (typeof module !== "undefined" && module.exports) module.exports = helpers;
  if (!root.document) return;

  const document = root.document;
  const nav = document.querySelector("nav[data-track][data-progress-version]");
  const ids = nav ? Array.from(nav.querySelectorAll("a[data-level-id]"), (a) => a.dataset.levelId) : [];
  const progressVersion = nav ? Number(nav.dataset.progressVersion) : 1;
  const controls = [];
  const scratchViews = [];
  const editors = [];
  let nextId = 0;
  let busy = false;
  let progress = emptyProgress();
  let scratch = { source: "", stdin: "" };

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }
  function button(label, action, className = "iyi-button iyi-button--ghost") {
    const node = element("button", className, label);
    node.type = "button";
    if (action) node.dataset.act = action;
    return node;
  }
  function loadStorage() {
    try {
      const saved = root.localStorage.getItem(STORE_KEY);
      if (saved && size(saved) <= MAX_IMPORT) progress = cleanProgress(JSON.parse(saved), ids);
    } catch { /* Storage can be unavailable or contain an older value. */ }
    try {
      const saved = root.sessionStorage.getItem(SCRATCH_KEY);
      if (saved && size(saved) <= MAX_IMPORT) {
        const value = JSON.parse(saved);
        if (isRecord(value) && typeof value.source === "string" && typeof value.stdin === "string" && size(value.source) <= MAX_TEXT && size(value.stdin) <= MAX_TEXT) scratch = { source: value.source, stdin: value.stdin };
      }
    } catch { /* Scratch remains available for this page. */ }
  }
  function saveProgress() {
    try {
      let serialized = JSON.stringify(progress);
      if (size(serialized) > MAX_IMPORT) {
        const copy = cleanProgress(progress, ids);
        for (const item of Object.values(copy.levels)) {
          if (size(serialized) <= MAX_IMPORT) break;
          if (item.passed && item.source_saved) { item.source = ""; item.source_saved = false; serialized = JSON.stringify(copy); }
        }
      }
      if (size(serialized) <= MAX_IMPORT) root.localStorage.setItem(STORE_KEY, serialized);
    } catch { /* Progress remains available while this page is open. */ }
  }
  function saveScratch() {
    if (size(scratch.source) > MAX_TEXT || size(scratch.stdin) > MAX_TEXT) return;
    try { root.sessionStorage.setItem(SCRATCH_KEY, JSON.stringify(scratch)); } catch { /* Scratch remains available on this page. */ }
  }
  function levelState(id) {
    if (!progress.levels[id]) progress.levels[id] = { passed: false, source: "", source_saved: false, attempts: [] };
    return progress.levels[id];
  }
  function paintProgress() {
    document.querySelectorAll("[data-tittle]").forEach((dot) => {
      const passed = !!(progress.levels[dot.dataset.tittle] && progress.levels[dot.dataset.tittle].passed);
      dot.classList.toggle("on", passed);
    });
    const count = ids.filter((id) => progress.levels[id] && progress.levels[id].passed).length;
    document.querySelectorAll('[data-slot="kept"]').forEach((node) => { node.textContent = String(count); });
    document.querySelectorAll("[data-progress-summary]").forEach((node) => { node.textContent = count + " of " + ids.length + " levels marked passed in this browser."; });
    document.querySelectorAll("[data-actcard]").forEach((node) => {
      node.hidden = !(progress.levels[node.dataset.actcard] && progress.levels[node.dataset.actcard].passed);
    });
    document.querySelectorAll("[data-tour-status]").forEach((node) => {
      if (progress.levels[node.dataset.tourStatus] && progress.levels[node.dataset.tourStatus].passed) {
        node.textContent = "dot kept"; node.classList.remove("todo");
      }
    });
    paintRitual();
    for (const view of editors) if (view.mode === "lesson") paintLevelSteps(view.owner);
  }
  function paintLevelSteps(owner) {
    const list = document.querySelector("[data-level-steps]");
    if (!list || list.dataset.levelSteps !== owner.id) return;
    const passed = !!(progress.levels[owner.id] && progress.levels[owner.id].passed);
    const states = stepStates(owner.ranOnce, owner.readOnce, passed, owner.lastOutcome);
    list.querySelectorAll("li").forEach((item, index) => {
      const state = states[index];
      item.classList.toggle("pass", state === "Passed");
      item.classList.toggle("fail", state === "Failed");
      item.querySelector(".st-state").textContent = state;
    });
  }
  function paintFrontSteps(owner) {
    const list = document.querySelector("[data-front-steps]");
    if (!list) return;
    list.querySelectorAll("li").forEach((item, index) => {
      const done = owner.frontStage > index;
      item.classList.toggle("pass", done);
      item.querySelector(".st-state").textContent = done ? "Passed" : index === 0 ? "Not run" : "Not yet";
    });
  }
  function paintRitual() {
    const ritual = document.querySelector("[data-finale-ritual]");
    if (!ritual) return;
    const state = progress.levels.finale || {};
    ritual.querySelectorAll("[data-ritual-step]").forEach((box) => { box.checked = (state.steps || []).includes(Number(box.dataset.ritualStep)); });
    const input = ritual.querySelector("#mod-path");
    if (input && document.activeElement !== input) input.value = state.module || "";
  }
  function installRitual() {
    const ritual = document.querySelector("[data-finale-ritual]");
    if (!ritual) return;
    ritual.addEventListener("change", (event) => {
      const box = event.target.closest("[data-ritual-step]");
      if (!box) return;
      const state = levelState("finale"), steps = new Set(state.steps || []), n = Number(box.dataset.ritualStep);
      if (box.checked) steps.add(n); else steps.delete(n);
      state.steps = [...steps].sort((a, b) => a - b); saveProgress();
    });
    ritual.querySelector('[data-act="check-module"]').addEventListener("click", () => {
      const value = ritual.querySelector("#mod-path").value.trim(), result = ritual.querySelector("[data-module-result]");
      result.replaceChildren();
      if (!validModulePath(value)) { message(result, "Use a module path like github.com/someone/noktali, without https:// or a trailing slash. Nothing was checked online.", "refuse"); return; }
      levelState("finale").module = value; saveProgress();
      message(result, "The path has the right shape. Nothing was checked online.");
      const pre = element("pre", "", "iyi get " + value); pre.tabIndex = 0; result.appendChild(pre);
      const url = new URL("https://forum.iyi.dev/new-topic");
      url.searchParams.set("title", "Show and tell: " + value);
      url.searchParams.set("category", "community");
      url.searchParams.set("body", "I published " + value + ", the module I wrote at the end of the iyi tour.\n\n    iyi get " + value + "\n");
      const link = element("a", "iyi-button iyi-button--ghost", "Post it on the forum"); link.href = url.href; link.target = "_blank"; link.rel = "noopener"; result.appendChild(link);
    });
    paintRitual();
  }
  function setBusy(value) {
    busy = value;
    controls.forEach((node) => { node.disabled = value; });
  }

  function apiURL(path) {
    const meta = document.querySelector('meta[name="iyi-api-base"]');
    const configured = meta ? (meta.getAttribute("content") || "").trim() : "";
    const base = new URL(configured || "/", root.location.origin);
    if (base.origin !== root.location.origin || base.username || base.password || base.search || base.hash) throw new Error("The API base must be a same-origin path without a query or fragment.");
    base.pathname = base.pathname.replace(/\/+$/, "") + "/api/v1/" + path;
    return base.href;
  }
  function retrySeconds(body, response) {
    if (isRecord(body) && typeof body.retry_after === "number" && Number.isFinite(body.retry_after) && body.retry_after >= 0) return Math.ceil(body.retry_after);
    const header = response.headers.get("Retry-After");
    if (!header) return null;
    if (/^\d+$/.test(header)) return Number(header);
    const time = Date.parse(header);
    return Number.isFinite(time) ? Math.max(0, Math.ceil((time - Date.now()) / 1000)) : null;
  }
  function problemCode(body) {
    if (!isRecord(body) || typeof body.type !== "string") return "problem";
    const path = body.type.split(/[?#]/, 1)[0].replace(/\/+$/, "");
    const code = path.slice(path.lastIndexOf("/") + 1);
    return /^[a-z0-9-]+$/.test(code) ? code : "problem";
  }
  function setStatus(view, text) {
    view.status.textContent = text;
    view.state.textContent = text;
  }
  function showRecorded(view, visible) {
    if (view.mode !== "lesson") return;
    view.owner.recordedVisible = visible;
    if (view.owner.recorded) view.owner.recorded.hidden = !visible || view.owner.active !== "mine";
  }
  function message(parent, text, className = "quiet") { parent.appendChild(element("p", className, text)); }
  function stream(parent, label, text, truncated) {
    const box = element("div", "stream " + label.toLowerCase());
    box.appendChild(element("h3", "", label + (truncated ? " (truncated)" : "")));
    if (text) { const pre = element("pre", "", text); pre.tabIndex = 0; box.appendChild(pre); }
    else message(box, "Nothing on " + label.toLowerCase() + ".", "none");
    parent.appendChild(box);
  }
  function addLocation(parent, view, diagnostic) {
    const line = Number.isInteger(diagnostic.line) && diagnostic.line > 0 ? diagnostic.line : 1;
    const column = Number.isInteger(diagnostic.column) && diagnostic.column > 0 ? diagnostic.column : 1;
    const loc = button("main.iyi:" + line + ":" + column, "goto", "loc");
    loc.addEventListener("click", () => {
      const offset = byteColumnOffset(view.textarea.value, line, column);
      view.textarea.focus();
      view.textarea.setSelectionRange(offset, offset);
    });
    parent.appendChild(loc);
  }
  function addDiagnostics(parent, view, result, snapshot) {
    if (!Array.isArray(result.diagnostics) || !result.diagnostics.length) return;
    const box = element("div", "diags");
    box.appendChild(element("h3", "", "Diagnostics"));
    const list = element("ol");
    for (const diagnostic of result.diagnostics) {
      if (!isRecord(diagnostic)) continue;
      const item = element("li");
      const contents = element("div");
      contents.appendChild(element("p", "msg", typeof diagnostic.message === "string" ? diagnostic.message : "Compiler diagnostic"));
      addLocation(contents, view, diagnostic);
      if (Array.isArray(diagnostic.spec) && diagnostic.spec.length) contents.appendChild(element("p", "spec-ref", "SPEC " + diagnostic.spec.filter((x) => typeof x === "string").join(", ")));
      if (result.mode === "explain" && Array.isArray(diagnostic.spec_sections)) {
        for (const section of diagnostic.spec_sections) {
          if (!isRecord(section)) continue;
          const spec = element("div", "spec");
          const title = [section.id, section.title].filter((x) => typeof x === "string" && x).join(", ");
          spec.appendChild(element("p", "spec-h", "SPEC " + title));
          if (typeof section.excerpt === "string") spec.appendChild(element("blockquote", "", section.excerpt));
          if (typeof section.url === "string") {
            try {
              const url = new URL(section.url, root.location.origin);
              if (url.protocol === "https:" || url.protocol === "http:") {
                const link = element("a", "", "Read the specification");
                link.href = url.href; link.rel = "noopener noreferrer"; spec.appendChild(link);
              }
            } catch { /* A diagnostic's link is optional. */ }
          }
          contents.appendChild(spec);
        }
      }
      if (result.mode === "explain" && typeof diagnostic.fixed_source === "string" && size(diagnostic.fixed_source) <= MAX_TEXT) {
        const suggestion = element("details", "fix");
        const summary = element("summary", "", "Suggested program");
        const preview = element("pre", "diff", diagnostic.fixed_source); preview.tabIndex = 0;
        suggestion.append(summary, preview); contents.appendChild(suggestion);
        const apply = button("Apply the fix", "apply", "b-apply");
        apply.addEventListener("click", () => {
          if (view.textarea.value !== snapshot.source) { setStatus(view, "The program changed since Explain. Explain it again before applying a fix."); return; }
          view.textarea.value = diagnostic.fixed_source;
          view.textarea.dispatchEvent(new Event("input", { bubbles: true }));
          setStatus(view, "Fix applied. Run it to see the result.");
          const offset = byteColumnOffset(view.textarea.value, diagnostic.line, diagnostic.column);
          view.textarea.focus(); view.textarea.setSelectionRange(offset, offset);
        });
        contents.appendChild(apply);
      }
      item.appendChild(contents); list.appendChild(item);
    }
    box.appendChild(list); parent.appendChild(box);
  }
  function clearTimer(view) {
    if (view.timer) { clearInterval(view.timer); view.timer = null; }
  }
  function showProblem(view, body, response, action, snapshot) {
    clearTimer(view);
    view.body.replaceChildren();
    const code = problemCode(body);
    const problem = element("div", "problem");
    problem.dataset.code = code;
    const title = isRecord(body) && typeof body.title === "string" ? body.title : "Request failed";
    problem.appendChild(element("h3", "", title));
    if (isRecord(body) && typeof body.detail === "string") message(problem, body.detail, "p-fix");
    const delay = retrySeconds(body, response);
    if (delay !== null && Number.isSafeInteger(delay)) {
      const until = Date.now() + delay * 1000;
      const countdown = element("p", "retry");
      const retry = button("Try again", "retry");
      retry.addEventListener("click", () => perform(view, action));
      problem.append(countdown, retry);
      const tick = () => {
        const left = Math.max(0, Math.ceil((until - Date.now()) / 1000));
        countdown.textContent = left ? "Try again in " + left + (left === 1 ? " second." : " seconds.") : "You can try again now.";
        retry.disabled = left > 0;
        if (!left) clearTimer(view);
      };
      tick();
      if (Date.now() < until) view.timer = setInterval(tick, 1000);
    }
    view.body.appendChild(problem);
    const fallback = ["busy", "rate-limited", "daily-budget-exhausted", "runner-unavailable", "runner-timeout", "guides-unavailable"].includes(code);
    const untouched = view.textarea.value === view.owner.original && view.stdin.value === "" && snapshot.source === view.owner.original && snapshot.stdin === "";
    showRecorded(view, fallback && untouched);
    setStatus(view, title + "." + (delay !== null ? " Retry is available after the stated delay." : ""));
    if (view.mode === "lesson") coach(view.owner, "problem", { retry: delay === null ? "" : String(delay) });
  }
  function coach(owner, outcome, slots = {}) {
    const template = owner.cell.querySelector('template[data-heart="' + outcome + '"]') || document.querySelector('template[data-heart-generic="' + outcome + '"]');
    if (!template) return;
    const text = template.content.textContent.replace(/\{(version|n|got_line|expected_line|line|column|headline|retry)\}/g, (_, key) => String(slots[key] === undefined ? "" : slots[key]));
    owner.coachLine.textContent = text;
  }
  function renderResult(view, result, snapshot) {
    clearTimer(view);
    view.body.replaceChildren();
    showRecorded(view, false);
    const outcome = classifyOutcome(result);
    const changed = view.textarea.value !== snapshot.source || view.stdin.value !== snapshot.stdin;
    if (changed) message(view.body, "This result is for the program submitted before the latest edit.");
    const summary = element("dl", "meta");
    for (const [key, value] of [["Mode", result.mode], ["Phase", result.phase], ["Exit", result.exit_code === null || result.exit_code === undefined ? "none" : result.exit_code]]) {
      const row = element("div"); row.append(element("dt", "", key), element("dd", "", String(value === undefined ? "unknown" : value))); summary.appendChild(row);
    }
    view.body.appendChild(summary);
    if (result.mode === "run") {
      if (result.timed_out === true) message(view.body, "The run timed out. Output below may be incomplete.", "limit-note");
      if (result.stdout_truncated === true || result.stderr_truncated === true) message(view.body, "The runner truncated output.", "limit-note");
      stream(view.body, "Stdout", typeof result.stdout === "string" ? result.stdout : "", result.stdout_truncated === true);
      if (result.stderr || result.stderr_truncated) stream(view.body, "Stderr", typeof result.stderr === "string" ? result.stderr : "", result.stderr_truncated === true);
      message(view.body, result.cached ? "Cached result returned by the server." : "Result returned by the server.", "prov");
    } else if (result.mode === "check") message(view.body, "Check compiles the program without running it.");
    else if (result.mode === "explain") message(view.body, "Explain checks the program without running it.");
    else if (result.mode === "format") message(view.body, changed ? "The editor changed while formatting, so the result was not applied." : "Formatting finished.");
    addDiagnostics(view.body, view, result, snapshot);
    const goal = view.owner.expected;
    let difference = null;
    if (result.mode === "run" && goal && isRecord(result.check)) {
      if (outcome === "pass" && !changed) message(view.body, "Passed. The result matches the goal.", "verdict pass");
      else if (outcome === "wrong") {
        difference = firstDifference(typeof result.stdout === "string" ? result.stdout : "", goal.stdout);
        if (difference) {
          const verdict = element("div", "verdict");
          message(verdict, "Line " + difference.line + " of the output differs.");
          const wanted = element("pre", "", "Wanted: " + difference.expected + "\nGot: " + difference.got); wanted.tabIndex = 0; verdict.appendChild(wanted); view.body.appendChild(verdict);
        } else message(view.body, "The result did not match the goal's exit code.", "verdict");
      }
    }
    const labels = { timeout: "Timed out", compile: "Did not compile", truncated: "Output truncated", wrong: "Not yet", pass: changed ? "Earlier program passed" : "Passed", explain: "Explained", ran: result.mode === "check" ? "Checked" : result.mode === "format" ? "Formatted" : "Ran" };
    setStatus(view, labels[outcome] || "Result received");
    const diag = Array.isArray(result.diagnostics) && result.diagnostics.find(isRecord);
    if (view.mode === "lesson") {
      // A heart line about what a program printed belongs to a run; Check and
      // Format leave the line as it was.
      const heartOutcome = outcome === "ran" && result.mode !== "run" ? result.mode : outcome;
      const frontOutcome = view.owner.kind === "front" && !changed && successfulRun(result) && view.owner.frontStage
        ? (view.owner.frontStage === 1 ? "first" : "second") : heartOutcome;
      coach(view.owner, frontOutcome, { version: result.version || "", n: view.owner.id && progress.levels[view.owner.id] ? progress.levels[view.owner.id].attempts.length : 0, got_line: difference ? difference.got : "", expected_line: difference ? difference.expected : "", line: diag ? diag.line : "", column: diag ? diag.column : "", headline: diag && typeof diag.message === "string" ? diag.message.split("\n")[0] : "" });
    }
  }

  async function perform(view, action) {
    if (busy) { setStatus(view, "Another request is still in progress."); return; }
    const snapshot = { source: view.textarea.value, stdin: view.stdin.value };
    if (size(snapshot.source) > MAX_TEXT || size(snapshot.stdin) > MAX_TEXT) { setStatus(view, "Source and input must each fit within 65,536 bytes."); return; }
    let endpoint;
    try { endpoint = apiURL(action); } catch (error) { setStatus(view, error.message); return; }
    const payload = { source: snapshot.source };
    if (snapshot.stdin) payload.stdin = snapshot.stdin;
    if (action === "run" && view.mode === "lesson" && view.owner.expected) payload.expect = view.owner.expected;
    setBusy(true); clearTimer(view); showRecorded(view, false); view.body.replaceChildren();
    message(view.body, action === "run" ? "Running..." : "Working..."); setStatus(view, action === "run" ? "Running" : "Working");
    const abort = new AbortController();
    const timeout = setTimeout(() => abort.abort(), 30000);
    try {
      const response = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, application/problem+json" }, body: JSON.stringify(payload), signal: abort.signal });
      let body;
      try { body = await response.json(); } catch { body = null; }
      if (response.status !== 200) { showProblem(view, body, response, action, snapshot); return; }
      if (!isRecord(body) || body.mode !== action) { view.body.replaceChildren(); message(view.body, "The server returned an unexpected response."); setStatus(view, "Unexpected response"); return; }
      const unchanged = view.textarea.value === snapshot.source && view.stdin.value === snapshot.stdin;
      if (view.mode === "lesson" && view.owner.kind === "front" && unchanged && successfulRun(body)) {
        if (view.owner.frontStage === 0) {
          view.owner.frontStage = 1;
          view.owner.frontFirstSource = snapshot.source;
        } else if (view.owner.frontStage === 1 && snapshot.source !== view.owner.frontFirstSource) {
          view.owner.frontStage = 2;
          if (view.owner.coachAction) view.owner.coachAction.hidden = false;
        }
        paintFrontSteps(view.owner);
      }
      if (action === "format" && unchanged && typeof body.formatted === "string" && size(body.formatted) <= MAX_TEXT) {
        view.textarea.value = body.formatted;
        view.textarea.dispatchEvent(new Event("input", { bubbles: true }));
        snapshot.source = body.formatted;
      }
      if (action === "run" && view.mode === "lesson" && view.owner.id && (view.owner.kind === "level" || view.owner.kind === "finale")) {
        const state = levelState(view.owner.id);
        if (typeof body.id === "string" && RESULT_ID.test(body.id)) {
          state.attempts.push({ result: body.id, at_ms: Date.now() });
          state.attempts = state.attempts.slice(-20);
        }
        if (unchanged && classifyOutcome(body) === "pass" && isRecord(body.check) && body.check.passed === true) {
          state.passed = true;
          // paintProgress reveals only the card for the level that passed.
        }
        saveProgress(); paintProgress();
      }
      if (view.mode === "lesson" && view.owner.kind === "level") {
        const owner = view.owner;
        const outcome = classifyOutcome(body);
        if (action === "run") {
          owner.ranOnce = true;
          if (owner.failSource !== undefined && snapshot.source !== owner.failSource) owner.readOnce = true;
          if (outcome === "compile" || outcome === "wrong") owner.failSource = snapshot.source;
          owner.lastOutcome = unchanged ? outcome : "";
        }
        if (action === "explain") owner.readOnce = true;
        paintLevelSteps(owner);
      }
      renderResult(view, body, snapshot);
    } catch (error) {
      view.body.replaceChildren();
      message(view.body, error && error.name === "AbortError" ? "The request timed out before a response arrived. You can try again." : "The request or response could not be completed. You can try again.");
      setStatus(view, "No server result");
    } finally { clearTimeout(timeout); setBusy(false); }
  }

  function paintEditor(view) {
    const source = view.textarea.value;
    view.highlight.textContent = source + "\n";
    const lines = source.split("\n");
    view.gutter.replaceChildren(...lines.map((_, index) => element("span", "", String(index + 1))));
    view.editor.style.setProperty("--lines", String(lines.length));
    view.editor.style.setProperty("--cols", String(Math.max(40, ...lines.map((line) => line.length + 2))));
  }
  function updateScratch(view) {
    scratch = { source: view.textarea.value, stdin: view.stdin.value };
    for (const other of scratchViews) {
      if (other === view) continue;
      other.textarea.value = scratch.source; other.stdin.value = scratch.stdin; paintEditor(other);
      if (scratch.stdin) { other.stdinWrap.hidden = false; other.actions.input.setAttribute("aria-expanded", "true"); }
      clearTimer(other); other.body.replaceChildren(); message(other.body, "Edited. Press Run to see a result."); setStatus(other, "Edited");
    }
    saveScratch();
  }
  function editChanged(view) {
    paintEditor(view); clearTimer(view); view.body.replaceChildren();
    message(view.body, "Edited. Press Run to see a result."); setStatus(view, "Edited"); showRecorded(view, false);
    if (view.mode === "scratch") updateScratch(view);
    else if (view.owner.id && (view.owner.kind === "level" || view.owner.kind === "finale")) {
      if (size(view.textarea.value) <= MAX_TEXT) { const state = levelState(view.owner.id); state.source = view.textarea.value; state.source_saved = true; saveProgress(); }
    }
  }
  function indent(textarea, more) {
    const value = textarea.value;
    const start = value.lastIndexOf("\n", textarea.selectionStart - 1) + 1;
    let end = value.indexOf("\n", textarea.selectionEnd); if (end < 0) end = value.length;
    const replacement = value.slice(start, end).split("\n").map((line) => more ? "  " + line : line.replace(/^ {1,2}/, "")).join("\n");
    textarea.setRangeText(replacement, start, end, "select");
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
  }
  function makeEditor(owner, mode, initial, input) {
    const prefix = "learn-" + (++nextId);
    const sheet = element("div", "pg-card ed-sheet"); sheet.dataset.ed = prefix;
    const head = element("div", "source-head");
    const path = element("span", "path");
    path.appendChild(document.createTextNode(mode === "scratch" ? "scratch.iyi " : "main.iyi "));
    const state = element("span", "state", "Ready"); path.appendChild(state); head.appendChild(path); sheet.appendChild(head);
    const bar = element("div", "bar");
    const toolbar = element("div", "bar-actions toolbar"); toolbar.setAttribute("role", "toolbar"); toolbar.setAttribute("aria-label", "Program"); toolbar.setAttribute("aria-controls", prefix + "-ta");
    const actions = {};
    for (const [action, label] of [["run", "Run"], ["check", "Check"], ["explain", "Explain"], ["format", "Format"], ["share", "Share"], ["input", "Input"]]) {
      const b = button(label, action, action === "run" ? "iyi-button iyi-button--brand run" : "iyi-button iyi-button--ghost");
      if (action === "run") b.setAttribute("aria-keyshortcuts", "Control+Enter Meta+Enter");
      if (["run", "check", "explain", "format"].includes(action)) controls.push(b);
      actions[action] = b; toolbar.appendChild(b);
    }
    if (mode === "lesson" && owner.solution) { actions.solution = button("Show me", "solution"); actions.solution.setAttribute("aria-pressed", "false"); toolbar.insertBefore(actions.solution, actions.format); }
    else if (mode === "lesson" && owner.recorded) { actions.solution = button("Show me", "solution"); toolbar.insertBefore(actions.solution, actions.format); }
    if (mode === "lesson" && owner.hint) { actions.hint = button("Hint", "hint"); actions.hint.setAttribute("aria-expanded", "false"); toolbar.insertBefore(actions.hint, actions.format); }
    if (mode === "lesson") { actions.reset = button("Start over", "reset"); toolbar.insertBefore(actions.reset, actions.share); }
    toolbar.addEventListener("keydown", (event) => {
      if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
      const all = Array.from(toolbar.querySelectorAll("button:not(:disabled)")); const index = all.indexOf(document.activeElement);
      if (index < 0) return;
      event.preventDefault();
      const next = event.key === "Home" ? 0 : event.key === "End" ? all.length - 1 : (index + (event.key === "ArrowRight" ? 1 : all.length - 1)) % all.length;
      all[next].focus();
    });
    bar.appendChild(toolbar); sheet.appendChild(bar);
    const panes = element("div", "panes"), listing = element("div", "pane-listing"), scroll = element("div", "ed-scroll"), ed = element("div", "ed");
    const gutter = element("div", "gutter"); gutter.setAttribute("aria-hidden", "true");
    const edBody = element("div", "ed-body"), highlight = element("pre", "ed-hl"); highlight.setAttribute("aria-hidden", "true");
    const ta = element("textarea", "ed-ta"); ta.id = prefix + "-ta"; ta.value = initial; ta.setAttribute("aria-label", mode === "scratch" ? "Scratch program" : "Your program");
    ta.setAttribute("aria-describedby", prefix + "-keys"); ta.setAttribute("aria-keyshortcuts", "Control+Enter Meta+Enter Control+BracketRight Control+BracketLeft Escape");
    ta.maxLength = MAX_TEXT; ta.spellcheck = false; ta.autocapitalize = "off"; ta.autocomplete = "off"; ta.setAttribute("autocorrect", "off"); ta.wrap = "off";
    edBody.append(highlight, ta); ed.append(gutter, edBody); scroll.appendChild(ed); listing.appendChild(scroll);
    const stdinWrap = element("div", "stdin-wrap"); stdinWrap.id = prefix + "-stdin-wrap"; stdinWrap.hidden = !input;
    const stdinLabel = element("label", "", "Input, read by STDIN.gets"); stdinLabel.htmlFor = prefix + "-stdin";
    const stdin = element("textarea", "stdin"); stdin.id = prefix + "-stdin"; stdin.value = input; stdin.maxLength = MAX_TEXT; stdin.rows = 3; stdin.spellcheck = false;
    stdinWrap.append(stdinLabel, stdin); listing.appendChild(stdinWrap); actions.input.setAttribute("aria-expanded", String(!stdinWrap.hidden)); actions.input.setAttribute("aria-controls", stdinWrap.id);
    const output = element("section", "pane-output out"); output.setAttribute("aria-labelledby", prefix + "-out-h"); output.tabIndex = 0;
    const outHead = element("div", "out-head"), outTitle = element("h2", "", "Output"); outTitle.id = prefix + "-out-h";
    const status = element("p", "status", "Not run yet"); status.setAttribute("role", "status"); status.setAttribute("aria-live", "polite"); status.dataset.slot = "status";
    outHead.append(outTitle, status); const body = element("div", "out-body"); body.dataset.slot = "body"; message(body, "Press Run to run this program.");
    output.append(outHead, body); panes.append(listing, output); sheet.appendChild(panes);
    const keys = element("p", "small keys", "Ctrl or Cmd and Enter runs. Ctrl ] indents, Ctrl [ outdents. Tab leaves the editor; Escape goes to the buttons."); keys.id = prefix + "-keys";
    const container = element("div"); container.append(sheet, keys);
    const view = { owner, mode, container, sheet, textarea: ta, stdin, stdinWrap, status, state, body, highlight, gutter, editor: ed, actions, timer: null };
    editors.push(view); if (mode === "scratch") scratchViews.push(view);
    if (mode === "scratch") installExamplePicker(view);
    for (const action of ["run", "check", "explain", "format"]) actions[action].addEventListener("click", () => perform(view, action));
    actions.share.addEventListener("click", () => share(view));
    actions.input.addEventListener("click", () => { stdinWrap.hidden = !stdinWrap.hidden; actions.input.setAttribute("aria-expanded", String(!stdinWrap.hidden)); if (!stdinWrap.hidden) stdin.focus(); });
    if (actions.hint) actions.hint.addEventListener("click", () => { owner.hintBox.hidden = !owner.hintBox.hidden; actions.hint.setAttribute("aria-expanded", String(!owner.hintBox.hidden)); });
    if (actions.solution) actions.solution.addEventListener("click", () => {
      if (owner.solution) { owner.solutionTab.hidden = false; actions.solution.setAttribute("aria-pressed", "true"); selectTab(owner, "sol", true); }
      else { showRecorded(view, true); setStatus(view, "Showing recorded output. No program was run."); }
    });
    if (actions.reset) actions.reset.addEventListener("click", () => {
      if ((ta.value !== owner.original || stdin.value) && !root.confirm("Replace your current program and input with the original?")) return;
      ta.value = owner.original; stdin.value = ""; ta.dispatchEvent(new Event("input", { bubbles: true })); ta.focus();
    });
    ta.addEventListener("input", () => editChanged(view)); stdin.addEventListener("input", () => editChanged(view));
    ta.addEventListener("keydown", (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key === "Enter") { event.preventDefault(); perform(view, "run"); }
      else if (event.ctrlKey && !event.metaKey && (event.key === "]" || event.key === "[")) { event.preventDefault(); indent(ta, event.key === "]"); }
      else if (event.key === "Escape") { event.preventDefault(); actions.run.focus(); }
      else if (event.key === "Enter" && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey) {
        event.preventDefault(); const before = ta.value.slice(0, ta.selectionStart); const line = before.slice(before.lastIndexOf("\n") + 1);
        ta.setRangeText("\n" + (/^\s*/.exec(line) || [""])[0], ta.selectionStart, ta.selectionEnd, "end"); ta.dispatchEvent(new Event("input", { bubbles: true }));
      }
    });
    paintEditor(view);
    return view;
  }
  function selectTab(owner, name, focus) {
    owner.active = name;
    for (const [key, tab] of Object.entries(owner.tabs)) {
      const selected = key === name;
      tab.setAttribute("aria-selected", String(selected)); tab.tabIndex = selected ? 0 : -1;
      owner.panels[key].hidden = !selected;
    }
    owner.coach.hidden = name === "scratch" || !owner.hearted;
    if (owner.recorded) owner.recorded.hidden = name !== "mine" || !owner.recordedVisible;
    if (focus) owner.tabs[name].focus();
  }
  function makeTab(owner, key, label, panel) {
    const tab = button(label, "ptab", ""); tab.id = owner.prefix + "-tab-" + key; tab.dataset.tab = key; tab.setAttribute("role", "tab"); tab.setAttribute("aria-controls", owner.prefix + "-panel-" + key);
    panel.id = owner.prefix + "-panel-" + key; panel.classList.add("panel"); panel.setAttribute("role", "tabpanel"); panel.setAttribute("aria-labelledby", tab.id);
    tab.addEventListener("click", () => selectTab(owner, key, false));
    owner.tabs[key] = tab; owner.panels[key] = panel; owner.tablist.appendChild(tab); owner.wrapper.appendChild(panel);
    return tab;
  }
  function enhanceCell(cell) {
    const kind = cell.dataset.kind;
    if (!["front", "level", "finale", "run", "fails", "predict", "challenge", "example"].includes(kind)) return;
    const figure = cell.querySelector("figure.code");
    const source = figure && figure.querySelector("code.language-iyi");
    if (!figure || !source) return;
    const original = source.textContent;
    const goal = cell.querySelector(".expect pre.output[data-expected] code") || cell.querySelector(".expect pre.output code");
    let expected = null;
    if (goal && ["level", "finale", "challenge"].includes(kind)) {
      expected = { stdout: goal.textContent };
      if (cell.hasAttribute("data-expect-exit") && /^-?\d+$/.test(cell.dataset.expectExit)) expected.exit_code = Number(cell.dataset.expectExit);
    }
    const solutionNode = cell.querySelector("details.solution figure.code code");
    const hintNode = cell.querySelector("template[data-hint]");
    const id = kind === "finale" ? (cell.dataset.levelId || "finale") : cell.dataset.levelId || "";
    const stored = id && progress.levels[id] && progress.levels[id].source_saved ? progress.levels[id].source : original;
    const owner = { cell, kind, id, original, expected, solution: solutionNode ? solutionNode.textContent : "", hint: hintNode ? hintNode.content.textContent : "", recorded: cell.querySelector(".recorded"), recordedVisible: false, tabs: {}, panels: {}, active: "mine", prefix: "learn-cell-" + (++nextId), frontStage: 0, frontFirstSource: null };
    // Only a cell with heart lines gets the heart; a chapter's other cells do not.
    owner.hearted = !!cell.querySelector("template[data-heart]");
    owner.wrapper = element("div", "learn-editor");
    owner.coach = element("div", kind === "front" ? "coach coach--front" : "coach");
    owner.coach.dataset.slot = "coach"; owner.coach.setAttribute("aria-live", "polite");
    const mascot = document.querySelector('meta[name="iyi-mascot"]');
    if (mascot && mascot.getAttribute("content")) {
      try {
        const imageURL = new URL(mascot.getAttribute("content"), root.location.href);
        if (imageURL.origin === root.location.origin && (imageURL.protocol === "https:" || imageURL.protocol === "http:")) {
          const image = element("img", "coach-heart"); image.src = imageURL.href; image.alt = ""; image.width = 64; image.height = 60;
          owner.coach.appendChild(image);
        }
      } catch { /* A missing mascot does not stop the editor. */ }
    }
    const bubble = element("div", "bubble");
    owner.coachLine = element("p", "bubble-line"); bubble.appendChild(owner.coachLine);
    if (kind === "front" && nav) {
      const firstLevel = nav.querySelector("a[data-level-id]");
      if (firstLevel) {
        const target = new URL(firstLevel.href, root.location.href);
        if (target.origin === root.location.origin) {
          owner.coachAction = element("p", "bubble-action"); owner.coachAction.hidden = true;
          const link = element("a", "iyi-button iyi-button--brand", "Start level 1"); link.href = target.href;
          owner.coachAction.appendChild(link); bubble.appendChild(owner.coachAction);
        }
      }
    }
    owner.coach.appendChild(bubble); owner.wrapper.appendChild(owner.coach);
    owner.tablist = element("div", "tabs"); owner.tablist.setAttribute("role", "tablist"); owner.tablist.setAttribute("aria-label", "Editors"); owner.wrapper.appendChild(owner.tablist);
    owner.lesson = makeEditor(owner, "lesson", stored, "");
    const minePanel = element("div"); minePanel.appendChild(owner.lesson.container); makeTab(owner, "mine", "Your program", minePanel);
    if (owner.solution) {
      const panel = element("div"), card = element("div", "pg-card"), heading = element("div", "source-head", "Solution"), pre = element("pre", "ed-static");
      pre.tabIndex = 0; pre.setAttribute("aria-label", "The solution"); pre.appendChild(element("code", "", owner.solution)); card.append(heading, pre); panel.appendChild(card);
      owner.solutionTab = makeTab(owner, "sol", "Solution", panel); owner.solutionTab.hidden = true;
    }
    const scratchView = makeEditor(owner, "scratch", scratch.source, scratch.stdin);
    const scratchPanel = element("div", "scratch"); scratchPanel.appendChild(scratchView.container); makeTab(owner, "scratch", "Scratch", scratchPanel);
    owner.scratch = scratchView;
    owner.hintBox = element("div", "hint", owner.hint); owner.hintBox.hidden = true; owner.wrapper.appendChild(owner.hintBox);
    owner.tablist.addEventListener("keydown", (event) => {
      if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
      const tabs = Object.entries(owner.tabs).filter(([, tab]) => !tab.hidden); const current = tabs.findIndex(([, tab]) => tab === document.activeElement);
      if (current < 0) return; event.preventDefault();
      const index = event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1 : (current + (event.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length;
      selectTab(owner, tabs[index][0], true);
    });
    figure.hidden = true;
    const staticSolution = cell.querySelector("details.solution"); if (staticSolution && owner.solution) staticSolution.hidden = true;
    figure.after(owner.wrapper);
    const start = cell.dataset.startTab === "scratch" || (kind === "front" && root.location.pathname === "/play") ? "scratch" : "mine";
    selectTab(owner, start, false); coach(owner, "open");
    if (kind === "level") paintLevelSteps(owner);
    return owner;
  }

  function dialog(title, id) {
    const d = element("dialog", "dlg"); if (id) d.id = id;
    const head = element("div", "dlg-head"); const h = element("h2", "", title); h.id = (id || "dialog-" + (++nextId)) + "-title"; d.setAttribute("aria-labelledby", h.id);
    const close = button("Close", "close", "dlg-x"); close.addEventListener("click", () => d.close()); head.append(h, close);
    const body = element("div", "dlg-body"); d.append(head, body); document.body.appendChild(d);
    d.addEventListener("close", () => d.remove(), { once: true });
    return { dialog: d, body };
  }
  function copyButton(textarea) {
    const copy = button("Copy link", "copy");
    copy.addEventListener("click", async () => {
      try { await navigator.clipboard.writeText(textarea.value); copy.textContent = "Copied"; }
      catch { textarea.focus(); textarea.select(); copy.textContent = "Selected, copy the text"; }
    });
    return copy;
  }
  async function share(view) {
    const { dialog: d, body } = dialog("Share this program", "dlg-share");
    message(body, "The program is in the link. Opening it loads code and runs nothing.");
    try {
      const src = await encodePayload(view.textarea.value);
      const input = view.stdin.value ? await encodePayload(view.stdin.value) : "";
      const path = view.mode === "scratch" ? "/play" : view.owner.cell.dataset.sharePath || root.location.pathname;
      const url = new URL(path, root.location.origin);
      if (url.origin !== root.location.origin) throw new Error("The share path must be on this site.");
      url.hash = "src=" + src + (input ? "&in=" + input : "");
      const label = element("label", "", "Link"); label.htmlFor = "share-url";
      const field = element("textarea", "copy-src"); field.id = "share-url"; field.readOnly = true; field.rows = 3; field.value = url.href;
      body.append(label, field, copyButton(field));
    } catch (error) { message(body, error instanceof RangeError ? "This program or input is too long for a share link. Copy the text instead." : "This browser could not create the link.", "refuse"); }
    const imageMeta = document.querySelector(view.mode === "scratch" ? 'meta[name="iyi-scratch-card"]' : 'meta[property="og:image"]');
    if (imageMeta && imageMeta.getAttribute("content")) {
      try {
        const imageURL = new URL(imageMeta.getAttribute("content"), root.location.href);
        if (imageURL.origin === root.location.origin && (imageURL.protocol === "http:" || imageURL.protocol === "https:")) {
          const figure = element("figure", "og-card");
          const image = element("img"); image.src = imageURL.href; image.alt = "Preview of the shared link's card"; image.width = 1200;
          const caption = element("figcaption", "small", "Code stays in the link fragment and is not on this card.");
          figure.append(image, caption); body.appendChild(figure);
        }
      } catch { /* A missing or invalid preview does not prevent sharing. */ }
    }
    d.showModal();
  }
  function exportProgress() {
    const levels = Object.create(null);
    for (const [id, item] of Object.entries(progress.levels)) levels[id] = { passed: item.passed, source: item.source, source_saved: item.source_saved, ...(item.steps ? { steps: item.steps } : {}), ...(item.module ? { module: item.module } : {}) };
    return JSON.stringify({ format: "iyi-try-progress", version: 1, levels, exercises: {} }, null, 2);
  }
  function mergeImport(imported) {
    if (!root.confirm("Merge the levels and code from this progress file into this browser?")) return false;
    const conflicts = Object.entries(imported.levels).filter(([id, item]) => item.source_saved && progress.levels[id] && progress.levels[id].source_saved && item.source !== progress.levels[id].source);
    const replace = conflicts.length ? root.confirm("Replace the existing code for " + conflicts.length + (conflicts.length === 1 ? " level" : " levels") + " with the file's code?") : false;
    for (const [id, item] of Object.entries(imported.levels)) {
      const current = levelState(id); current.passed = current.passed || item.passed;
      if (item.source_saved && (!current.source_saved || current.source === item.source || replace)) { current.source = item.source; current.source_saved = true; }
      if (item.steps) current.steps = [...new Set([...(current.steps || []), ...item.steps])].sort((a, b) => a - b);
      if (item.module && (!current.module || replace)) current.module = item.module;
    }
    saveProgress(); paintProgress();
    for (const view of editors) {
      if (view.mode !== "lesson" || !view.owner.id || !imported.levels[view.owner.id]) continue;
      const importedSource = imported.levels[view.owner.id].source;
      if (imported.levels[view.owner.id].source_saved && progress.levels[view.owner.id].source === importedSource && view.textarea.value !== importedSource) {
        view.textarea.value = importedSource; view.textarea.dispatchEvent(new Event("input", { bubbles: true }));
      }
    }
    return true;
  }
  function openProgress() {
    const { dialog: d, body } = dialog("Your progress", "dlg-progress");
    const summary = element("p"); summary.dataset.progressSummary = ""; body.appendChild(summary); paintProgress();
    message(body, "A progress link carries marked levels, not code. Opening it asks before merging.");
    let encoded;
    try { encoded = encodeProgress(progress, ids, progressVersion); } catch { encoded = ""; }
    if (encoded) {
      const label = element("label", "", "Progress link"); label.htmlFor = "prog-url";
      const field = element("textarea", "copy-src"); field.id = "prog-url"; field.readOnly = true; field.rows = 2; field.value = new URL("/tour#p=" + encoded, root.location.origin).href;
      body.append(label, field, copyButton(field));
    }
    body.appendChild(element("h3", "", "As a file"));
    const json = exportProgress();
    const fileURL = URL.createObjectURL(new Blob([json], { type: "application/json" }));
    const download = element("a", "iyi-button iyi-button--brand", "Download my progress"); download.href = fileURL; download.download = "iyi-progress.json"; body.appendChild(download);
    d.addEventListener("close", () => URL.revokeObjectURL(fileURL), { once: true });
    const fileLabel = element("label", "", "Choose a file"); fileLabel.htmlFor = "imp-file";
    const file = element("input"); file.type = "file"; file.id = "imp-file"; file.accept = "application/json,.json";
    const textLabel = element("label", "", "Or paste a progress file"); textLabel.htmlFor = "imp-text";
    const text = element("textarea", "copy-src"); text.id = "imp-text"; text.rows = 3; text.spellcheck = false;
    const importing = button("Import", "import");
    const result = element("div"); result.setAttribute("aria-live", "polite"); result.dataset.slot = "import-result";
    importing.addEventListener("click", async () => {
      const selected = file.files && file.files[0];
      if (selected && selected.size > MAX_IMPORT) { result.textContent = "The progress file exceeds 1 MiB."; return; }
      let value;
      try { value = selected ? await selected.text() : text.value; } catch { result.textContent = "The file could not be read."; return; }
      const imported = validateImport(value, ids);
      if (imported.why) { result.textContent = imported.why; return; }
      const merged = mergeImport(imported);
      result.textContent = merged ? "Progress merged. Imported code has not run." + (imported.ignored ? " Unknown levels were ignored." : "") : "Nothing was imported.";
    });
    body.append(fileLabel, file, textLabel, text, importing, result); d.showModal();
  }
  function installProgress() {
    document.querySelectorAll("section[data-progress]").forEach((section) => {
      if (!section.querySelector("[data-progress-summary]")) { const summary = element("p"); summary.dataset.progressSummary = ""; section.prepend(summary); }
      if (!section.querySelector('[data-act="progress"]')) section.appendChild(button("Your progress", "progress"));
    });
    document.addEventListener("click", (event) => {
      const target = event.target.closest('[data-act="progress"]'); if (target) openProgress();
    });
    paintProgress();
  }
  function notice(text) {
    let node = document.querySelector("[data-learn-notice]");
    if (!node) { node = element("p", "notice"); node.dataset.learnNotice = ""; node.setAttribute("role", "status"); (document.querySelector("main") || document.body).prepend(node); }
    node.textContent = text;
  }
  function fragmentParams(hash) {
    const parts = new Map();
    for (const part of hash.replace(/^#/, "").split("&")) {
      const index = part.indexOf("=");
      if (index > 0 && !parts.has(part.slice(0, index))) parts.set(part.slice(0, index), part.slice(index + 1));
    }
    return parts;
  }
  let catalogPromise;
  let exampleIndex = -1;
  function loadCatalog() {
    if (!catalogPromise) catalogPromise = fetch("/examples.json").then((response) => {
      if (!response.ok) throw new Error("The recorded programs could not be loaded.");
      return response.json();
    }).catch((error) => { catalogPromise = null; throw error; });
    return catalogPromise;
  }
  async function loadExample(owner, slug) {
    try {
      const catalog = await loadCatalog();
      const example = catalog.examples.find((item) => item.slug === slug);
      if (!example) { notice("That recorded program was not found."); return; }
      const view = owner.scratch, input = example.stdin || "";
      const hasWork = !!(view.textarea.value || view.stdin.value);
      const different = view.textarea.value !== example.source || view.stdin.value !== input;
      if (hasWork && different && !root.confirm("Replace the code and input in Scratch with this recorded program?")) return;
      view.textarea.value = example.source;
      view.stdin.value = input;
      view.textarea.dispatchEvent(new Event("input", { bubbles: true }));
      view.stdinWrap.hidden = !input;
      view.actions.input.setAttribute("aria-expanded", String(!!input));
      selectTab(owner, "scratch", false);
      view.body.replaceChildren();
      const recorded = example.recorded;
      message(view.body, example.group === "limits" ? "Previously recorded limit example." : "Recorded with iyi 0.22.0.", "prov");
      if (recorded.timed_out) message(view.body, "The previous recording timed out.", "limit-note");
      if (recorded.stdout) stream(view.body, "Stdout", recorded.stdout.slice(0, 2048), recorded.stdout_truncated === true || recorded.stdout.length > 2048);
      if (recorded.stderr) stream(view.body, "Stderr", recorded.stderr, false);
      setStatus(view, "Showing recorded output. Press Run to run this program.");
    } catch { notice("The recorded programs could not be loaded."); }
  }
  function installExamplePicker(view) {
    const menu = element("div", "scratch-menu");
    const label = element("label", "", "Try a different program");
    const select = element("select"); select.id = view.textarea.id + "-examples"; label.htmlFor = select.id;
    const initial = element("option", "", "Pick a recorded program"); initial.value = ""; select.appendChild(initial);
    menu.append(label, select); view.container.prepend(menu);
    let populated = false;
    async function populate() {
      if (populated) return;
      try {
        const catalog = await loadCatalog();
        for (const group of catalog.groups) {
          const options = element("optgroup"); options.label = group.title;
          for (const example of catalog.examples.filter((item) => item.group === group.id)) {
            const option = element("option", "", example.title + ": " + example.line);
            option.value = example.slug; options.appendChild(option);
          }
          select.appendChild(options);
        }
        populated = true;
      } catch { setStatus(view, "The recorded programs could not be loaded."); }
    }
    select.addEventListener("focus", populate);
    select.addEventListener("change", () => { if (select.value) loadExample(view.owner, select.value); select.value = ""; });
    const next = button("Show me", "example");
    view.actions.input.before(next);
    next.addEventListener("click", async () => {
      try {
        const catalog = await loadCatalog();
        exampleIndex = (exampleIndex + 1) % catalog.examples.length;
        await loadExample(view.owner, catalog.examples[exampleIndex].slug);
      } catch { setStatus(view, "The recorded programs could not be loaded."); }
    });
  }
  let fragmentEpoch = 0;
  async function consumeFragment(owners) {
    const epoch = ++fragmentEpoch;
    const params = fragmentParams(root.location.hash);
    if (params.get("scratch") === "1" && owners[0] && root.location.pathname === "/") selectTab(owners[0], "scratch", false);
    if (params.has("p") && !params.has("scratch") && (root.location.pathname === "/" || root.location.pathname === "/play")) {
      root.location.replace("/tour#p=" + params.get("p")); return;
    }
    if (params.has("example") && !params.has("src")) {
      const owner = owners[0];
      if (owner && (root.location.pathname === "/" || root.location.pathname === "/play")) await loadExample(owner, params.get("example"));
    }
    if (params.has("src")) {
      const source = await decodePayload(params.get("src"), "program");
      const input = params.has("in") ? await decodePayload(params.get("in"), "input") : { text: "" };
      if (epoch !== fragmentEpoch) return;
      if (source.why || input.why) notice(source.why || input.why);
      else {
        const owner = owners[0];
        if (!owner) notice("This page has no editor for the shared program.");
        else {
          const home = owner.kind === "front" || root.location.pathname === "/play";
          const view = home ? owner.scratch : owner.lesson;
          const hasWork = home ? !!(view.textarea.value || view.stdin.value) : view.textarea.value !== owner.original || !!view.stdin.value;
          const different = view.textarea.value !== source.text || view.stdin.value !== input.text;
          if (!hasWork || !different || root.confirm("Replace the code and input in this editor with the shared program?")) {
            view.textarea.value = source.text; view.stdin.value = input.text; view.textarea.dispatchEvent(new Event("input", { bubbles: true }));
            if (input.text) { view.stdinWrap.hidden = false; view.actions.input.setAttribute("aria-expanded", "true"); }
            if (home) selectTab(owner, "scratch", false);
            setStatus(view, "Loaded from a link. Nothing has run.");
          } else notice("Your program was kept. The shared program was not loaded.");
        }
      }
    }
    if (params.has("p")) {
      const decoded = decodeProgress(params.get("p"), ids, progressVersion);
      if (decoded.why) notice(decoded.why);
      else if (!decoded.levels.length) notice("This progress link marks no levels.");
      else if (root.confirm("Mark " + decoded.levels.length + (decoded.levels.length === 1 ? " level" : " levels") + " from this link as passed in this browser? Existing progress stays.")) {
        decoded.levels.forEach((id) => { levelState(id).passed = true; }); saveProgress(); paintProgress(); notice("Progress from the link was marked. No program ran.");
      } else notice("Progress from the link was not marked.");
    }
    if (document.querySelector("section[data-race]")) await renderRace(params.get("log"), epoch);
  }

  async function renderRace(payload, epoch) {
    const section = document.querySelector("section[data-race]"); if (!section) return;
    const level = section.dataset.levelId;
    const goalNode = section.querySelector(".expect pre.output[data-expected] code") || section.querySelector(".expect pre.output code");
    if (!goalNode) { notice("This race has no goal to compare."); return; }
    const expected = goalNode.textContent;
    const exitCode = section.hasAttribute("data-expect-exit") && /^-?\d+$/.test(section.dataset.expectExit) ? Number(section.dataset.expectExit) : null;
    let log = null;
    if (payload !== undefined) {
      const decoded = await decodePayload(payload, "race log");
      if (epoch !== fragmentEpoch) return;
      try { if (decoded.text !== undefined) log = validateRaceLog(JSON.parse(decoded.text), level); } catch { /* Invalid JSON is reported below. */ }
      if (!log) notice(decoded.why || "This race link is not a valid log for this level.");
    }
    let lanes = section.querySelector("[data-race-lanes]");
    if (!lanes) { lanes = element("div", "lanes"); lanes.dataset.raceLanes = ""; section.appendChild(lanes); }
    const recorded = section.querySelector("[data-recorded-race]");
    if (recorded) { section.insertBefore(recorded, lanes); recorded.hidden = !!log; }
    lanes.replaceChildren();
    const mine = progress.levels[level] ? progress.levels[level].attempts.map((attempt) => ({ result: attempt.result })) : [];
    const laneSpecs = [["You", "From this browser's saved attempts.", mine], ["Agent" + (log && log.by ? ": " + log.by : ""), log ? "The label, times, and source are reported by the link; the result comes from the server." : recorded ? "Recorded for this guide with iyi 0.22.0." : "No agent log was provided.", log ? log.steps : []]];
    for (const [title, note, steps] of laneSpecs) {
      const lane = element("section", "lane"); lane.append(element("h2", "", title), element("p", "small", note));
      if (title === "Agent" && !log && recorded) { lane.appendChild(recorded); lanes.appendChild(lane); continue; }
      const list = element("ol", "race-steps");
      if (!steps.length) message(lane, "No attempts to show.");
      lane.appendChild(list); lanes.appendChild(lane);
      for (const step of steps) {
        const item = element("li", "race-step shown"), status = element("p", "rs-h", "Loading result..."); item.appendChild(status);
        if (step.at_ms !== undefined) item.appendChild(element("p", "small", "At " + (step.at_ms / 1000).toFixed(1) + " seconds, reported by the link."));
        if (typeof step.source === "string") {
          const details = element("details"), summary = element("summary", "", "Program reported by the link"), pre = element("pre", ""); pre.tabIndex = 0; pre.appendChild(element("code", "", step.source)); details.append(summary, pre); item.appendChild(details);
        }
        list.appendChild(item);
        if (!RESULT_ID.test(step.result)) { status.textContent = "Invalid result id."; continue; }
        try {
          const response = await fetch(apiURL("runs/" + step.result), { headers: { Accept: "application/json, application/problem+json" } });
          if (epoch !== fragmentEpoch) return;
          if (response.status === 404) { status.textContent = "Result expired. Run it to see it again."; item.classList.add("expired"); continue; }
          if (response.status !== 200) { status.textContent = "The result could not be retrieved."; continue; }
          const result = await response.json();
          const outcome = raceOutcome(result, expected, exitCode); item.classList.add(outcome);
          status.textContent = ({ pass: "Passed", wrong: "Wrong output or exit code", compile: "Did not compile", timeout: "Timed out", truncated: "Output truncated", unavailable: "Result unavailable" })[outcome];
          if (isRecord(result)) {
            const details = element("p", "small", "Phase: " + String(result.phase || "unknown") + "; exit: " + String(result.exit_code === null || result.exit_code === undefined ? "none" : result.exit_code)); item.appendChild(details);
            if (typeof result.stdout === "string" && result.stdout) { const pre = element("pre", "rs-detail", result.stdout); pre.tabIndex = 0; item.appendChild(pre); }
          }
        } catch { status.textContent = "The result could not be retrieved."; }
      }
      if (epoch !== fragmentEpoch) return;
    }
  }
  function installLimits() {
    const section = document.querySelector("[data-live-limits]");
    if (!section) return;
    const button = section.querySelector("[data-get-limits]"), result = section.querySelector("[data-limits-result]");
    button.addEventListener("click", async () => {
      button.disabled = true; result.textContent = "Reading the run bucket...";
      try {
        const response = await fetch(apiURL("limits"), { headers: { Accept: "application/json" } });
        if (!response.ok) throw new Error("limits unavailable");
        const data = await response.json(), remaining = data?.client?.runs_remaining, capacity = data?.per_client?.runs_capacity;
        if (!Number.isInteger(remaining) || !Number.isInteger(capacity) || remaining < 0 || capacity < remaining) throw new Error("invalid limits");
        result.textContent = "Runs available: " + remaining + " of " + capacity + "." + (data.client.source === "shared" ? " The front reports this bucket as shared." : "");
      } catch { result.textContent = "The run bucket could not be read. Try again."; }
      finally { button.disabled = false; }
    });
  }

  function installRaceControls() {
    const race = document.querySelector("section[data-race]");
    if (!race) return;
    race.querySelector("[data-race-controls]").hidden = false;
    race.querySelector("[data-race-replay]").addEventListener("click", () => {
      const steps = [...race.querySelectorAll(".race-step")];
      if (root.matchMedia("(prefers-reduced-motion: reduce)").matches) { steps.forEach((step) => step.classList.add("shown")); return; }
      steps.forEach((step) => step.classList.remove("shown"));
      steps.forEach((step, index) => setTimeout(() => step.classList.add("shown"), index * 120));
    });
    race.querySelector("[data-race-share]").addEventListener("click", () => {
      const { dialog: d, body } = dialog("Share this race", "dlg-race-share");
      message(body, "The link opens this page. Result IDs in a race log can expire.");
      const label = element("label", "", "Link"); label.htmlFor = "race-share-url";
      const field = element("textarea", "copy-src"); field.id = "race-share-url"; field.readOnly = true; field.rows = 3; field.value = root.location.href;
      body.append(label, field, copyButton(field)); d.showModal();
    });
  }

  loadStorage();
  const owners = Array.from(document.querySelectorAll("section.cell[data-kind]"), enhanceCell).filter(Boolean);
  installProgress();
  installRitual();
  installRaceControls();
  installLimits();
  consumeFragment(owners);
  root.addEventListener("hashchange", () => { consumeFragment(owners); });
})(typeof window !== "undefined" ? window : globalThis);
