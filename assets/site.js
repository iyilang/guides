// Page controls shared by the guides. learn.js owns runnable cells.
(function (root) {
  "use strict";

  function legacyRoute(hash) {
    if (!hash.startsWith("#/")) return null;
    var route = hash.slice(1);
    var question = route.indexOf("?");
    var path = question < 0 ? route : route.slice(0, question);
    var query = question < 0 ? "" : route.slice(question + 1);
    path = "/" + path.replace(/^\/+/, "").replace(/\\/g, "%5C");
    if (path === "/.md") path = "/index.md";
    if (!path.endsWith(".md") && /^\/(?:play|examples)(?:\/|$)/.test(path)) {
      var parts = path.split("/");
      var fragment = "scratch=1";
      if (parts[1] === "examples" && parts[2]) fragment += "&example=" + encodeURIComponent(parts[2]);
      return "/#" + fragment + (query ? "&" + query : "");
    }
    if (path.startsWith("/guides/")) {
      var chapter = path.slice("/guides/".length).split("/");
      path = "/" + chapter[0] + (!query && chapter[1] ? "#" + chapter[1] : "");
    }
    return path + (query ? "#" + query : "");
  }

  function suggestionWords(path) {
    var value = path.replace(/^\/(?:guides|tour)\//, "");
    try { value = decodeURIComponent(value); } catch (error) { /* Keep the original malformed path. */ }
    return value.replace(/[-_/]+/g, " ").toLowerCase().split(/\s+/).filter(function (word) { return word.length >= 3; });
  }

  if (typeof module !== "undefined" && module.exports) module.exports = { legacyRoute: legacyRoute, suggestionWords: suggestionWords };
  if (!root.document) return;
  var redirect = legacyRoute(root.location.hash);
  if (redirect !== null) { root.location.replace(redirect); return; }

  var catalog;
  function index() {
    if (!catalog) catalog = fetch("/search.json").then(function (response) {
      if (!response.ok) throw new Error("Search unavailable");
      return response.json();
    }).catch(function (error) { catalog = null; throw error; });
    return catalog;
  }

  async function suggestMissing() {
    var page = document.querySelector('[data-page="not-found"] .missing-copy');
    if (!page || !root.IyiSearch) return;
    var words = suggestionWords(root.location.pathname);
    if (!words.length) return;
    try {
      var entries = await index();
      var hits = root.IyiSearch.rank(entries, words.join(" "), 20).filter(function (hit) { return hit.kind !== "text"; }).slice(0, 3);
      if (!hits.length) return;
      var section = document.createElement("section");
      var heading = document.createElement("h2"); heading.textContent = "You might be looking for";
      var list = document.createElement("ul");
      hits.forEach(function (hit) {
        var item = document.createElement("li"), link = document.createElement("a");
        link.href = hit.url; link.textContent = hit.heading ? hit.title + ": " + hit.heading : hit.title;
        item.appendChild(link); list.appendChild(item);
      });
      section.append(heading, list); page.appendChild(section);
    } catch (error) { /* The original not-found page remains usable. */ }
  }

  function enhanceSearch() {
    var form = document.querySelector("form[role=search]");
    if (!form) return;
    var input = form.querySelector('input[name="q"]');
    if (!input || !window.IyiSearch) return;
    var results = document.createElement("div");
    results.dataset.searchResults = "";
    results.setAttribute("aria-live", "polite");
    results.hidden = true;
    form.appendChild(results);
    
    var generation = 0;
    input.addEventListener("input", async function () {
      var current = ++generation;
      var query = input.value.trim();
      results.replaceChildren();
      results.hidden = !query;
      if (!query) return;
      try {
        var entries = await index();
        if (current !== generation) return;
        var hits = window.IyiSearch.rank(entries, query, 8);
        if (!hits.length) { results.textContent = "No matching pages."; return; }
        var list = document.createElement("ul");
        hits.forEach(function (hit) {
          var item = document.createElement("li");
          var link = document.createElement("a");
          link.href = hit.url;
          link.textContent = hit.heading ? hit.title + ": " + hit.heading : hit.title;
          item.appendChild(link); list.appendChild(item);
        });
        results.replaceChildren(list);
      } catch (error) {
        if (current === generation) results.textContent = "Suggestions unavailable. Press Search to search the guides.";
      }
    });
    document.addEventListener("keydown", function (event) {
      if (event.key !== "/" || event.ctrlKey || event.metaKey || event.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName) || event.target.isContentEditable) return;
      event.preventDefault();
      var drawer = document.querySelector("[data-drawer-toggle]");
      if (drawer && window.getComputedStyle(drawer).display !== "none" && !document.body.classList.contains("drawer")) drawer.click();
      input.focus();
    });
    form.setAttribute("data-enhanced", "true");
  }

  function enhanceTheme() {
    var toggle = document.querySelector("[data-theme-toggle]");
    if (!toggle) return;
    var current = document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark";
    function paint() {
      toggle.textContent = "Theme: " + current;
      toggle.setAttribute("aria-label", "Switch to " + (current === "light" ? "dark" : "light") + " theme");
    }
    paint();
    toggle.addEventListener("click", function () {
      current = current === "dark" ? "light" : "dark";
      document.documentElement.setAttribute("data-theme", current);
      try { window.localStorage.setItem("iyi-guides-theme", current); } catch (error) { /* private mode */ }
      paint();
    });
  }

  function enhanceNavigation() {
    var navToggle = document.querySelector("[data-nav-toggle]");
    var masthead = document.querySelector(".masthead");
    var drawerToggle = document.querySelector("[data-drawer-toggle]");
    var drawerClosers = document.querySelectorAll("[data-drawer-close]");

    function setNav(open) {
      if (!navToggle || !masthead) return;
      masthead.setAttribute("data-open", String(open));
      navToggle.setAttribute("aria-expanded", String(open));
    }

    function setDrawer(open) {
      document.body.classList.toggle("drawer", open);
      if (drawerToggle) drawerToggle.setAttribute("aria-expanded", String(open));
      drawerClosers.forEach(function (button) { button.hidden = !open; });
    }

    if (navToggle && masthead) {
      navToggle.setAttribute("aria-expanded", String(masthead.getAttribute("data-open") === "true"));
      navToggle.addEventListener("click", function () { setNav(masthead.getAttribute("data-open") !== "true"); });
    }
    if (drawerToggle) {
      setDrawer(document.body.classList.contains("drawer"));
      drawerToggle.addEventListener("click", function () { setDrawer(!document.body.classList.contains("drawer")); });
    }
    drawerClosers.forEach(function (button) {
      button.addEventListener("click", function () {
        setDrawer(false);
        if (drawerToggle) drawerToggle.focus();
      });
    });
    document.addEventListener("keydown", function (event) {
      if (event.key !== "Escape") return;
      if (document.body.classList.contains("drawer")) {
        setDrawer(false);
        if (drawerToggle) drawerToggle.focus();
      } else if (masthead && masthead.getAttribute("data-open") === "true") {
        setNav(false);
        if (navToggle) navToggle.focus();
      }
    });
  }

  enhanceSearch();
  suggestMissing();
  enhanceNavigation();
  enhanceTheme();
})(typeof window !== "undefined" ? window : globalThis);
