# iyi guides

The guides to the [iyi](https://github.com/iyilang/iyi) programming language: chapters written in Markdown, runnable examples checked against the pinned compiler, and a pages server that answers every page as HTML or as Markdown to an agent that asks for it.

Live first on `https://iyi-guides.web.app` (noindex) through the infra rail. `guides.iyi.dev` attaches later.

## What is here

- `guides.iyi`: the command line. `build`, `check`, `examples` and `serve`.
- `src/`: the generator and the server, in iyi, using `jwaldrip/markd` v0.1.0 for prose. Tables and callouts are handled by the generator.
- `guides/`: the chapters, grouped by `guides/groups.yml`. Each chapter is `NN-slug.md` with frontmatter (`title`, `order`, `summary`, and optionally `verified`, `spec`, `sources`).
- `solutions/`: reference solutions for `iyi challenge` blocks, checked against each block's `expect` fence.
- `highlight/`: the compiler's own highlighter, built with `iyi build --crystal`.
- `assets/`: the stylesheet and the browser scripts. `search.js` ranks exactly as `src/search.iyi` does.
- `ci/`: the agent smoke, the search parity check, the cell run check and a fake run API for the cell check.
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

`serve` reads its environment once: `PUBLIC_BASE_URL` (the absolute address this site answers at), `ROBOTS` (`noindex` unless set to `index`), `TRY_URL` (the try site, for links) and `FRONT_URL` (a development proxy for `/api/**` and `/mcp`; production has Hosting do that rewrite).

## Agents

Every page is at its address with `.md` as well. The same address answers Markdown to a client whose `Accept` header names `text/markdown`. `llms.txt`, `llms-full.txt`, `guides.json`, `sitemap.xml` and `search.json` describe the site. `GET /search?q=` answers HTML, Markdown or JSON.

## Status

This is the generator and the pages server for the first two chapters, `installing` and `first-program`. The final design is not in place (the chapters are unstyled), and the other fourteen chapters are not written. The try front that answers `/api/**` and `/mcp` lives in `iyilang/try`. The cell run here uses a fake front that runs the compiler without a sandbox; it exists only for these checks and must never be deployed.

Checked against iyi 0.22.0 on macOS arm64 and in CI. Anything on a page that was not checked says so with a visible note.

## Licence

Apache-2.0. See `LICENSE`.
