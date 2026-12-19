# iyi guides

[![Net CI time saved in this repository over the last 30 days](https://metrics.stoop.build/b/lpqqrvci2trg4ce5xfeneql7tw.svg)](https://github.com/iyilang/guides/actions/workflows/stoop-report.yml)

Learn [iyi](https://github.com/iyilang/iyi) in one site: run a program, follow the Keep the dots track, and read chapters with runnable examples. Every page has a Markdown twin for agents and readers.

The intended public address is `https://guides.iyi.dev`. Production API routing and live execution have not yet been verified.

## What is here

- `guides.iyi`: the command line. `build`, `check`, `examples` and `serve`.
- `src/`: the generator and the server, in iyi, using `jwaldrip/markd` v0.1.0 for prose. Tables and callouts are handled by the generator.
- `guides/`: the chapters, grouped by `guides/groups.yml`. Each chapter is `NN-slug.md` with frontmatter (`title`, `order`, `summary`, and optionally `verified`, `spec`, `sources`).
- `solutions/`: reference solutions for `iyi challenge` blocks, checked against each block's `expect` fence.
- `highlight/`: the compiler's own highlighter, built with `iyi build --crystal`.
- `assets/`: the browser scripts, the guides stylesheets that sit on top of the shared kit, and static share cards. `search.js` ranks exactly as `src/search.iyi` does.
- `chrome/`: the shared iyi masthead, search sub-row, footer, tokens and content primitives, vendored from `iyilang/website` at the commit in `chrome/chrome.lock`. Update it with `sh chrome/sync.sh pull <commit> chrome`. CI runs `sh chrome/sync.sh check`, which fails on a local edit to the vendored files and on guides CSS that mentions an `.iyi-` class or redeclares a kit token.
- `track/track.json`: the ten level starters, solutions, goals and the finale. Recorded starter output was captured with the checksummed iyi 0.22.0 release.
- `ci/`: the agent and browser checks, including a browser-only fake API that does not execute code and a separate fake front for the compiler-backed cell check.
- `Dockerfile`: the image. The final stage runs `guides serve` as uid 10001.

## Commands

```sh
iyi build guides.iyi -o guides
iyi build --crystal highlight/highlight.iyi -o guides-highlight
GUIDES_HIGHLIGHTER=$PWD/guides-highlight ./guides examples --source .
GUIDES_HIGHLIGHTER=$PWD/guides-highlight ./guides build --source . --out site --commit "$(git rev-parse HEAD)" --compiler-version 0.22.0
./guides check site
PUBLIC_BASE_URL=http://127.0.0.1:8080 ./guides serve site --port 8080
```

`serve` reads its environment once: `PUBLIC_BASE_URL` (the absolute address this site answers at), `ROBOTS` (`noindex` unless set to `index`), `TRY_URL` (the try origin for discovery links, default `https://iyi-try.web.app`), `GUIDES_API_BASE` (an optional same-origin path prefix for editor calls) and `FRONT_URL` (a development proxy for `/api/**` and `/mcp`). `TRY_URL` must be an HTTP or HTTPS origin without credentials, a path, query or fragment. Production Hosting routes the API and MCP paths to the front.

The browser smoke's API is a fake. It proves the browser flow and request shape, not the production front, runner or Hosting rewrite. The separate compiler-backed fake front is unsandboxed and must never be deployed.

The share cards use the existing mascot and fonts from `docs/mock/`. To regenerate them after a track change, install the pinned `ci` dependencies and Playwright's headless Chromium, then run `node ci/cards.mjs`. The cards contain the level and its goal, never code from a share link.

## Agents

Every page is at its address with `.md` as well. The same address answers Markdown to a client whose `Accept` header names `text/markdown`. `llms.txt`, `llms-full.txt`, `track.json`, `guides.json`, `sitemap.xml` and `search.json` describe the site. `GET /search?q=` answers HTML, Markdown or JSON.

## Status

The track has ten levels and a finale. The guides follow the sixteen-chapter sequence in the approved mock. The try front that answers `/api/**` and `/mcp` lives in `iyilang/try`.

The examples and level solutions are checked with iyi 0.22.0. The production front and Hosting rewrite still need live integration proof.

## Licence

Apache-2.0. See `LICENSE`.
