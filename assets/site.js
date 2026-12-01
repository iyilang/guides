// Progressive enhancement. Without this file every page still reads, and every
// recorded output is on the page. With it, a runnable cell gets a Run button
// that posts its code to the run API on this origin and shows the result as
// text (never as markup). Nothing runs until someone presses the button.
(function () {
  "use strict";

  var STATUS_ID = 0;

  function setStatus(region, words) {
    region.textContent = words;
  }

  function showOutput(pre, text) {
    pre.textContent = text;
  }

  function enhanceRunCell(cell) {
    var figure = cell.querySelector("figure.code");
    if (!figure || cell.querySelector(".cell-run")) return;
    var code = figure.querySelector("code");
    var recorded = cell.querySelector(".recorded");
    var output = recorded ? recorded.querySelector("pre") : null;
    if (!code || !output) return;

    STATUS_ID += 1;
    var id = "cell-status-" + STATUS_ID;
    var bar = document.createElement("div");
    bar.className = "cell-run";
    var button = document.createElement("button");
    button.type = "button";
    button.className = "run";
    button.setAttribute("aria-keyshortcuts", "Control+Enter Meta+Enter");
    button.setAttribute("aria-describedby", id);
    button.textContent = "Run (Ctrl+Enter)";
    var status = document.createElement("p");
    status.id = id;
    status.className = "cell-status";
    status.setAttribute("aria-live", "polite");
    setStatus(status, "Recorded with iyi 0.22.0");
    bar.appendChild(button);
    bar.appendChild(status);
    figure.parentNode.insertBefore(bar, figure.nextSibling);

    button.addEventListener("click", function () {
      setStatus(status, "Running");
      fetch("/api/v1/run", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Accept": "application/json" },
        body: JSON.stringify({ source: code.textContent })
      }).then(function (response) {
        return response.json().then(function (body) { return { ok: response.ok, body: body }; });
      }).then(function (result) {
        if (!result.ok) {
          setStatus(status, "The run did not start: " + (result.body.title || "error"));
          return;
        }
        var body = result.body;
        showOutput(output, (body.stdout || "") + (body.stderr ? "\n" + body.stderr : ""));
        if (body.phase === "compile") {
          setStatus(status, "Did not compile");
        } else {
          setStatus(status, "Ran just now, exit " + body.exit_code);
        }
      }).catch(function () {
        setStatus(status, "The run did not reach the server");
      });
    });
  }

  function enhanceSearch() {
    var form = document.querySelector("form[role=search]");
    if (!form) return;
    form.setAttribute("data-enhanced", "true");
  }

  function enhanceTheme() {
    var toggle = document.querySelector("[data-theme-toggle]");
    if (!toggle) return;
    var order = ["system", "light", "dark"];
    var current = document.documentElement.getAttribute("data-theme") || "system";
    toggle.textContent = "Theme: " + current;
    toggle.addEventListener("click", function () {
      var next = order[(order.indexOf(current) + 1) % order.length];
      current = next;
      if (next === "system") {
        document.documentElement.removeAttribute("data-theme");
        try { window.localStorage.removeItem("iyi-guides-theme"); } catch (error) { /* private mode */ }
      } else {
        document.documentElement.setAttribute("data-theme", next);
        try { window.localStorage.setItem("iyi-guides-theme", next); } catch (error) { /* private mode */ }
      }
      toggle.textContent = "Theme: " + next;
    });
  }

  document.querySelectorAll("section.cell[data-kind=run]").forEach(enhanceRunCell);
  enhanceSearch();
  enhanceTheme();
})();
