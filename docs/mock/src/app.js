(function () {
  "use strict";

  const { parts, chapters } = GUIDES;
  const bySlug = new Map(chapters.map((c, i) => [c.slug, Object.assign(c, { n: i + 1 })]));
  const partById = new Map(parts.map((p) => [p.id, p]));
  const $ = (s, r = document) => r.querySelector(s);
  const escHtml = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const mascot = (attrs) => `<img src="${MASCOT}" ${attrs}>`;
  document.querySelectorAll("img[data-mascot]").forEach((img) => { img.src = MASCOT; });

  const body = document.body;
  const main = $("#main");
  const tree = $(".tree");
  const outline = $(".outline");
  const where = $(".guidebar-where");

  // ------------------------------------------------------------- storage
  // A Relic frame has an opaque origin, where storage throws. The scheme then
  // lives in memory for this visit, and the reader is told once.
  let memoryTheme = null;
  let told = false;
  function toast(text) {
    const t = document.createElement("div");
    t.className = "toast";
    t.setAttribute("role", "status");
    t.textContent = text;
    body.appendChild(t);
    setTimeout(() => t.remove(), 6000);
  }
  function remember(want) {
    try { localStorage.setItem("iyi-theme", want); return; } catch (e) { /* opaque origin */ }
    memoryTheme = want;
    if (!told) { told = true; toast("This page cannot save settings here, so the colour scheme lasts until you close it."); }
  }

  // --------------------------------------------------------------- scheme
  // As on iyi.dev: dark unless <html> says light, and the mark names the press.
  const root = document.documentElement;
  const meta = $('meta[name="theme-color"]');
  const scheme = $(".scheme-toggle");
  function applyScheme(want) {
    if (want === "light") root.dataset.theme = "light"; else delete root.dataset.theme;
    meta.content = want === "light" ? "#ffffff" : "#0a0908";
    scheme.setAttribute("aria-label", want === "light" ? "Switch to the dark color scheme" : "Switch to the light color scheme");
  }
  applyScheme(root.dataset.theme === "light" ? "light" : "dark");
  scheme.addEventListener("click", () => {
    const want = root.dataset.theme === "light" ? "dark" : "light";
    applyScheme(want);
    remember(want);
  });

  // ------------------------------------------------------------ site menu
  const masthead = $(".masthead");
  const menu = $(".menu-toggle");
  const setMenu = (open) => { masthead.dataset.open = String(open); menu.setAttribute("aria-expanded", String(open)); };
  menu.addEventListener("click", () => setMenu(masthead.dataset.open !== "true"));
  $("#site-nav").addEventListener("click", (e) => { if (e.target.closest("a")) setMenu(false); });

  // --------------------------------------------------------- chapter drawer
  const chaptersBtn = $(".chapters-toggle");
  const scrim = $(".scrim");
  const narrow = window.matchMedia("(max-width: 959px)");
  function setDrawer(open, focus = true) {
    body.classList.toggle("drawer", open);
    chaptersBtn.setAttribute("aria-expanded", String(open));
    scrim.hidden = !open;
    if (open) setMenu(false);
    if (open && focus) {
      const cur = tree.querySelector('[aria-current="page"]') || tree.querySelector("a");
      if (cur) cur.focus();
    } else if (!open && focus && narrow.matches) chaptersBtn.focus();
  }
  chaptersBtn.addEventListener("click", () => setDrawer(!body.classList.contains("drawer")));
  scrim.addEventListener("click", () => setDrawer(false));
  narrow.addEventListener("change", () => setDrawer(false, false));

  // ---------------------------------------------------------------- tree
  const open = new Set();
  const chevron = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3.5 10.5 8 6 12.5"/></svg>';
  function renderTree(current) {
    const cur = current && bySlug.get(current);
    if (cur) open.add(cur.part);
    let html = `<a class="home" href="#/">${mascot('alt="" width="20" height="19"')}The guides</a>`;
    for (const p of parts) {
      const isOpen = open.has(p.id);
      html += `<div class="part" data-part="${p.id}">` +
        `<button type="button" class="part-toggle" aria-expanded="${isOpen}" aria-controls="p-${p.id}"><span>${escHtml(p.title)}<small>part ${p.n} · ${p.chapters.length} chapters</small></span>${chevron}</button>` +
        `<ol id="p-${p.id}"${isOpen ? "" : " hidden"}>` +
        p.chapters.map((s) => {
          const c = bySlug.get(s);
          return `<li><a href="#/guides/${s}"${s === current ? ' aria-current="page"' : ""}><span class="num">${c.n}</span><span>${escHtml(c.title)}</span></a></li>`;
        }).join("") + "</ol></div>";
    }
    tree.innerHTML = html;
  }
  tree.addEventListener("click", (e) => {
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
    document.title = "Guides | iyi";
    outline.innerHTML = "";
    where.textContent = "The guides";
    const path = chapters.map((c) => `<a href="#/guides/${c.slug}"><span>${c.n}</span>${escHtml(c.short || c.title)}</a>`).join("");
    const cards = parts.map((p) => `
      <li class="card" data-part="${p.id}">
        <div class="card__bar"><strong id="part-${p.id}">${escHtml(p.title)}</strong><span>part ${p.n} · ${p.chapters.length} chapters</span></div>
        <ol aria-labelledby="part-${p.id}">${p.chapters.map((s) => {
          const c = bySlug.get(s);
          return `<li><a href="#/guides/${s}"><span class="num">${String(c.n).padStart(2, "0")}</span><b>${escHtml(c.title)}</b><span class="sum">${escHtml(c.summary)}</span></a></li>`;
        }).join("")}</ol>
      </li>`).join("");
    main.innerHTML = `
      <div class="hero">
        <div class="hero-copy">
          <p class="eyebrow">${mascot('alt="" width="20" height="19"')}Learn</p>
          <h1>The iyi guides</h1>
          <p class="lead">iyi is a compiled language with Crystal's syntax, built on one rule: a module compiles against what its imports declare, never against their bodies. These guides teach it by writing programs, a short chapter at a time.</p>
          <p class="meta">Written for iyi 0.22.0. This is a draft: anything not yet run against that release is marked <span class="chip chip--warn">check 0.22</span> where it appears.</p>
          <div class="btns">
            <a class="button" href="#/guides/introduction">Start at chapter one &#8594;</a>
            <a class="button button--ghost" href="#/guides/first-program">Or write your first program</a>
          </div>
        </div>
        ${mascot('class="hero-mascot" alt="The iyi mascot, a red heart, waving" width="628" height="591"')}
      </div>
      <section class="sec" aria-labelledby="start">
        <h2 id="start">The path</h2>
        <p class="lead">Sixteen chapters in six parts. Read Part I in order; after that, read whatever your program needs next.</p>
        <nav class="path" aria-label="Every chapter">${path}</nav>
      </section>
      <section class="sec" aria-labelledby="contents">
        <h2 id="contents">Contents</h2>
        <p class="lead">Each chapter runs its examples against the 0.22.0 compiler and shows what it printed.</p>
        <ol class="parts">${cards}</ol>
      </section>`;
  }

  // -------------------------------------------------------------- chapter
  const COUNT = ["", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];
  let spy = null;
  function renderChapter(slug) {
    const c = bySlug.get(slug);
    const p = partById.get(c.part);
    const prev = chapters[c.n - 2];
    const next = chapters[c.n];
    body.dataset.view = "chapter";
    document.title = `${c.title} | iyi guides`;
    where.textContent = `Part ${p.n} · ${c.title}`;
    renderTree(slug);

    const status = c.checks
      ? `<p class="status"><span class="chip chip--warn">${COUNT[c.checks] || c.checks} to check</span>Examples ran against iyi 0.22.0 on macOS arm64, except where marked.</p>`
      : `<p class="status"><span class="chip chip--ok">ran on 0.22.0</span>Every example ran against iyi 0.22.0 on macOS arm64, and the output is what it printed.</p>`;
    const article = document.createElement("article");
    article.className = "lesson";
    article.setAttribute("aria-labelledby", "chapter-title");
    article.innerHTML = `
      <header class="lesson-head">
        <p class="eyebrow">${mascot('alt="" width="20" height="19"')}Part ${p.n} · ${escHtml(p.title)}</p>
        <h1 id="chapter-title" tabindex="-1">${escHtml(c.title)}</h1>
        <p class="lead">${escHtml(c.summary)}</p>
        <p class="small"><a href="#/">Learn</a> · chapter ${c.n} of ${chapters.length}</p>
        ${status}
      </header>
      <div class="prose"></div>
      <nav class="pager" aria-label="Sequence">
        ${prev ? `<a class="button button--ghost prev" href="#/guides/${prev.slug}" rel="prev"><span><span class="dir">previous</span>&#8592; ${prev.n}. ${escHtml(prev.title)}</span></a>`
               : `<a class="button button--ghost prev" href="#/" rel="prev"><span><span class="dir">previous</span>&#8592; All chapters</span></a>`}
        ${next ? `<a class="button next" href="#/guides/${next.slug}" rel="next"><span><span class="dir">next</span>${next.n}. ${escHtml(next.title)} &#8594;</span></a>`
               : `<a class="button next" href="#/" rel="next"><span><span class="dir">next</span>Back to the contents &#8594;</span></a>`}
      </nav>`;
    article.querySelector(".prose").appendChild(document.getElementById("ch-" + slug).content.cloneNode(true));
    main.replaceChildren(article);

    const heads = c.headings.filter((h) => h.depth <= 3);
    outline.innerHTML = heads.length
      ? `<h2 id="otp">In this chapter</h2><ol aria-labelledby="otp">${heads.map((h) =>
          `<li><a href="#/guides/${slug}/${h.id}" data-id="${h.id}"${h.depth === 3 ? ' style="padding-left:22px"' : ""}>${escHtml(h.text)}</a></li>`).join("")}</ol>`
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
        const line = parseFloat(getComputedStyle(root).scrollPaddingTop) || 84;
        let on = -1;
        targets.forEach((t, i) => { if (t && t.getBoundingClientRect().top <= line + 8) on = i; });
        if (window.innerHeight + window.scrollY >= root.scrollHeight - 4 && targets.length) on = targets.length - 1;
        links.forEach((a, i) => { a.classList.toggle("on", i === on); if (i === on) a.setAttribute("aria-current", "location"); else a.removeAttribute("aria-current"); });
      });
    };
    window.addEventListener("scroll", spy, { passive: true });
    spy();
  }

  // ------------------------------------------------------------------ 404
  function renderMissing(hash) {
    body.dataset.view = "missing";
    document.title = "Not in the guides | iyi";
    where.textContent = "Not in the guides";
    renderTree(null);
    outline.innerHTML = "";
    const words = decodeURIComponent(hash.replace(/^#\/?(guides\/)?/, "")).replace(/[-_/]+/g, " ").trim();
    // Suggest chapters sharing any word with the address, best first.
    const terms = fold(words).split(/\s+/).filter((t) => t.length >= 3);
    const near = chapters.map((c) => {
      const hay = fold([c.slug, c.title, c.summary, ...c.headings.map((h) => h.text)].join(" "));
      return { slug: c.slug, title: c.title, score: terms.filter((t) => hay.includes(t) || (t.length > 4 && hay.includes(t.replace(/(es|s)$/, "")))).length };
    }).filter((r) => r.score > 0).sort((a, b) => b.score - a.score).slice(0, 3);
    main.innerHTML = `
      <div class="missing">
        <div class="missing-copy">
          <p class="eyebrow">Learn</p>
          <h1 tabindex="-1">This page is not in the guides</h1>
          <p>Nothing lives at <code>${escHtml(hash || "#")}</code>. It may have moved when the chapters were rearranged, or the link may have a typo in it.</p>
          ${near.length ? `<p>These chapters share a word with that address:</p><ul>${near.map((r) => `<li><a href="#/guides/${r.slug}">${escHtml(r.title)}</a></li>`).join("")}</ul>` : ""}
          <div class="btns">
            <a class="button" href="#/">Go to the contents &#8594;</a>
            <a class="button button--ghost" href="#/guides/introduction">Start at the introduction</a>
          </div>
        </div>
        ${mascot('alt="The iyi mascot, a red heart, waving" width="628" height="591"')}
      </div>`;
  }

  // --------------------------------------------------------------- router
  let currentSlug = null;
  function route(fromHashChange) {
    const hash = location.hash;
    setDrawer(false, false);
    setMenu(false);
    closeResults();
    if (dialog.open) dialog.close();
    let m;
    if (!hash || hash === "#" || hash === "#/") {
      currentSlug = null;
      renderLanding();
      renderTree(null);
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
        if (target) { target.setAttribute("tabindex", "-1"); target.scrollIntoView({ block: "start" }); target.focus({ preventScroll: true }); }
      }
      return;
    }
    currentSlug = null;
    renderMissing(hash);
    window.scrollTo(0, 0);
    if (fromHashChange) $(".missing h1").focus({ preventScroll: true });
  }
  window.addEventListener("hashchange", () => route(true));

  // The skip control is a button: a fragment link would be read as a route here.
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
    const label = b.querySelector("span");
    const done = () => { b.classList.add("done"); label.textContent = "Copied"; setTimeout(() => { b.classList.remove("done"); label.textContent = "Copy"; }, 1600); };
    const fallback = () => { const ta = dialog.querySelector("textarea"); ta.value = text; dialog.showModal(); ta.focus(); ta.select(); };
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
    index.push({ kind: "chapter", slug: c.slug, title: c.title, where: `chapter ${c.n} · part ${p.n}, ${p.title}`, hay: fold(c.title + " " + c.summary), weight: 3, summary: c.summary });
    for (const h of c.headings) index.push({ kind: "heading", slug: c.slug, id: h.id, title: h.text, where: `in ${c.title}`, hay: fold(h.text), weight: 2 });
    index.push({ kind: "text", slug: c.slug, title: c.title, where: "", text: c.text, hay: fold(c.text), weight: 1 });
  }
  function search(q) {
    const terms = fold(q).split(/\s+/).filter(Boolean);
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
      const groups = [["chapter", "chapters"], ["heading", "sections"], ["text", "in the text"]];
      let html = "", n = 0;
      for (const [kind, label] of groups) {
        const g = found.filter((r) => r.kind === kind);
        if (!g.length) continue;
        html += `<p class="group" role="presentation">${label}</p>`;
        for (const r of g) {
          const href = r.kind === "heading" ? `#/guides/${r.slug}/${r.id}` : `#/guides/${r.slug}`;
          const sub = r.kind === "text" ? markup(snippet(r.text, q), q)
            : r.kind === "chapter" ? `${markup(r.summary, q)} <i>${escHtml(r.where)}</i>` : escHtml(r.where);
          html += `<a class="result" role="option" id="r-${n}" href="${href}" aria-selected="false"><span class="r-title">${markup(r.title, q)}</span><span class="r-where">${sub}</span></a>`;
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
    if (e.key === "/" && !typing && !e.metaKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault();
      if (narrow.matches) setDrawer(true, false);
      input.focus();
      input.select();
    } else if (e.key === "Escape" && body.classList.contains("drawer")) setDrawer(false);
  });

  route(false);
})();
