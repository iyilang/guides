// Page controls shared by the guides. learn.js owns runnable cells.
(function () {
  "use strict";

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
    var catalog;
    var generation = 0;
    function index() {
      if (!catalog) catalog = fetch("/search.json").then(function (response) {
        if (!response.ok) throw new Error("Search unavailable");
        return response.json();
      }).catch(function (error) { catalog = null; throw error; });
      return catalog;
    }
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
  enhanceNavigation();
  enhanceTheme();
})();
