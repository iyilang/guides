# guides.iyi.dev mock

A clickable mock of the iyi guides, for review before the real site is built. `guides-mock.html` is the whole mock in one self-contained file: fonts, the mascot, styles, scripts and all 16 chapters are inlined, it makes no network requests, and its routes are hash routes (`#/guides/<slug>`), so it also works inside a Relic's sandboxed frame.

## The brand

The guides are iyi.dev's Learn section, so the mock wears iyi.dev's chrome and tokens rather than a look of its own: the same masthead and nav with Learn current, the same footer, dark by default with iyi.dev's light scheme behind the toggle (stored under the same `iyi-theme` key), and the same buttons, chips, code panels and syntax colours. The values were read from the website repo (`src/styles/`, the header and footer components) and from the live site; the tokens are in `src/style.css` with a note where each came from.

Type is what iyi.dev vendors: Mona Sans Variable, with its width axis, for headings and text, and JetBrains Mono Variable for code and small labels. Both are under the SIL Open Font License 1.1 (`fonts/OFL-*.txt`).

The heart mascot and the favicon are copied unchanged from the website repo (`brand/`, with `brand/NOTICE.md`). The mascot is the one illustration: it waves beside the contents and the 404 page, and a small one marks the eyebrow of each chapter, as on iyi.dev.

The reader follows Elixir's guides: a sidebar tree grouped by part, an outline of the chapter that follows the scroll, Previous and Next at the foot of each chapter, Copy on every code block, instant search with `/` to focus, a chapters drawer and folded site menu at phone width, and a 404 that suggests chapters sharing a word with the address.

## Layout

| Path | What it is |
|---|---|
| `content/*.md` | The chapters, with front matter for slug, part and summary. `{check}` marks a claim not yet run against iyi 0.22.0. |
| `src/` | The page shell, stylesheet, app script and the Relic click and submit handlers. |
| `brand/` | The mascot and favicon from iyi.dev, and their notice. |
| `fonts/` | The woff2 subsets that are inlined, with their licences. |
| `build.mjs` | Builds `guides-mock.html` and `chapters.json`. |
| `shots/` | Screenshots and design-gate measurements of this build. |

## Building

```sh
bun install
bun build.mjs
```

## Content and what is not verified

The chapters adapt the iyi README, INSTALL.md, SPEC.md, the website's tour samples and the db and sqlite package READMEs. Every example shown as run was run against the iyi 0.22.0 release on macOS arm64, and the outputs are what it printed. Claims that were not run carry a visible "check 0.22" marker: the Windows installer, building from source, `gh attestation`, editor setups, `iyi mod tidy`, `mod reach`, `mod release`, `iyi bind`, `iyi migrate`, `--static` on Linux, WebAssembly, cancellation, and the README's benchmark figures.

Running the compiler turned up three places where the existing docs or release disagree with 0.22.0:

- The README still shows `g.spawn(serial: true)`. 0.22.0 refuses `serial:` and asks for `g.spawn(unit: :same)`.
- Inside a project made with `iyi init hello`, the compiler's hint for a missing import suggests `import hello/app/greeter::{polite}`, which does not resolve; `import app/greeter::{polite}` does.
- On macOS, `iyi run --crystal` fails with the 0.22.0 darwin release archive: it carries 2,074 AppleDouble `._` files beside Crystal's sources, and the compiler reads one as source.

## Checks on this build

- At 1440x900 and 390x844, in dark and light, all 19 routes (contents, 16 chapters, a section anchor, an unknown address) have `scrollWidth - clientWidth` of 0, no element overflows the page, no image fails, and the console is clean.
- axe-core 4.14 (WCAG 2 A and AA) reports no violations on any of those 76 loads. The lowest passing contrast is 4.54:1, white on iyi.dev's dark-scheme red in the primary button, which is iyi.dev's own pairing.
- Real clicks on every Next and Previous link, and on every chapter in the sidebar tree, change the hash and the heading and mark the current chapter. Search with `/` and Enter opens the first hit, the outline marks the section in view, and the scheme toggle stores its choice.
- The design gate (`cld:image-rich-experiences`) was run only to record it, since the brand is iyi.dev's by direction: the chapter page passes; the contents page fails `imagery-starves-after-hero` (the mascot is the only image). Similarity to every registered site is below the 0.59 threshold (highest 0.560, han.guru).
