// Page controls shared by the guides. learn.js owns runnable cells.
(function () {
  "use strict";

  function enhanceSearch() {
    var form = document.querySelector("form[role=search]");
    if (!form) return;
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
