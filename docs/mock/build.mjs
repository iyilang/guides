// Builds guides-mock.html: guides.iyi.dev, where you learn iyi and play in it,
// as one self-contained file with every asset inlined. It makes no requests and
// routes by hash, so it also works inside a Relic's sandboxed frame.
//   bun install
//   bun extract-cells.mjs && bun record.mjs && bun record-ritual.mjs   (re-record with ./iyi, 0.22.0)
//   bun build.mjs
import { Marked } from "marked";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import * as C from "./src/content.mjs";

const ROOT = import.meta.dir;
const read = (p) => readFileSync(join(ROOT, p), "utf8");
const b64 = (p) => readFileSync(join(ROOT, p)).toString("base64");
const png = (p) => `data:image/png;base64,${b64(p)}`;
const rec = JSON.parse(read("records.json"));
const VERSION = "0.22.0";
if (!rec.compiler.startsWith(`iyi ${VERSION} `)) throw new Error(`records are from ${rec.compiler}`);
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// ---------------------------------------------------------------- fonts
const font = (fam, file, weight, stretch, range) =>
  `@font-face{font-family:"${fam}";font-style:normal;font-weight:${weight};${stretch ? `font-stretch:${stretch};` : ""}font-display:swap;src:url(data:font/woff2;base64,${b64(file)}) format("woff2");unicode-range:${range}}`;
const LATIN = "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD";
const LATIN_EXT = "U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF";
// The faces iyi.dev vendors (scripts/fonts.mjs there): Mona Sans with its width
// axis, because the headings are set at font-stretch 106% to 108%, and
// JetBrains Mono, upright only.
const F = "fonts/";
const fonts = [
  font("Mona Sans Variable", F + "mona-sans-latin-wdth-normal.woff2", "200 900", "75% 125%", LATIN),
  font("Mona Sans Variable", F + "mona-sans-latin-ext-wdth-normal.woff2", "200 900", "75% 125%", LATIN_EXT),
  font("JetBrains Mono Variable", F + "jetbrains-mono-latin-wght-normal.woff2", "100 800", "", LATIN),
  font("JetBrains Mono Variable", F + "jetbrains-mono-latin-ext-wght-normal.woff2", "100 800", "", LATIN_EXT),
].join("\n");


// --------------------------------------------------------------- images
// The mascot and favicon are copied from iyilang/website (public/), never redrawn.
const img = { mascot: png("brand/mascot.png"), mascot80: png("brand/mascot-80.png"), mascot56: png("brand/mascot-56.png") };
const favicon = png("brand/favicon-32.png");

// ------------------------------------------------------------ result ids
// C-A: id = "r_" + base32(sha256(canonical JSON of {version, mode, source, stdin}))[0..26].
const B32 = "abcdefghijklmnopqrstuvwxyz234567";
function base32(buf) {
  let bits = 0, value = 0, out = "";
  for (const byte of buf) { value = (value << 8) | byte; bits += 8; while (bits >= 5) { out += B32[(value >>> (bits - 5)) & 31]; bits -= 5; } }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}
const canonical = (o) => JSON.stringify(Object.fromEntries(Object.keys(o).sort().map((k) => [k, o[k]])));
const resultId = (mode, source, stdin) => "r_" + base32(createHash("sha256").update(canonical({ version: VERSION, mode, source, stdin })).digest()).slice(0, 26);
const ids = { run: {}, check: {}, explain: {} };
for (const [id, r] of Object.entries(rec.programs)) for (const m of Object.keys(ids)) ids[m][id] = resultId(m, r.source, r.stdin || "");


// ---------------------------------------------------------------- chapters
const PARTS = [
  { id: "getting-started", n: "I", title: "Getting started" },
  { id: "language-basics", n: "II", title: "Language basics" },
  { id: "concurrency", n: "III", title: "Concurrency" },
  { id: "packages", n: "IV", title: "Packages" },
  { id: "testing", n: "V", title: "Testing" },
  { id: "crystal-and-targets", n: "VI", title: "Crystal and other targets" },
];


// ---------------------------------------------------------------- highlight
const span = (c, s) => `<span class="t-${c}">${esc(s)}</span>`;

const KW = new Set(("module import pub def end do if elsif else unless case in when then while until loop break next return yield " +
  "struct class trait impl for forall abstract getter setter property self nil true false require macro enum alias begin rescue ensure " +
  "defer and or not typeof sizeof lib fun of as group").split(" "));

function hlIyi(src) {
  let out = "", i = 0;
  const n = src.length;
  while (i < n) {
    const c = src[i], rest = src.slice(i);
    let m;
    if (c === "#") { const e = src.indexOf("\n", i); const end = e < 0 ? n : e; out += span("c", src.slice(i, end)); i = end; continue; }
    if (c === '"') {
      let j = i + 1, buf = '"', html = "";
      while (j < n && src[j] !== '"') {
        if (src[j] === "\\") { buf += src[j] + (src[j + 1] || ""); j += 2; continue; }
        if (src[j] === "#" && src[j + 1] === "{") {
          html += span("s", buf); buf = "";
          let depth = 1, k = j + 2;
          while (k < n && depth) { if (src[k] === "{") depth++; else if (src[k] === "}") depth--; k++; }
          html += span("i", "#{") + hlIyi(src.slice(j + 2, k - 1)) + span("i", "}");
          j = k; continue;
        }
        buf += src[j]; j++;
      }
      buf += '"';
      out += html + span("s", buf); i = j + 1; continue;
    }
    if ((m = rest.match(/^'(\\.|[^'\\])'/))) { out += span("s", m[0]); i += m[0].length; continue; }
    if ((m = rest.match(/^:[a-z_][a-zA-Z0-9_]*[?!]?/)) && !/[\w:]/.test(src[i - 1] || "")) { out += span("y", m[0]); i += m[0].length; continue; }
    if ((m = rest.match(/^@[a-z_]\w*/))) { out += span("v", m[0]); i += m[0].length; continue; }
    if ((m = rest.match(/^\d[\d_]*(\.\d+)?(_?[iuf]\d+)?/)) && !/\w/.test(src[i - 1] || "")) { out += span("n", m[0]); i += m[0].length; continue; }
    if ((m = rest.match(/^[A-Z]\w*/))) { out += span("k2", m[0]); i += m[0].length; continue; }
    if ((m = rest.match(/^[a-z_]\w*[?!]?/))) {
      const w = m[0];
      const prev = out.match(/>def<\/span>\s*$/);
      if (KW.has(w)) out += span("k", w);
      else if (prev) out += span("f", w);
      else out += esc(w);
      i += w.length; continue;
    }
    out += esc(c); i++;
  }
  return out;
}

function hlShell(src) {
  return src.split("\n").map((line) => {
    if (/^\s*#/.test(line)) return span("c", line);
    const m = line.match(/^(\s*)(\S+)(.*)$/);
    if (!m) return esc(line);
    const rest = m[3].replace(/("[^"]*"|'[^']*')|(\s#.*$)/g, "\u0000$&\u0001");
    const restHtml = rest.split(/\u0000|\u0001/).map((part, idx) =>
      idx % 2 ? (part.trimStart().startsWith("#") ? span("c", part) : span("s", part)) : esc(part)).join("");
    return esc(m[1]) + span("cmd", m[2]) + restHtml;
  }).join("\n");
}

function hlConsole(src) {
  return src.split("\n").map((line) => {
    if (line.startsWith("$ ")) {
      const cmd = line.slice(2);
      const ci = cmd.indexOf("   #");
      const body = ci > 0 ? cmd.slice(0, ci) : cmd, com = ci > 0 ? cmd.slice(ci) : "";
      return `<span class="t-p" aria-hidden="true">$ </span><span class="t-in">${esc(body)}</span>${com ? span("c", com) : ""}`;
    }
    if (/^\s*\.\.\.\s*$/.test(line)) return span("gap", line);
    if (/^(\s*)Error:/.test(line)) return span("err", line);
    if (/:\d+:\d+: note:/.test(line) || /^\s*note:/.test(line)) return span("note", line);
    if (/^\s*(FAIL|.*: fail\b|.*: does not build)/.test(line)) return span("err", line);
    return span("o", line);
  }).join("\n");
}

function hlLua(src) {
  return esc(src).replace(/("[^"]*")/g, '<span class="t-s">$1</span>')
    .replace(/\b(local|function|end|return|if|then|else|for|in|do)\b/g, '<span class="t-k">$1</span>');
}

function highlight(lang, code) {
  if (lang === "iyi") return hlIyi(code);
  if (lang === "console") return hlConsole(code);
  if (lang === "sh" || lang === "powershell") return hlShell(code);
  if (lang === "lua") return hlLua(code);
  return esc(code);
}

const LANG_LABEL = { iyi: "iyi", console: "shell session", sh: "shell", powershell: "PowerShell", lua: "Lua", text: "text" };

// ------------------------------------------------------------------ markdown
const slugify = (s) => s.toLowerCase().replace(/<[^>]+>/g, "").replace(/&[a-z]+;/g, "").replace(/[`"'.,:;!?()]/g, "")
  .replace(/[^a-z0-9ıüöçşğ]+/g, "-").replace(/^-|-$/g, "");

const CHECK = '<span class="chip chip--warn check" title="Not yet run against iyi 0.22.0">check 0.22</span>';
const ALERTS = { NOTE: "note", TIP: "tip", WARNING: "warning", CHECK: "check against 0.22" };
const ALERT_CHIP = { NOTE: "chip", TIP: "chip chip--ok", WARNING: "chip chip--red", CHECK: "chip chip--warn" };

const runnable = (id) => { const r = rec.programs[id]; return !!r && (r.phase === "run" || C.CELL_FAILS_OK.includes(id)); };
function renderFigure(l, text) {
  return `<figure class="code" data-lang="${l}"><figcaption><span>${LANG_LABEL[l] || l}</span>` +
    `<button type="button" class="copy" aria-label="Copy this ${LANG_LABEL[l] || l}"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5.5 2.5h6a2 2 0 0 1 2 2v6M3.5 5.5h6a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1h-6a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1z"/></svg><span>Copy</span></button></figcaption>` +
    `<pre tabindex="0"><code>${highlight(l, text.replace(/\n$/, ""))}</code></pre></figure>\n`;
}

function renderChapter(md, slug) {
  const headings = [];
  let blocks = 0;
  const marked = new Marked({
    renderer: {
      heading({ tokens, depth }) {
        const text = this.parser.parseInline(tokens);
        const id = slugify(text);
        if (depth >= 2) headings.push({ depth, id, text: text.replace(/<[^>]+>/g, "") });
        const tag = `h${depth}`;
        return `<${tag} id="${id}"><a class="anchor" href="#/guides/${slug}/${id}" aria-label="Link to this section">${text}</a></${tag}>\n`;
      },
      code({ text, lang }) {
        const l = lang || "text";
        // The k-th iyi block is programs/guides/<slug>-<k>.iyi (extract-cells.mjs).
        // A block that ran, or fails on purpose, becomes a runnable cell; the
        // figure inside it is what the page shows before the script mounts it.
        let cell = null;
        if (l === "iyi") { const id = `guides/${slug}-${String(++blocks).padStart(2, "0")}`; if (runnable(id)) cell = id; }
        const figure = renderFigure(l, text);
        if (cell && cell === C.TRYIT[slug]) return figure + `<p class="cell-above"><a href="#/guides/${slug}/try-it">Run and change this program in the try-it cell at the top of the chapter.</a></p>\n`;
        return cell ? `<div class="cell" data-cell="${cell}">${figure}</div>\n` : figure;
      },
      blockquote({ tokens }) {
        let body = this.parser.parse(tokens);
        const m = body.match(/^<p>\[!(NOTE|TIP|WARNING|CHECK)\]\s*/);
        if (!m) return `<blockquote>${body}</blockquote>`;
        body = body.replace(m[0], "<p>");
        const kind = m[1].toLowerCase();
        return `<aside class="adm adm-${kind}" role="note" aria-label="${ALERTS[m[1]]}"><p class="adm-label"><span class="${ALERT_CHIP[m[1]]}">${ALERTS[m[1]]}</span></p><div class="adm-body">${body}</div></aside>\n`;
      },
      table(token) {
        const head = token.header.map((c) => `<th>${this.parser.parseInline(c.tokens)}</th>`).join("");
        const rows = token.rows.map((r) => `<tr>${r.map((c) => `<td>${this.parser.parseInline(c.tokens)}</td>`).join("")}</tr>`).join("");
        return `<div class="table" tabindex="0"><table><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table></div>\n`;
      },
      link({ href, tokens }) {
        const text = this.parser.parseInline(tokens);
        const ext = /^https?:/.test(href);
        return `<a href="${href}"${ext ? ' class="ext" rel="noopener"' : ""}>${text}</a>`;
      },
    },
  });
  let html = marked.parse(md);
  html = html.replaceAll("{check}", CHECK);
  return { html, headings };
}

function frontMatter(src) {
  const m = src.match(/^---\n([\s\S]*?)\n---\n/);
  const meta = {};
  for (const line of m[1].split("\n")) { const i = line.indexOf(":"); meta[line.slice(0, i).trim()] = line.slice(i + 1).trim(); }
  return { meta, body: src.slice(m[0].length) };
}

const words = (s) => (s.match(/[A-Za-z0-9ÇçĞğİıÖöŞşÜü'’_-]+/g) || []).length;

const chapters = readdirSync(join(ROOT, "content")).filter((f) => f.endsWith(".md")).sort().map((f) => {
  const { meta, body } = frontMatter(read(join("content", f)));
  const { html, headings } = renderChapter(body, meta.slug);
  const prose = body.replace(/```[\s\S]*?```/g, " ");
  const text = html.replace(/<figure class="code"[\s\S]*?<\/figure>/g, " ").replace(/<p class="adm-label">[\s\S]*?<\/p>/g, " ")
    .replace(/<span class="chip[^"]*"[^>]*>[\s\S]*?<\/span>/g, " ").replace(/<\/(p|h\d|li|td|th|div|aside|ul|ol|tr)>/g, " ").replace(/<[^>]+>/g, "")
    .replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&")
    .replace(/\s+/g, " ").trim();
  const checks = (body.match(/\{check\}|\[!CHECK\]/g) || []).length;
  return { ...meta, html, headings, text, md: body, words: words(body), proseWords: words(prose), checks };
});

for (const p of PARTS) p.chapters = chapters.filter((c) => c.part === p.id).map((c) => c.slug);
for (const c of chapters) if (!PARTS.find((p) => p.id === c.part)) throw new Error(`no part ${c.part}`);

// Every chapter opens with a try-it cell that runs for real (or fails on purpose).
for (const c of chapters) {
  const id = C.TRYIT[c.slug];
  if (!id) throw new Error(`chapter ${c.slug} has no try-it program`);
  const r = rec.programs[id];
  if (!r || !(r.phase === "run" || C.CELL_FAILS_OK.includes(id))) throw new Error(`chapter ${c.slug}: try-it ${id} does not run`);
  if (r.phase === "run" && !r.stdout.trim()) throw new Error(`chapter ${c.slug}: try-it ${id} prints nothing`);
}
const cellCount = chapters.reduce((n, c) => n + (c.html.match(/class="cell"/g) || []).length, 0);

// --------------------------------------------------------------- track
// The story track (learning spec B.3): every level's starter, solution and
// goal come from records.json, and the build refuses a level whose starter
// already passes or whose solution does not run.
const prog = (id) => { const r = rec.programs[id]; if (!r) throw new Error(`no recording for ${id}`); return r; };
const lastHeadline = (r) => (r.diagnostics ? r.diagnostics[r.diagnostics.length - 1].message.split("\n")[0] : null);
const TOUR = C.LEVELS.map((l, i) => {
  const n = i + 1;
  const path = `${String(n).padStart(2, "0")}-${l.slug}`;
  const solve = prog(l.solve);
  if (solve.phase !== "run" || solve.exit_code !== 0) throw new Error(`level ${n}: solution did not run`);
  const start = prog(l.start);
  if (start.phase === "run" && start.stdout === solve.stdout) throw new Error(`level ${n}: starter already passes`);
  // B.1: a starter is at most 15 lines.
  const lines = start.source.replace(/\n$/, "").split("\n").length;
  if (lines > 15) throw new Error(`level ${n}: starter is ${lines} lines, over B.1's 15`);
  if (l.prompt.split(/(?<=\.)\s+/).length > 3) throw new Error(`level ${n}: prompt is over three sentences`);
  if (l.chapter && !C.CHAPTERS[l.chapter.split("#")[0]]) throw new Error(`level ${n}: chapter ${l.chapter} is not in the guides TOC`);
  if (l.learn && !C.LEARN[l.learn]) throw new Error(`level ${n}: no iyi.dev/learn lesson for ${l.learn}`);
  return { ...l, n, path, goal: solve.stdout, starter_phase: start.phase, headline: lastHeadline(start) };
});
const FINALE = (() => {
  const s = prog(C.FINALE.start), v = prog(C.FINALE.solve);
  if (s.phase !== "compile") throw new Error("finale: the starter should not compile");
  if (v.stdout !== "IYI\nİYİ\n") throw new Error(`finale: solution prints ${JSON.stringify(v.stdout)}`);
  return { ...C.FINALE, goal: v.stdout, headline: lastHeadline(s) };
})();
const ritual = JSON.parse(read("ritual.json"));
if (ritual.compiler !== rec.compiler) throw new Error(`ritual.json is from ${ritual.compiler}`);
// The heart's lines follow the voice rules the spec gives T4's lint (B.2):
// at most two sentences and 160 characters, no exclamation marks, no stock
// praise, no digits outside slots. The spec's own lines for levels 3 and 8
// named Int32 and end!; they are reworded here so every line passes.
const heartLines = [...TOUR.flatMap((l) => Object.values(l.heart)), ...Object.values(C.HEART_GENERIC), ...Object.values(C.FRONT), ...Object.values(C.FINALE.heart), ...Object.values(C.CHAPTER_HEART.runs), ...Object.values(C.CHAPTER_HEART.fails)];
for (const line of heartLines) {
  const bare = line.replace(/\{[a-z_]+\}/g, "");
  if (line.length > 160 || (line.match(/\.(\s|$)|\?(\s+[A-Z]|$)/g) || []).length > 2 || /[!0-9]|Great job|Awesome|Oops/.test(bare)) throw new Error(`heart line breaks the voice rules: ${line}`);
}

// The race on level 3: the agent lane's log, as share_link would write it.
const raceLevel = TOUR.find((l) => l.slug === C.RACE.level);
let clock = 0;
const race = { v: 1, level: raceLevel.path, by: C.RACE.by, steps: C.RACE.steps.map((id) => {
  const r = prog(id); const step = { source: r.source, result: ids.run[id], at_ms: clock }; clock += r.duration_ms.total + 1000; return step;
}) };

// GET /track.json (spec F), as the real page would serve it.
const track = { compiler: VERSION, commit: "(mock)", progress_version: 1,
  acts: C.ACTS.map((a) => ({ id: a.id, title: a.title, levels: TOUR.filter((l) => l.act === a.id).map((l) => ({
    id: l.path, n: l.n, title: l.title, url: `${C.SITE}/tour/${l.path}`, markdown_url: `${C.SITE}/tour/${l.path}.md`,
    goal: { stdout: l.goal }, starter: prog(l.start).source, chapter: l.chapter ? l.chapter.split("#")[0] : null, learn: l.learn })) })) };


// --------------------------------------------------------------- SPEC
const SPEC = read("iyi/share/iyi/SPEC.md").split("\n");
const specLine = SPEC.findIndex((l) => l.startsWith("### III.13 Unsafe code")) + 1;
if (specLine !== 9399) throw new Error(`III.13 moved: line ${specLine}`);
const ruleAt = SPEC.findIndex((l, i) => i > specLine && l.startsWith("**The rule.**"));
// The rule's sentence and its first three bullets, whole.
const bullets = [];
for (let i = ruleAt + 1; i < SPEC.length && bullets.length <= 3; i++) {
  const l = SPEC[i];
  if (l.startsWith("- ")) bullets.push(l.slice(2));
  else if (/^\s+\S/.test(l) && bullets.length) bullets[bullets.length - 1] += " " + l.trim();
  else if (bullets.length && !l.trim()) break;
}
const excerpt = SPEC[ruleAt].replace(/\*\*/g, "").replace(/\*/g, "") + " " + bullets.slice(0, 3).map((b) => b.replace(/`/g, "")).join(" ") + " and more.";
const spec = { "III.13": { id: "III.13", title: "Unsafe code", excerpt: excerpt.replace(/\s+/g, " ").trim(), url: `${C.SPEC_URL}?plain=1#L${specLine}` } };

// ---------------------------------------------------------------- about
const PROBES = ["runtime-net", "runtime-dns", "runtime-metadata", "runtime-uring", "macro-env", "runtime-proc1env", "runtime-proc1mem", "runtime-kill1", "persist", "scratch-peek", "runtime-rootfs", "bomb-*", "runtime-unshare"];
const aboutHtml = C.ABOUT.map((s) => `<section class="about-sec" aria-labelledby="ab-${s.id}"><h2 id="ab-${s.id}">${esc(s.h)}</h2><div>${s.p.map((p) => `<p>${esc(p)}</p>`).join("")}</div>
  <dl class="notes">${s.notes.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl></section>`).join("") +
  `<section class="about-sec" aria-labelledby="ab-proof"><h2 id="ab-proof">What the last deploy proved</h2><div>
  <p>Every deploy sends hostile programs through the public API and fails if any of them gets through. This list shows each probe and what the deployed runner answered.</p>
  <p><strong>Not run yet.</strong> The runner has not been deployed, so there is no result to show. Once it is, each line below says refused, with the error the runner gave.</p></div>
  <ul class="probes">${PROBES.map((p) => `<li><code>${p}</code><span>no result yet</span></li>`).join("")}</ul></section>`;
const aboutMd = C.ABOUT.map((s) => `## ${s.h}\n\n${s.p.join("\n\n")}\n\n${s.notes.map(([k, v]) => `- ${k}: ${v}`).join("\n")}`).join("\n\n") +
  `\n\n## What the last deploy proved\n\nNot run yet. Probes: ${PROBES.join(", ")}.\n`;


// --------------------------------------------------------------- llms.txt
const S = C.SITE, A = C.BASE;
const llmsTxt = `# iyi guides

> Learn iyi: a story track of ten levels and seventeen chapters with runnable cells, and a Scratch tab beside every editor for running anything. Programs run on a server, in a confined sandbox, from a web page, curl or an MCP client. No account, no key, no CAPTCHA. Every page has a Markdown twin at its path plus .md.

## Learn

- [Keep the dots, the story track](${S}/tour.md): ten levels in five acts, then a finale
- [The track, as JSON](${S}/track.json): acts, levels, goals and starters
${TOUR.map((t) => `- [${t.n}. ${t.title}](${S}/tour/${t.path}.md): ${t.prompt.split(". ")[0].replace(/\.$/, "")}.`).join("\n")}
- [Finale: keep the dots](${S}/tour/finale.md): import std/text, then publish a module of your own

## Chapters

${chapters.map((c) => `- [${c.title}](${S}/guides/${c.slug}.md): ${c.summary}`).join("\n")}

## Run something

- [The first page](${S}/index.md): a program to run, and Scratch, the empty editor beside every lesson; try.iyi.dev redirects here. Its twin carries every recorded program below with its source and output.
${C.EXAMPLES.map((e) => `- ${e.title}: ${e.line}`).join("\n")}

## Run code

- [For agents](${S}/agents.md): curl -s ${A}/api/v1/run -H 'Content-Type: application/json' -d '{"source":"puts 6 * 7"}'
- [OpenAPI 3.1](${A}/openapi.json): every endpoint and schema
- [MCP endpoint](${A}/mcp): POST, streamable HTTP; tools ${C.MCP_TOOLS.map((t) => t.name).join(", ")}
- [Limits and privacy](${S}/about.md): per run, per client and for everyone, and what is kept
- [Problems](${S}/problems.md): every error, as application/problem+json, one page each

## Optional

- [iyi.dev](https://iyi.dev/llms.txt): the language
`;

// ---------------------------------------------------------------- data
const data = {
  version: VERSION, compiler: rec.compiler, recorded_at: rec.recorded_at.replace(/\.\d+Z$/, "Z"), base: S, api: A,
  records: rec.programs, ids, examples: C.EXAMPLES, groups: C.GROUPS, tour: TOUR, problems: C.PROBLEMS, simulate: C.SIMULATE,
  apiRoutes: C.API, mcpTools: C.MCP_TOOLS, limits: C.LIMITS, chapterTitles: C.CHAPTERS, spec, ruleWords: C.RULE_WORDS, llmsTxt, aboutHtml, aboutMd, img,
  learn: C.LEARN, acts: C.ACTS, generic: C.HEART_GENERIC, front: C.FRONT, finale: FINALE, ritual, race, track, devNotes: C.DEV_NOTES,
  tryit: C.TRYIT, chapterHeart: C.CHAPTER_HEART,
  parts: PARTS.map(({ chapters: cs, ...p }) => ({ ...p, chapters: cs })),
  chapters: chapters.map(({ html, ...c }) => ({ slug: c.slug, title: c.title, short: c.short, part: c.part, status: c.status, summary: c.summary, headings: c.headings, text: c.text, md: c.md, checks: c.checks })),
};

const simulate = C.SIMULATE.map((s) => `<li><button type="button" data-sim="${s.id}" aria-pressed="${s.id === "" ? "true" : "false"}">${esc(s.label)}</button></li>`).join("");
const templates = chapters.map((c) => `<template id="ch-${c.slug}">${c.html}</template>`).join("\n");

let html = read("src/shell.html")
  .replace("%%FONTS%%", () => fonts)
  .replace("%%STYLE%%", () => read("src/style.css"))
  .replace("%%FAVICON%%", () => favicon)
  .replaceAll("%%MASCOT56%%", () => img.mascot56)
  .replaceAll("%%MASCOT80%%", () => img.mascot80)
  .replace("%%SIMULATE%%", () => simulate)
  .replace("%%DEVNOTES%%", () => C.DEV_NOTES.map((n) => `<li><span class="tag">${esc(n.tag)}</span> ${esc(n.text)}</li>`).join(""))
  .replace("%%TEMPLATES%%", () => templates)
  .replace("%%DATA%%", () => JSON.stringify(data).replace(/</g, "\\u003c"))
  .replace("%%APP%%", () => read("src/app.js"));

// The Relic handlers go before the last </body>, as the publishing skill asks.
const relic = read("src/relic-handlers.html");
const at = html.lastIndexOf("</body>");
html = html.slice(0, at) + relic + html.slice(at);

for (const bad of ["\u2014", "\u2013", "lorem", "ipsum", "http-equiv", "%%"]) {
  if (html.toLowerCase().includes(bad)) throw new Error(`forbidden text in output: ${JSON.stringify(bad)}`);
}
if (/\b(src|href)="(?!#|data:|https:\/\/)[^"]+"/.test(html.replace(/<script[\s\S]*?<\/script>/g, ""))) throw new Error("a local src or href is left in the markup");
writeFileSync(join(ROOT, "guides-mock.html"), html);
const report = chapters.map((c) => ({ slug: c.slug, title: c.title, part: c.part, status: c.status, words: c.words, proseWords: c.proseWords, checks: c.checks, headings: c.headings.length, cells: (c.html.match(/class="cell"/g) || []).length, tryit: C.TRYIT[c.slug] }));
writeFileSync(join(ROOT, "chapters.json"), JSON.stringify(report, null, 2) + "\n");
console.log(`wrote guides-mock.html ${(html.length / 1024).toFixed(0)} KB: ${chapters.length} chapters, ${cellCount} runnable cells, ${TOUR.length} levels, ${Object.keys(rec.programs).length} recorded programs`);
