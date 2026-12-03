// The guides' in-page search. It ranks search.json the way src/search.iyi ranks
// it for /search, which follows the approved mock (app.js:341-366): the same
// folding, the same items (chapter, heading, text), the same weights and
// bonuses, the same stable sort and the same one-text-hit-per-chapter rule.
// The parity check in ci/search-parity.mjs holds the two to identical answers.
(function (root) {
  "use strict";

  var FOLD = {
    "\u0131": "i", "\u0130": "i",
    "\u015f": "s", "\u015e": "s",
    "\u00e7": "c", "\u00c7": "c",
    "\u011f": "g", "\u011e": "g",
    "\u00f6": "o", "\u00d6": "o",
    "\u00fc": "u", "\u00dc": "u",
    "\u2019": "'"
  };

  function fold(value) {
    var out = "";
    for (var i = 0; i < value.length; i++) {
      var c = value.charAt(i);
      if (Object.prototype.hasOwnProperty.call(FOLD, c)) out += FOLD[c];
      else if (c >= "A" && c <= "Z") out += String.fromCharCode(c.charCodeAt(0) + 32);
      else out += c;
    }
    return out;
  }

  function tokens(query) {
    return fold(query).split(" ").filter(function (word) { return word.length > 0; });
  }

  function items(entries) {
    var all = [];
    entries.forEach(function (entry) {
      if (entry.k && entry.k !== "chapter") {
        all.push({ kind: entry.k, slug: "", title: entry.t, heading: "", url: entry.u, hay: fold(entry.t + " " + entry.s + " " + entry.x), weight: 2, summary: entry.s });
        return;
      }
      all.push({ kind: "chapter", slug: entry.u.slice(1), title: entry.t, heading: "", url: entry.u, hay: fold(entry.t + " " + entry.s), weight: 3, summary: entry.s });
      entry.h.forEach(function (h) {
        all.push({ kind: "heading", slug: entry.u.slice(1), title: entry.t, heading: h.t, url: h.u, hay: fold(h.t), weight: 2, summary: entry.s });
      });
      all.push({ kind: "text", slug: entry.u.slice(1), title: entry.t, heading: "", url: entry.u, hay: fold(entry.x), weight: 1, summary: entry.s });
    });
    return all;
  }

  function rank(entries, query, limit) {
    var words = tokens(query);
    if (words.length === 0) return [];
    var scored = [];
    items(entries).forEach(function (item) {
      var matched = words.every(function (word) { return item.hay.indexOf(word) >= 0; });
      if (!matched) return;
      var score = item.weight * 10;
      if (fold(item.title).indexOf(words[0]) === 0) score += 5;
      if (words.every(function (word) { return fold(item.title).indexOf(word) >= 0; })) score += 8;
      scored.push({ item: item, score: score });
    });
    var sorted = [];
    scored.forEach(function (pair) {
      var at = sorted.length;
      while (at > 0 && sorted[at - 1].score < pair.score) at -= 1;
      sorted.splice(at, 0, pair);
    });
    var named = {};
    sorted.forEach(function (pair) { if (pair.item.kind !== "text") named[pair.item.slug] = true; });
    var texted = {};
    var hits = [];
    for (var i = 0; i < sorted.length && hits.length < limit; i++) {
      var item = sorted[i].item;
      if (item.kind === "text") {
        if (named[item.slug] || texted[item.slug]) continue;
        texted[item.slug] = true;
      }
      hits.push({ kind: item.kind, slug: item.slug, title: item.title, heading: item.heading, url: item.url, snippet: item.summary, score: sorted[i].score });
    }
    return hits;
  }

  var api = { fold: fold, tokens: tokens, rank: rank };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.IyiSearch = api;
})(typeof window !== "undefined" ? window : globalThis);
