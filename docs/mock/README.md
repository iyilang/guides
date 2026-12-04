# guides.iyi.dev mock: learn, and run anything

A clickable mock of one site where you learn iyi. There is no separate playground: every editor has a Scratch tab beside the lesson. `guides-mock.html` is the whole mock in one self-contained file: fonts, the mascot, styles, the script, all sixteen chapters and every recorded program are inlined. It makes no network requests and routes by hash (`#/tour/01-say-something`), so it also works inside a Relic's sandboxed frame.

try.iyi.dev is meant to redirect to the first page with Scratch open, keeping its fragment (`src=`, `in=`, `p=`), and its `/tour` paths to the same paths. The run API and the MCP server stay on their own host. iyi.dev's own nav should point its Playground link at the first page.

## What is on it

| Route | What it is |
|---|---|
| `#/` | The first page and the front door for "just let me run something": a program, Run and one line from the heart in the first viewport (learning spec A), with a Lesson tab and a Scratch tab. Below it: the story path, the chapters, the recorded programs (each opens in Scratch) and the same run with curl. Share links open here with Scratch active and the code loaded, not run. |
| `#/tour`, `#/tour/<nn>-<slug>`, `#/tour/finale`, `#/tour/03-types-say-no/race` | Keep the dots, the guided path: ten levels in five acts, the finale and the race page. A level is a split: the prompt, the goal and three guided steps that pass or fail in place on the left; the editor tabs (Your program, Solution once Show me opens it, Scratch), its output and the heart on the right. |
| `#/guides`, `#/guides/<slug>[/<heading>]` | The chapters, the deeper Learn pages. Each opens with a try-it cell (tabs: Try it, Scratch), and every iyi block that ran with 0.22.0, or fails on purpose, is a runnable cell in the prose. |
| `#/agents`, `#/track.json`, `#/about`, `#/problems[/<code>]` | For agents (API, MCP, llms.txt), the track as data, limits and privacy, and every error the API answers. |
| any route plus `.md` | Its Markdown twin. The first page's twin carries every recorded program with its source and output. |
| `#/play`, `#/examples/<slug>` | Not pages: old addresses that open the first page with Scratch, and the example in it. |

Scratch is the same editor component as every lesson's: one blank editor whose code stays with you across pages, with the recorded programs under "Try a different program", input, Format and Share, and the rate-limit, busy and error states. A Scratch run never counts toward a level. Run, Check, Explain and Show me are on every editor. Show me never replaces what you wrote: on a level it opens the recorded solution in a tab, in a chapter it shows what the program printed when it was recorded, and in Scratch it loads a recorded program. The heart reacts to a pass, a failure and an explanation with the story track's lines, using the one waving drawing, and stays out of Scratch.

Progress lives in this browser (`localStorage["iyi:try:progress"]`) and in links and files you choose to make: a progress link after the `#`, a downloadable `iyi-progress.json`, and an import that asks before it replaces code. A Relic frame refuses storage, so there progress lasts for the visit.

The masthead follows iyi.dev's, without a Playground entry, and marks Learn on the first page and every lesson. One sidebar holds the track with its dots, the chapters by part and the pages for agents and limits; `/` searches all of them and the recorded programs, which open in Scratch.

## The brand

The guide is iyi.dev's Learn section, so it wears iyi.dev's chrome and tokens: the same masthead, footer, buttons and code panels, dark by default with the site's light scheme behind the toggle, Mona Sans Variable for text and JetBrains Mono Variable for code (SIL OFL 1.1, `fonts/OFL-*.txt`). The heart mascot and the favicon are copied unchanged from the website repository (`brand/`, with `brand/NOTICE.md`), never redrawn.

## Layout

| Path | What it is |
|---|---|
| `content/*.md` | The chapters, with front matter for slug, part and summary. `{check}` marks a claim not yet run against iyi 0.22.0. |
| `src/content.mjs` | Everything the mock says beyond the chapters: the levels and the heart's lines, the try-it program for each chapter, examples, limits, problems, API and MCP tables, dev notes. |
| `src/` | The page shell, stylesheet, app script and the Relic click and submit handlers. |
| `programs/` | Every program the mock can run, by group: `tour` and `track` (levels), `front`, `ex`, `err`, `race`, `guides` (extracted from the chapters), `extra` (try-it programs written for chapters whose first block prints nothing) and `play` (Scratch's empty editor). |
| `records.json`, `ritual.json` | What iyi 0.22.0 printed for each program, and for the finale's publishing steps. |
| `build.mjs` | Builds `guides-mock.html` and `chapters.json`, and refuses a level whose starter is over fifteen lines or already passes, a heart line that breaks the voice rules, and a try-it program that does not run or prints nothing. |
| `shots/` | Screenshots of the build at `2a3333c`, before the greetings were in English, with that build's route sweep and design gate output. |

## Building and recording

```sh
bun install
bun extract-cells.mjs && bun record.mjs && bun record-ritual.mjs
bun build.mjs
```

Recording needs `./iyi` from the iyi 0.22.0 release, `iyi-0.22.0-darwin-arm64.tar.gz` checked against the release's `SHA256SUMS` (`e5bf385f86ad4eddf4515f3f55c3715ba71b47c08b7428f1c236dcb991e383de`). Every program is compiled and run the way the runner does it: `main.iyi` in a fresh directory, `iyi build --no-color -o prog`, then `./prog` with its input, a 10,000 ms wall clock and 65,536-byte caps.

To re-record selected programs, name them with `bun record.mjs --only ex/hello err/typo`. Their fixed and formatted variants are recorded again, and each updated recording carries its own timestamp. The other recordings stay unchanged.

Of the 26 iyi blocks in the chapters, 17 compile and run, 2 fail on purpose (`tooling-01`, `coming-from-crystal-01`) and are runnable because the failure is the lesson, and 7 are files of multi-file projects, so they stay plain code blocks.

## What the compiler disagrees with

Recording the chapters turned up three places where the existing docs or release disagree with 0.22.0:

- The README still shows `g.spawn(serial: true)`. 0.22.0 refuses `serial:` and asks for `g.spawn(unit: :same)`.
- Inside a project made with `iyi init hello`, the compiler's hint for a missing import suggests `import hello/app/greeter::{polite}`, which does not resolve; `import app/greeter::{polite}` does.
- On macOS, `iyi run --crystal` fails with the 0.22.0 darwin release archive: it carries 2,074 AppleDouble `._` files beside Crystal's sources, and the compiler reads one as source.

## Checks on this build

See `shots/sweep.json`: 46 routes, three of them with the Scratch tab open, at 1440x900 and 390x844, in dark and light, checked for page overflow, elements past the viewport, broken images, console errors and axe-core 4.10 (WCAG 2.1 A and AA, which includes colour contrast). The design gate (`cld:image-rich-experiences`) was run only to record it, since the brand is iyi.dev's by direction; its output is in `shots/gate-*.txt`.
