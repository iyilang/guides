// Runs synchronously in the head, so the saved theme is set before first paint.
(function () {
  "use strict";
  var saved = null;
  try { saved = window.localStorage.getItem("iyi-guides-theme"); } catch (error) { saved = null; }
  if (saved === "light" || saved === "dark") {
    document.documentElement.setAttribute("data-theme", saved);
  }
})();
