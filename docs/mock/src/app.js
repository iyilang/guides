(function () {
  "use strict";

  const { parts, chapters } = GUIDES;
  const bySlug = new Map(chapters.map((c, i) => [c.slug, Object.assign(c, { n: i + 1 })]));
  const partById = new Map(parts.map((p) => [p.id, p]));
  const $ = (s, r = document) => r.querySelector(s);
  const el = (tag, attrs = {}, html = "") => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v === false || v == null) continue;
      if (k === "class") e.className = v; else if (k === "text") e.textContent = v; else e.setAttribute(k, v === true ? "" : v);
    }
    if (html) e.innerHTML = html;
    return e;
  };
  const escHtml = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  // Each part's paper, written once as a custom property so the CSS can use it.
  const DARK_ON = [':root[data-theme="dark"] ', '@media (prefers-color-scheme: dark){:root:not([data-theme="light"]) '];
  const paperRules = Object.entries(SWATCH).map(([id, src]) =>
    `[data-part="${id}"]{--ebru:url("${src.l}")}\n` +
    `${DARK_ON[0]}[data-part="${id}"]{--ebru:url("${src.d}")}\n` +
    `${DARK_ON[1]}[data-part="${id}"]{--ebru:url("${src.d}")}}`).join("\n");
  const paper = (src, attrs) => `<img class="paper-l" src="${src.l}" ${attrs}><img class="paper-d" src="${src.d}" ${attrs}>`;
  document.head.appendChild(Object.assign(document.createElement("style"), { textContent: paperRules }));

  const main = $("#main");
  const sidebar = $("#sidebar");
  const outline = $(".outline");
  const body = document.body;

  // ------------------------------------------------------------- storage
  // A Relic frame has an opaque origin, where storage throws. Settings then
  // live in memory for this visit, and the reader is told once.
  const memory = {};
  let toldStorage = false;
  function save(key, value) {
    try { localStorage.setItem(key, value); return; } catch (e) { /* opaque origin */ }
    memory[key] = value;
    if (!toldStorage) {
      toldStorage = true;
      toast("This page cannot save settings here, so your colour scheme lasts until you close it.");
    }
  }
  function load(key) {
    try { const v = localStorage.getItem(key); if (v != null) return v; } catch (e) { /* opaque origin */ }
    return memory[key] ?? null;
  }
  function toast(text) {
    const t = el("div", { class: "toast", role: "status" });
    t.textContent = text;
    body.appendChild(t);
    setTimeout(() => t.remove(), 6000);
  }

  // --------------------------------------------------------------- theme
  const themeBtn = $(".theme");
  const THEME_NEXT = { auto: "light", light: "dark", dark: "auto" };
  const THEME_LABEL = {
    auto: "Colour scheme: follows your system. Switch to light",
    light: "Colour scheme: light. Switch to dark",
    dark: "Colour scheme: dark. Switch to following your system",
  };
  function applyTheme(t) {
    if (t === "light" || t === "dark") document.documentElement.dataset.theme = t;
    else delete document.documentElement.dataset.theme;
    themeBtn.setAttribute("aria-label", THEME_LABEL[t] || THEME_LABEL.auto);
    themeBtn.title = THEME_LABEL[t] || THEME_LABEL.auto;
  }
  let theme = load("iyi-guides-theme") || "auto";
  applyTheme(theme);
  themeBtn.addEventListener("click", () => {
    theme = THEME_NEXT[theme] || "light";
    applyTheme(theme);
    save("iyi-guides-theme", theme);
  });

  // -------------------------------------------------------------- drawer
  const menuBtn = $(".menu");
  const scrim = $(".scrim");
  const narrow = window.matchMedia("(max-width: 920px)");
  function setDrawer(open, focus = true) {
    body.classList.toggle("drawer", open);
    menuBtn.setAttribute("aria-expanded", String(open));
    menuBtn.setAttribute("aria-label", open ? "Close the contents" : "Open the contents");
    scrim.hidden = !open;
    if (open && focus) {
      const cur = sidebar.querySelector('[aria-current="page"]') || sidebar.querySelector("a");
      if (cur) cur.focus();
    } else if (!open && focus && narrow.matches) menuBtn.focus();
  }
  menuBtn.addEventListener("click", () => setDrawer(!body.classList.contains("drawer")));
  scrim.addEventListener("click", () => setDrawer(false));
  narrow.addEventListener("change", () => setDrawer(false, false));

  // -------------------------------------------------------------- sidebar
  const open = new Set();
  const chevron = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3.5 10.5 8 6 12.5"/></svg>';
  function renderSidebar(current) {
    const cur = current && bySlug.get(current);
    if (cur) open.add(cur.part);
    let html = '<a class="home" href="#/">The contents</a>';
    for (const p of parts) {
      const isOpen = open.has(p.id);
      html += `<div class="part" data-part="${p.id}">` +
        `<button type="button" class="part-toggle" aria-expanded="${isOpen}" aria-controls="p-${p.id}">` +
        `<span class="edge" aria-hidden="true"></span><span class="t">${escHtml(p.title)}<small>Part ${p.n}</small></span>${chevron}</button>` +
        `<ol id="p-${p.id}"${isOpen ? "" : " hidden"}>` +
        p.chapters.map((s) => {
          const c = bySlug.get(s);
          return `<li><a href="#/guides/${s}"${s === current ? ' aria-current="page"' : ""}><span class="num">${c.n}</span><span>${escHtml(c.title)}</span></a></li>`;
        }).join("") + "</ol></div>";
    }
    sidebar.innerHTML = html;
  }
  sidebar.addEventListener("click", (e) => {
    const b = e.target.closest(".part-toggle");
    if (!b) return;
    const id = b.closest(".part").dataset.part;
    const now = b.getAttribute("aria-expanded") !== "true";
    b.setAttribute("aria-expanded", String(now));
    document.getElementById("p-" + id).hidden = !now;
    if (now) open.add(id); else open.delete(id);
  });

  // -------------------------------------------------------------- landing
  function renderLanding() {
    body.dataset.view = "landing";
    document.title = "The iyi guides";
    outline.innerHTML = "";
    const start = parts[0].chapters.map((s) => {
      const c = bySlug.get(s);
      return `<li><a href="#/guides/${s}">${escHtml(c.title)}</a><p>${escHtml(c.summary)}</p></li>`;
    }).join("");
    const contents = parts.map((p) => `
      <li data-part="${p.id}">
        <figure class="slip">${paper(SWATCH[p.id], 'alt="" width="960" height="640"')}</figure>
        <div>
          <h3 id="part-${p.id}"><span class="roman">${p.n}</span>${escHtml(p.title)}</h3>
          <p class="bound">Bound in ${escHtml(p.pattern)}</p>
          <ol>${p.chapters.map((s) => {
            const c = bySlug.get(s);
            return `<li><a href="#/guides/${s}"><span class="lt"><b>${escHtml(c.title)}</b><span>${escHtml(c.summary)}</span></span><span class="dots" aria-hidden="true"></span><span class="pg" aria-label="chapter ${c.n}">${c.n}</span></a></li>`;
          }).join("")}</ol>
        </div>
      </li>`).join("");
    main.innerHTML = `
      <div class="book">
        <figure class="endpaper">
          ${paper(ENDPAPER, 'alt="A marbled endpaper: stones of indigo, slate and celadon ink combed downward, with madder and ochre hearts dropped into them." width="720" height="1080"')}
          <figcaption>The endpaper is battal ground with hatip hearts, after the heart iyi already wears. Every pattern in these guides is computed, not drawn.</figcaption>
        </figure>
        <div class="title-page">
          <h1>The <b>iyi</b> guides</h1>
          <p class="what">iyi is a compiled language with Crystal's syntax, built on one rule: a module compiles against what its imports declare, never against their bodies. That rule is why its rebuilds are short, its programs small, and its interfaces readable without the source.</p>
          <p class="meta">Written for iyi 0.22.0. This is a draft: anything not yet run against that release is marked <span class="check">check against 0.22</span> where it appears.</p>
          <section aria-labelledby="start">
            <h2 id="start">Start here</h2>
            <p class="lede">Read Part I in order. It installs the compiler, builds a program in two modules, and tours the tools.</p>
            <ol class="start">${start}</ol>
          </section>
          <section class="contents-part" aria-labelledby="contents">
            <h2 id="contents">Contents</h2>
            <p class="lede">After Part I, read whatever your program needs next. Each part is bound in a different ebru pattern, and the same paper runs along the top of its chapters.</p>
            <ol class="contents">${contents}</ol>
          </section>
          <div class="colophon-land">
            <p>Ebru is the Turkish craft of floating ink on thickened water and lifting it onto paper. The six patterns here are battal, taraklı, gelgit, bülbül yuvası, şal and hatip, each computed from Jaffer and Lu's model of marbling with a fixed seed.</p>
            <p>Set in Literata and Atkinson Hyperlegible Mono, both under the SIL Open Font License.</p>
          </div>
        </div>
      </div>`;
  }

  // -------------------------------------------------------------- chapter
  const ICON_OK = '<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="8"/><path d="m6.5 10.2 2.4 2.4 4.6-5"/></svg>';
  const ICON_PART = '<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="8" stroke-dasharray="2.6 2.2"/><path d="M10 6v4.5M10 13.6v.1"/></svg>';
  const COUNT = ["", "", "two", "three", "four", "five", "six", "seven", "eight", "nine"];
  let spy = null;

  function renderChapter(slug) {
    const c = bySlug.get(slug);
    const p = partById.get(c.part);
    const idx = c.n - 1;
    const prev = chapters[idx - 1];
    const next = chapters[idx + 1];
    body.dataset.view = "chapter";
    document.title = `${c.title}: the iyi guides`;
    renderSidebar(slug);

    const article = el("article", { class: "chapter", "data-part": c.part, "aria-labelledby": "chapter-title" });
    const status = c.checks
      ? `<p class="status partial">${ICON_PART}<span>The examples here ran against iyi 0.22.0 on macOS arm64, except the ${c.checks === 1 ? "one place" : (COUNT[c.checks] || c.checks) + " places"} marked <span class="check">check against 0.22</span>.</span></p>`
      : `<p class="status ok">${ICON_OK}<span>Every example here ran against iyi 0.22.0 on macOS arm64, and the output shown is what it printed.</span></p>`;
    article.innerHTML = `
      <div class="marbled-edge">${paper(SWATCH[c.part], 'alt=""')}</div>
      <header>
        <p class="binding"><span><span class="roman">Part ${p.n}</span>, <em>${escHtml(p.title)}</em></span><span>bound in ${escHtml(p.pattern)}</span></p>
        <h1 id="chapter-title" tabindex="-1"><span class="cnum">${c.n}</span> ${escHtml(c.title)}</h1>
        <p class="dek">${escHtml(c.summary)}</p>
        ${status}
      </header>
      <div class="prose"></div>
      <nav class="turn" aria-label="Previous and next chapter">
        ${prev ? `<a class="prev" href="#/guides/${prev.slug}" rel="prev"><span class="dir">Previous</span><span class="ttl">${escHtml(prev.title)}</span><span class="prt">Part ${partById.get(prev.part).n}, ${escHtml(partById.get(prev.part).title)}</span></a>`
              : `<a class="prev" href="#/" rel="prev"><span class="dir">Previous</span><span class="ttl">The contents</span><span class="prt">Where the book begins</span></a>`}
        ${next ? `<a class="next" href="#/guides/${next.slug}" rel="next"><span class="dir">Next</span><span class="ttl">${escHtml(next.title)}</span><span class="prt">Part ${partById.get(next.part).n}, ${escHtml(partById.get(next.part).title)}</span></a>`
              : `<a class="next" href="#/" rel="next"><span class="dir">Next</span><span class="ttl">The contents</span><span class="prt">The end of the book, for now</span></a>`}
      </nav>
      <p class="colophon">${escHtml(p.caption)}</p>`;
    article.querySelector(".prose").appendChild(document.getElementById("ch-" + slug).content.cloneNode(true));
    main.replaceChildren(article);

    const heads = c.headings.filter((h) => h.depth <= 3);
    outline.innerHTML = heads.length
      ? `<h2 id="otp">On this page</h2><ol aria-labelledby="otp">${heads.map((h) =>
          `<li><a href="#/guides/${slug}/${h.id}" data-id="${h.id}"${h.depth === 3 ? ' style="padding-left:1.6rem"' : ""}>${escHtml(h.text)}</a></li>`).join("")}</ol>`
      : "";
    startSpy();
  }

  function startSpy() {
    if (spy) window.removeEventListener("scroll", spy);
    const links = Array.from(outline.querySelectorAll("a[data-id]"));
    const targets = links.map((a) => document.getElementById(a.dataset.id));
    let raf = 0;
    spy = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const line = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 80;
        let on = -1;
        targets.forEach((t, i) => { if (t && t.getBoundingClientRect().top <= line + 8) on = i; });
        const atEnd = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
        if (atEnd && targets.length) on = targets.length - 1;
        links.forEach((a, i) => { a.classList.toggle("on", i === on); if (i === on) a.setAttribute("aria-current", "location"); else a.removeAttribute("aria-current"); });
      });
    };
    window.addEventListener("scroll", spy, { passive: true });
    spy();
  }

  // ------------------------------------------------------------------ 404
  function renderMissing(hash) {
    body.dataset.view = "missing";
    document.title = "Not in the book: the iyi guides";
    renderSidebar(null);
    outline.innerHTML = "";
    const words = decodeURIComponent(hash.replace(/^#\/?(guides\/)?/, "")).replace(/[-_/]+/g, " ").trim();
    // Suggest chapters sharing any word with the address, best first.
    const terms = fold(words).split(/\s+/).filter((t) => t.length >= 3);
    const near = chapters.map((c) => {
      const hay = fold([c.slug, c.title, c.summary, ...c.headings.map((h) => h.text)].join(" "));
      return { slug: c.slug, title: c.title, score: terms.filter((t) => hay.includes(t) || (t.length > 4 && hay.includes(t.replace(/(es|s)$/, "")))).length };
    }).filter((r) => r.score > 0).sort((a, b) => b.score - a.score).slice(0, 3);
    main.innerHTML = `
      <div class="missing" data-part="crystal-and-targets">
        <div class="torn" role="img" aria-label="A marbled sheet with a strip torn out of it"></div>
        <h1 tabindex="-1">This page is not in the book</h1>
        <p>Nothing in the guides lives at <code>${escHtml(hash || "#")}</code>. It may have moved when the chapters were rearranged, or the link may have a typo in it.</p>
        ${near.length ? `<p>These chapters share a word with that address:</p><ul>${near.map((r) => `<li><a href="#/guides/${r.slug}">${escHtml(r.title)}</a></li>`).join("")}</ul>` : ""}
        <p><a href="#/">Go to the contents</a>, or start at <a href="#/guides/introduction">the introduction</a>.</p>
      </div>`;
  }

  // --------------------------------------------------------------- router
  let currentSlug = null;
  function route(fromHashChange) {
    const hash = location.hash;
    setDrawer(false, false);
    closeResults();
    let m;
    if (!hash || hash === "#" || hash === "#/") {
      currentSlug = null;
      renderLanding();
      renderSidebar(null);
      if (fromHashChange) { window.scrollTo(0, 0); main.focus({ preventScroll: true }); }
      return;
    }
    if ((m = hash.match(/^#\/guides\/([a-z0-9-]+)(?:\/([a-z0-9ıüöçşğ-]+))?\/?$/)) && bySlug.has(m[1])) {
      const [, slug, anchor] = m;
      if (slug !== currentSlug) {
        renderChapter(slug);
        currentSlug = slug;
        if (!anchor) { window.scrollTo(0, 0); if (fromHashChange) $("#chapter-title").focus({ preventScroll: true }); }
      }
      if (anchor) {
        const target = document.getElementById(anchor);
        if (target) {
          target.setAttribute("tabindex", "-1");
          target.scrollIntoView({ block: "start" });
          target.focus({ preventScroll: true });
        }
      }
      return;
    }
    currentSlug = null;
    renderMissing(hash);
    window.scrollTo(0, 0);
    if (fromHashChange) $(".missing h1").focus({ preventScroll: true });
  }
  window.addEventListener("hashchange", () => route(true));

  // skip link: a button, since a fragment link would be read as a route here.
  $(".skip").addEventListener("click", () => {
    const t = $("#chapter-title") || $(".missing h1") || main;
    t.setAttribute("tabindex", "-1");
    t.focus();
  });

  // ----------------------------------------------------------------- copy
  const dialog = $("#copy-dialog");
  dialog.querySelector(".close-dialog").addEventListener("click", () => dialog.close());
  main.addEventListener("click", (e) => {
    const b = e.target.closest(".copy");
    if (!b) return;
    const fig = b.closest(".code");
    const raw = fig.querySelector("code").innerText;
    const text = fig.dataset.lang === "console"
      ? raw.split("\n").filter((l) => l.startsWith("$ ")).map((l) => l.slice(2)).join("\n")
      : raw;
    const done = () => {
      b.classList.add("done");
      b.querySelector("span").textContent = "Copied";
      setTimeout(() => { b.classList.remove("done"); b.querySelector("span").textContent = "Copy"; }, 1600);
    };
    const fallback = () => {
      const ta = dialog.querySelector("textarea");
      ta.value = text;
      dialog.showModal();
      ta.focus();
      ta.select();
    };
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, fallback);
      else fallback();
    } catch (err) { fallback(); }
  });

  // --------------------------------------------------------------- search
  const FOLD = { "ı": "i", "İ": "i", "ş": "s", "Ş": "s", "ç": "c", "Ç": "c", "ğ": "g", "Ğ": "g", "ö": "o", "Ö": "o", "ü": "u", "Ü": "u", "’": "'" };
  const fold = (s) => Array.from(s, (ch) => { if (FOLD[ch]) return FOLD[ch]; const l = ch.toLowerCase(); return l.length === 1 ? l : ch; }).join("");
  const index = [];
  for (const c of chapters) {
    const p = partById.get(c.part);
    index.push({ kind: "chapter", slug: c.slug, title: c.title, where: `Chapter ${c.n}, Part ${p.n}: ${p.title}`, hay: fold(c.title + " " + c.summary), weight: 3, summary: c.summary });
    for (const h of c.headings) index.push({ kind: "heading", slug: c.slug, id: h.id, title: h.text, where: `in ${c.title}`, hay: fold(h.text), weight: 2 });
    index.push({ kind: "text", slug: c.slug, title: c.title, where: "", text: c.text, hay: fold(c.text), weight: 1 });
  }
  function search(q) {
    const terms = fold(q).split(/\s+/).filter((t) => t.length > 0);
    if (!terms.length) return [];
    const out = [];
    for (const it of index) {
      if (!terms.every((t) => it.hay.includes(t))) continue;
      let score = it.weight * 10;
      if (fold(it.title).startsWith(terms[0])) score += 5;
      if (terms.every((t) => fold(it.title).includes(t))) score += 8;
      out.push({ ...it, score });
    }
    out.sort((a, b) => b.score - a.score);
    // one text hit per chapter, and none for a chapter already matched by name
    const seen = new Set(out.filter((r) => r.kind !== "text").map((r) => r.slug));
    return out.filter((r) => r.kind !== "text" || (!seen.has(r.slug) && seen.add(r.slug)));
  }
  function markup(text, q) {
    const terms = fold(q).split(/\s+/).filter(Boolean);
    const f = fold(text);
    const hits = [];
    for (const t of terms) { let i = f.indexOf(t); while (i >= 0) { hits.push([i, i + t.length]); i = f.indexOf(t, i + t.length); } }
    hits.sort((a, b) => a[0] - b[0]);
    let out = "", at = 0;
    for (const [s, e] of hits) { if (s < at) continue; out += escHtml(text.slice(at, s)) + "<mark>" + escHtml(text.slice(s, e)) + "</mark>"; at = e; }
    return out + escHtml(text.slice(at));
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
    const found = search(q).slice(0, 14);
    active = found.length ? 0 : -1;
    if (!found.length) {
      results.innerHTML = `<p>Nothing in the guides matches \u201c${escHtml(q)}\u201d.</p>`;
    } else {
      const groups = [["chapter", "Chapters"], ["heading", "Sections"], ["text", "In the text"]];
      let html = "", n = 0;
      for (const [kind, label] of groups) {
        const g = found.filter((r) => r.kind === kind);
        if (!g.length) continue;
        html += `<p class="group" role="presentation">${label}</p>`;
        for (const r of g) {
          const href = r.kind === "heading" ? `#/guides/${r.slug}/${r.id}` : `#/guides/${r.slug}`;
          const where = r.kind === "text" ? markup(snippet(r.text, q), q)
            : r.kind === "chapter" ? `${markup(r.summary, q)} <i>${escHtml(r.where)}</i>` : escHtml(r.where);
          html += `<a class="result" role="option" id="r-${n}" href="${href}" aria-selected="false"><span class="r-title">${markup(r.title, q)}</span><span class="r-where">${where}</span></a>`;
          n++;
        }
      }
      results.innerHTML = html;
    }
    results.hidden = false;
    input.setAttribute("aria-expanded", "true");
    highlight();
  }
  function highlight() {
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
    if (e.key === "ArrowDown" && n) { e.preventDefault(); active = (active + 1) % n; highlight(); }
    else if (e.key === "ArrowUp" && n) { e.preventDefault(); active = (active - 1 + n) % n; highlight(); }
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
    input.blur();
    closeResults();
    if (location.hash === h) dispatchEvent(new HashChangeEvent("hashchange")); else location.hash = h;
  });
  results.addEventListener("mousedown", (e) => { if (e.target.closest(".result")) e.preventDefault(); });
  document.addEventListener("click", (e) => { if (!form.contains(e.target)) closeResults(); });

  document.addEventListener("keydown", (e) => {
    const t = e.target;
    const typing = t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable);
    if (e.key === "/" && !typing && !e.metaKey && !e.ctrlKey && !e.altKey) { e.preventDefault(); input.focus(); input.select(); }
    else if (e.key === "Escape" && body.classList.contains("drawer")) setDrawer(false);
  });

  route(false);
})();
