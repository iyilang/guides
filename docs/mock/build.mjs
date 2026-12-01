// Builds guides-mock.html: one self-contained file, every asset inlined.
// bun install && bun build.mjs
import { Marked } from "marked";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = import.meta.dir;
const read = (p) => readFileSync(join(ROOT, p), "utf8");
const b64 = (p) => readFileSync(join(ROOT, p)).toString("base64");

const PARTS = [
  { id: "getting-started", n: "I", title: "Getting started", ebru: "battal",
    pattern: "battal", caption: "Bound in battal, the first pattern a marbler learns: stones of ink thrown onto the size and left to spread." },
  { id: "language-basics", n: "II", title: "Language basics", ebru: "tarakli",
    pattern: "taraklı", caption: "Bound in taraklı, the combed pattern: one comb drawn through the stones, the same way every time." },
  { id: "concurrency", n: "III", title: "Concurrency", ebru: "gelgit",
    pattern: "gelgit", caption: "Bound in gelgit, come-and-go: combed one way, then back between the first pass's lines." },
  { id: "packages", n: "IV", title: "Packages", ebru: "bulbul",
    pattern: "bülbül yuvası", caption: "Bound in bülbül yuvası, the nightingale's nest: combed, then turned into spirals with a stylus." },
  { id: "testing", n: "V", title: "Testing", ebru: "sal",
    pattern: "şal", caption: "Bound in şal, the shawl pattern: combed both ways, then drawn into waves." },
  { id: "crystal-and-targets", n: "VI", title: "Crystal and other targets", ebru: "hatip",
    pattern: "hatip", caption: "Bound in hatip, after Hatip Mehmed Efendi: drops let fall inside drops, then pulled into flowers." },
];

// ---------------------------------------------------------------- highlight
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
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

const CHECK = '<span class="check" title="Not yet run against iyi 0.22.0">check against 0.22</span>';
const ALERTS = { NOTE: "Note", TIP: "Tip", WARNING: "Warning", CHECK: "Check against 0.22" };

function renderChapter(md, slug) {
  const headings = [];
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
        return `<figure class="code" data-lang="${l}"><figcaption><span>${LANG_LABEL[l] || l}</span>` +
          `<button type="button" class="copy" aria-label="Copy this ${LANG_LABEL[l] || l}"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 2h7a2 2 0 0 1 2 2v7M3 5h7a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z"/></svg><span>Copy</span></button></figcaption>` +
          `<pre tabindex="0"><code>${highlight(l, text.replace(/\n$/, ""))}</code></pre></figure>\n`;
      },
      blockquote({ tokens }) {
        let body = this.parser.parse(tokens);
        const m = body.match(/^<p>\[!(NOTE|TIP|WARNING|CHECK)\]\s*/);
        if (!m) return `<blockquote>${body}</blockquote>`;
        body = body.replace(m[0], "<p>");
        const kind = m[1].toLowerCase();
        return `<aside class="adm adm-${kind}" role="note" aria-label="${ALERTS[m[1]]}"><p class="adm-label">${ALERTS[m[1]]}</p><div class="adm-body">${body}</div></aside>\n`;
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
    .replace(/<span class="check"[^>]*>[\s\S]*?<\/span>/g, " ").replace(/<\/(p|h\d|li|td|th|div|aside|ul|ol|tr)>/g, " ").replace(/<[^>]+>/g, "")
    .replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&")
    .replace(/\s+/g, " ").trim();
  const checks = (body.match(/\{check\}|\[!CHECK\]/g) || []).length;
  return { ...meta, html, headings, text, words: words(body), proseWords: words(prose), checks };
});

for (const p of PARTS) p.chapters = chapters.filter((c) => c.part === p.id).map((c) => c.slug);
for (const c of chapters) if (!PARTS.find((p) => p.id === c.part)) throw new Error(`no part ${c.part}`);

// ------------------------------------------------------------------ assemble
const font = (fam, file, style, weight, range) =>
  `@font-face{font-family:"${fam}";font-style:${style};font-weight:${weight};font-display:swap;src:url(data:font/woff2;base64,${b64(file)}) format("woff2");unicode-range:${range}}`;
const LATIN = "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD";
const LATIN_EXT = "U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF";
const F = "fonts/";
const fonts = [
  font("Literata Guides", F + "literata-latin-opsz-normal.woff2", "normal", "200 900", LATIN),
  font("Literata Guides", F + "literata-latin-ext-opsz-normal.woff2", "normal", "200 900", LATIN_EXT),
  font("Literata Guides", F + "literata-latin-opsz-italic.woff2", "italic", "200 900", LATIN),
  font("Literata Guides", F + "literata-latin-ext-opsz-italic.woff2", "italic", "200 900", LATIN_EXT),
  font("Atkinson Mono Guides", F + "atkinson-hyperlegible-mono-latin-wght-normal.woff2", "normal", "200 800", LATIN),
  font("Atkinson Mono Guides", F + "atkinson-hyperlegible-mono-latin-ext-wght-normal.woff2", "normal", "200 800", LATIN_EXT),
  font("Atkinson Mono Guides", F + "atkinson-hyperlegible-mono-latin-wght-italic.woff2", "italic", "200 800", LATIN),
].join("\n");

const img = (name) => `data:image/webp;base64,${b64(`img/ebru-${name}.webp`)}`;

const data = {
  parts: PARTS.map(({ chapters, ...p }) => ({ ...p, chapters })),
  chapters: chapters.map(({ html, text, words, proseWords, ...c }) => ({ ...c, text })),
};

const templates = chapters.map((c) => `<template id="ch-${c.slug}">${c.html}</template>`).join("\n");

let shell = read("src/shell.html")
  .replace("/*FONTS*/", () => fonts)
  .replace("/*STYLE*/", () => read("src/style.css"))
  .replace("<!--TEMPLATES-->", () => templates)
  .replace("/*DATA*/", () => `const GUIDES = ${JSON.stringify(data)};`)
  .replace("/*APP*/", () => read("src/app.js"))
  .replace('"{{ENDPAPER}}"', () => JSON.stringify({ l: img("endpaper"), d: img("endpaper-dark") }))
  .replace("{{SWATCHES}}", () => JSON.stringify(Object.fromEntries(PARTS.map((p) => [p.id, { l: img(p.ebru), d: img(p.ebru + "-dark") }]))));

// The Relic handlers go before the last </body>, as the publishing skill asks.
const relic = read("src/relic-handlers.html");
const at = shell.lastIndexOf("</body>");
shell = shell.slice(0, at) + relic + shell.slice(at);

for (const bad of ["\u2014", "\u2013", "lorem", "ipsum", "http-equiv"]) {
  if (shell.toLowerCase().includes(bad)) throw new Error(`forbidden text in output: ${JSON.stringify(bad)}`);
}
writeFileSync(join(ROOT, "guides-mock.html"), shell);
const report = chapters.map((c) => ({ slug: c.slug, title: c.title, part: c.part, status: c.status, words: c.words, proseWords: c.proseWords, checks: c.checks, headings: c.headings.length }));
writeFileSync(join(ROOT, "chapters.json"), JSON.stringify(report, null, 2) + "\n");
console.log(`wrote guides-mock.html ${(shell.length / 1024).toFixed(0)} KB, ${chapters.length} chapters`);
