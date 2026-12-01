# guides.iyi.dev mock: the ebru book

A clickable mock of the iyi guides, for review before the real site is built. `guides-mock.html` is the whole mock in one self-contained file: fonts, images, styles, scripts and all 16 chapters are inlined, it makes no network requests, and its routes are hash routes (`#/guides/<slug>`), so it also works inside a Relic's sandboxed frame.

## The idea

The guides are set as a bound book with ebru endpapers. *iyi* is Turkish for "good", and ebru is the Turkish craft of marbling paper. The title page opens on a marbled endpaper, and each of the six parts is "bound" in a traditional pattern (battal, taraklı, gelgit, bülbül yuvası, şal, hatip), shown beside the part in the contents and as a strip above each of its chapters. The papers are computed, not drawn: `ebru/ebru.js` implements Jaffer and Lu's mathematical marbling model, and every sheet is one run with a fixed seed. The dark scheme is the same sheets floated on indigo-dyed paper with saffron ink, not an inversion.

Type: Literata for text and Atkinson Hyperlegible Mono for code. Both are under the SIL Open Font License 1.1 (`fonts/OFL-*.txt`), which permits embedding.

The reader follows Elixir's guides: a sidebar tree grouped by part, an "On this page" outline that follows the scroll, Previous and Next at the foot of each chapter, Copy on every code block, instant search with `/` to focus, light and dark schemes, a drawer at phone width, and a 404 for unknown addresses.

## Layout

| Path | What it is |
|---|---|
| `content/*.md` | The chapters, with front matter for slug, part and summary. `{check}` marks a claim not yet run against iyi 0.22.0. |
| `src/` | The page shell, stylesheet, app script and the Relic click and submit handlers. |
| `ebru/ebru.js`, `ebru/render.html` | The marbling generator, and a page that renders every sheet for saving into `img/`. |
| `img/` | The rendered sheets, light and dark, as WebP. |
| `fonts/` | The woff2 subsets that are inlined, with their licences. |
| `build.mjs` | Builds `guides-mock.html` and `chapters.json`. |
| `shots/` | Screenshots and design-gate measurements of this build. |
| `sandbox-probe.html` | Loads the built file in an `allow-scripts` sandboxed iframe, as a Relic does. |

## Building

```sh
bun install
bun build.mjs
```

To re-render the papers, serve this directory over loopback HTTP, open `ebru/render.html` in a headless browser, and save each entry of `window.SHEETS_OUT` as `img/ebru-<name>.webp`.

## Content and what is not verified

The chapters adapt the iyi README, INSTALL.md, SPEC.md, the website's tour samples and the db and sqlite package READMEs. Every example shown as run was run against the iyi 0.22.0 release on macOS arm64, and the outputs are what it printed. Claims that were not run carry a visible "check against 0.22" marker: the Windows installer, building from source, `gh attestation`, editor setups, `iyi mod tidy`, `mod reach`, `mod release`, `iyi bind`, `iyi migrate`, `--static` on Linux, WebAssembly, cancellation, and the README's benchmark figures.

Running the compiler turned up three places where the existing docs or release disagree with 0.22.0:

- The README still shows `g.spawn(serial: true)`. 0.22.0 refuses `serial:` and asks for `g.spawn(unit: :same)`.
- Inside a project made with `iyi init hello`, the compiler's hint for a missing import suggests `import hello/app/greeter::{polite}`, which does not resolve; `import app/greeter::{polite}` does.
- On macOS, `iyi run --crystal` fails with the 0.22.0 darwin release archive: it carries 2,074 AppleDouble `._` files beside Crystal's sources, and the compiler reads one as source.

## Checks on this build

- At 1440x900 and 390x844, in light and dark, all 19 routes (contents, 16 chapters, two unknown addresses) have `scrollWidth - clientWidth` of 0, no element overflows the page, code blocks scroll inside themselves, no image fails, and the console is clean.
- Real clicks on every sidebar link, every Next and every Previous link change the hash and the heading, mark the current chapter and expand its part.
- Body, muted, link and code text pass WCAG AA (4.5:1) in both schemes; the lowest pair is code comments at 5.19:1 in light.
- In a sandboxed frame the origin is `null`; links, Next, the outline, search with Enter and `/` work, the theme falls back to memory with a notice, and Copy opens a dialog because the clipboard is refused.
- The design gate (`cld:image-rich-experiences`) passes the contents page. It flags the chapter page for `imagery-starves-after-hero`: the part's marbled strip is the only image in a text-first reader, which is deliberate. Similarity to every registered site is below the 0.59 threshold (highest 0.527).
