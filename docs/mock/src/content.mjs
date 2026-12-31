// Everything the mock says beyond the chapters, in one place. Numbers,
// endpoints, error codes and tool schemas come from the spec's contracts
// (C-A, C-E, C-M, C-T, C-L, C-U) and sections 3.3 to 3.5; program text and
// output come from records.json, which record.mjs wrote by running iyi 0.22.0.

// One site: the guide, which teaches and plays. Its pages and their Markdown
// twins live at SITE; the run API and MCP stay where they are, at API.
// try.iyi.dev redirects to the first page, with Scratch open.
export const SITE = "https://iyi-guides.web.app";
export const BASE = "https://iyi-try.web.app";
export const GUIDES = SITE;
export const SPEC_URL = "https://github.com/iyilang/iyi/blob/v0.22.0/SPEC.md";

// Blocks in a chapter that fail to compile on purpose, because the failure is
// the lesson. Every other block becomes a runnable cell only when it runs.
export const CELL_FAILS_OK = ["guides/tooling-01", "guides/coming-from-crystal-01"];

// The try-it cell each chapter opens with in its editor. Where a chapter's
// own blocks are fragments of a project, a small program of its subject is
// written for it (programs/extra) or an example stands in.
export const TRYIT = {
  introduction: "ex/hello", installing: "ex/hello", "first-program": "guides/first-program-01", tooling: "guides/tooling-01",
  "values-and-types": "guides/values-and-types-01", "modules-and-imports": "extra/modules-and-imports", "traits-and-impls": "guides/traits-and-impls-01",
  "errors-are-values": "ex/errors", "macros-and-hooks": "ex/hello", "tasks-and-groups": "guides/tasks-and-groups-01", channels: "guides/channels-01",
  dependencies: "extra/dependencies", "using-a-database": "ex/errors", "writing-tests": "extra/writing-tests",
  "testing-concurrent-code": "guides/testing-concurrent-code-01", "coming-from-crystal": "guides/coming-from-crystal-01", "targets-and-linking": "extra/targets",
};

// The keywords that are iyi's and not Crystal's, which the editor marks the
// way iyi.dev's listings do. The real editor gets token classes from the
// compiler's lexer (POST /api/v1/highlight); this list only feeds the mock's
// stand-in tokenizer.
export const RULE_WORDS = ["module", "import", "using", "pub", "trait", "impl", "forall", "derive", "type", "abstract"];

// The guides' table of contents as iyilang/guides@148349f docs/mock/chapters.json
// lists it. A level links its chapter only when the slug is here (spec B.6).
export const CHAPTERS = {
  "first-program": "Your first program",
  "tooling": "Tooling at a glance",
  "values-and-types": "Values and types",
  "modules-and-imports": "Modules and imports",
  "traits-and-impls": "Traits and impls",
  "errors-are-values": "Errors are values",
  "tasks-and-groups": "Tasks and groups",
  "channels": "Channels",
  "dependencies": "Dependencies with iyi get",
  "writing-tests": "Writing tests",
};

// iyi.dev/learn lessons by the rule they teach, read from the live
// https://iyi.dev/learn/ index on 2026-12-01.
export const LEARN = {
  "R-2": { slug: "written-types", title: "What a module writes down" },
  "R-3": { slug: "traits-and-impl", title: "Traits, and the end of open classes" },
  "III.1": { slug: "errors-are-values", title: "Errors you cannot ignore" },
  "III.4": { slug: "every-core", title: "Parallelism in iyi: every core, and what may cross" },
};

export const GROUPS = [
  { id: "programs", title: "Programs", line: "Each one runs. Change something and run it again." },
  { id: "mistakes", title: "Mistakes to read", line: "Each one fails to compile. Press Explain." },
  { id: "limits", title: "Limits to meet", line: "Each one runs into a limit on purpose." },
];

export const EXAMPLES = [
  { slug: "hello", group: "programs", program: "ex/hello", title: "Hello", line: "Interpolation, and the size of a string." },
  { slug: "fizzbuzz", group: "programs", program: "ex/fizzbuzz", title: "FizzBuzz", line: "A range, a loop and three conditions." },
  { slug: "word-count", group: "programs", program: "ex/words", title: "Word count", line: "A dictionary, a sort by key, the top three." },
  { slug: "shapes", group: "programs", program: "ex/shapes", title: "Shapes", line: "Two structs behind one trait.", from: "share/iyi/samples/shapes.iyi" },
  { slug: "errors-are-values", group: "programs", program: "ex/errors", title: "Errors are values", line: "A union return type that case has to handle." },
  { slug: "workers", group: "programs", program: "ex/workers", title: "A pool of workers", line: "Three tasks, two channels, one group.", from: "share/iyi/samples/workers.iyi" },
  { slug: "reading-input", group: "programs", program: "ex/stdin", title: "Reading input", line: "Lines from the input box until it runs out." },
  { slug: "untidy", group: "programs", program: "ex/untidy", title: "Untidy", line: "Press Format: the compiler's own formatter tidies it." },
  { slug: "a-typo", group: "mistakes", program: "err/typo", title: "A typo", line: "The compiler suggests the fix." },
  { slug: "wrong-type", group: "mistakes", program: "err/mismatch", title: "Wrong type", line: "A String where an Int32 belongs." },
  { slug: "a-missing-case", group: "mistakes", program: "err/nocase", title: "A missing case", line: "An enum member nobody handled." },
  { slug: "unsafe-without-a-reason", group: "mistakes", program: "err/unsafe", title: "Unsafe without a reason", line: "Calling C needs a stated reason." },
  { slug: "never-stops", group: "limits", program: "err/forever", title: "Never stops", line: "The 10 second wall clock ends it." },
  { slug: "too-much-output", group: "limits", program: "err/flood", title: "Too much output", line: "Output stops at 65,536 bytes." },
];

// The story track, "Keep the dots" (learning spec, section B). Each level is
// one concept, one starter, one goal and one real compiler behaviour; the
// starter, the solution and every output are recordings in records.json.
// Heart lines are the spec's proposals (B.3); slots in braces are filled
// from the run response, never typed by hand.
export const ACTS = [
  { id: "I", title: "Hello", card: "A program prints, and when it cannot compile, the compiler says what it wanted.", chapter: "first-program", learn: null },
  { id: "II", title: "Types say no", card: "Types and traits are promises, and the compiler checks every one before anything runs.", chapter: "values-and-types", learn: "R-3" },
  { id: "III", title: "Every case", card: "Every answer a value can hold is in its type, nil and errors included, and case has to handle each one.", chapter: "errors-are-values", learn: "III.1" },
  { id: "IV", title: "Two at once", card: "Tasks run inside a group, and the group answers only when every task it started has.", chapter: "tasks-and-groups", learn: "III.4" },
  { id: "V", title: "Written down", card: "What a module shows the next reader is written above it: why it is unsafe, and what its exports return.", chapter: "modules-and-imports", learn: "R-2" },
];

export const LEVELS = [
  { slug: "say-something", act: "I", title: "Say something", start: "tour/01.start", solve: "tour/01.solve", chapter: "first-program", learn: null,
    prompt: "Every program here starts by saying something. Make this one print the goal.",
    hint: "The text between the quotes is what puts prints.",
    heart: { open: "Make it print the goal.", wrong: "It ran. Line {n} printed {got_line}, and the goal wants {expected_line}.", pass: "In Turkish, iyi means good." } },
  { slug: "a-typo", act: "I", title: "A typo", start: "err/typo", solve: "err/typo.fixed", chapter: "tooling", learn: null,
    prompt: "This one has a typo the compiler can name. Run it, read the error, then make it greet all three.",
    hint: "Press Explain: the compiler's suggested edit is one click away.",
    heart: { open: "This one does not compile yet. Run it and read what the compiler says.", compile: "Stopped at line {line}. The compiler also wrote the fix: Apply the fix, then Run.", pass: "When the compiler knows the name you meant, it says so. On your machine, iyi fix applies it." } },
  { slug: "types-say-no", act: "II", title: "Types say no", start: "tour/05.start", solve: "tour/05.solve", chapter: "values-and-types", learn: null,
    prompt: "double takes an Int32. Read what the compiler says it was given, then make the program print the goal.",
    hint: "\"21\" in quotes is a String. Without the quotes it is a number.",
    heart: { open: "double wants a number. Look at what it gets.", compile: "Line {line}: quotes make text, and text is not a number.", pass: "Checked before anything ran, so a wrong type never reaches the people using your program." } },
  { slug: "keep-the-promise", act: "II", title: "Keep the promise", start: "tour/06.start", solve: "tour/06.solve", chapter: "traits-and-impls", learn: "R-3",
    prompt: "impl Greet for Cat promises a greet method and does not have one. Write it so the cat answers the goal.",
    hint: "Inside impl Greet for Cat, write def greet : String and return the goal.",
    heart: { open: "Cat signed up for Greet. Make it keep the promise.", compile: "A trait lists what you owe, and the compiler counts.", pass: "Cat keeps the promise in its trait." } },
  { slug: "every-case", act: "III", title: "Every case", start: "tour/07.start", solve: "tour/07.solve", chapter: "errors-are-values", learn: "III.1",
    prompt: "next_light forgets one colour. Handle Light::Amber so the program prints the goal.",
    hint: "Add a branch: in Light::Amber then Light::Red.",
    heart: { open: "A traffic light has three colours. Count the branches.", compile: "The first line it printed is where the call came from. The last one is the error.", pass: "Add a colour to Light and this case stops compiling until you handle it." } },
  { slug: "nil-is-a-value", act: "III", title: "Nil is a value", start: "track/l8b.start", solve: "track/nil.solve", chapter: "values-and-types#nil-is-a-value", learn: null,
    prompt: "to_i? answers nil for text that is not a number. Use the number only when there is one, so the program prints the goal.",
    hint: "The error names the way out: if value = parse(\"12\"), then use value.",
    heart: { open: "to_i? answers nil for text that is not a number. Use the number safely.", compile: "Read the sentence after the error too: it names two ways out.", pass: "nil is in the type, so it cannot surprise you while the program runs." } },
  { slug: "errors-are-values", act: "III", title: "Errors are values", start: "track/l8.start", solve: "track/l8.solve", chapter: "errors-are-values", learn: "III.1",
    prompt: "parse answers a number or a NotANumber. Total the orders, and report the one that is not a number.",
    hint: "Give case a branch for NotANumber. The text it could not read is it.text.",
    heart: { open: "parse can answer an error. Total the orders and report the bad one.", compile: "An error is one of the answers, so case has to handle it.", pass: "No exceptions to catch: the error is a value, and case made you look at it." } },
  { slug: "two-at-once", act: "IV", title: "Two at once", start: "tour/09.start", solve: "tour/09.solve", chapter: "tasks-and-groups", learn: "III.4",
    prompt: "both promises a pair. Spawn a second task that answers 2 ** 10 so the program prints the goal.",
    hint: "Inside the group, b = g.spawn { 2 ** 10 }.",
    heart: { open: "both promises two numbers. Start the second task.", compile: "The return type says two, and the group answered one.", pass: "The group waited for both tasks. Nothing outlives the group that started it." } },
  { slug: "say-why", act: "V", title: "Say why", start: "err/unsafe", solve: "err/unsafe.fixed", chapter: null, learn: null,
    prompt: "This program calls C, which the compiler cannot check. Write down why, above it, so the program prints the goal.",
    hint: "Press Explain: the compiler drafts the @[Unsafe(...)] line for you.",
    heart: { open: "This program calls C. iyi allows it, with a reason written above it.", compile: "The compiler drafted the reason for you. Apply the fix, then Run.", pass: "The reason sits above the code now, where the next reader looks first." } },
  { slug: "written-down", act: "V", title: "Written down", start: "track/r2m.start", solve: "track/r2m.solve", chapter: "modules-and-imports", learn: "R-2",
    prompt: "total is exported, so other modules call it from its signature alone. Write down what it returns.",
    hint: "Annotate the return type: pub def total(prices : Array(Int32)) : Int32.",
    heart: { open: "total is exported. Make its signature complete.", compile: "Callers read the signature, not the body.", pass: "A module compiles against what its imports declare. Yours now declares everything." } },
];

// Every level shares these (B.3, generic lines).
export const HEART_GENERIC = {
  timeout: "It used the {wall_s} seconds a run gets, and the sandbox stopped it.",
  truncated: "It printed past {output_kib} KiB, so the sandbox stopped keeping output.",
  busy: "The sandbox is busy. This is what it printed when we recorded it.",
  rate: "That is every run in hand. One more comes back every {refill_s} seconds.",
  explainSpec: "Here is the rule it cites, from the SPEC that shipped with iyi {version}.",
  explainChapter: "This message carries no SPEC section. The chapter {chapter} goes further.",
  explainNone: "The message is the whole explanation the compiler gives for this one.",
  compile: "Stopped at line {line}. Read what the compiler says.",
  wrong: "It ran. Line {n} printed {got_line}, and the goal wants {expected_line}.",
  notRecorded: "This mock has no recording for that program, so it shows the request instead.",
};

// A chapter's try-it cell gets the heart too (spec B.2's voice rules apply):
// one set of lines for a program that runs, one for one that fails on purpose.
export const CHAPTER_HEART = {
  runs: { open: "This is the chapter's first program, and it runs for real. Press Run, then change a line.", ran: "That is what iyi {version} printed for it. Change something and run it again." },
  fails: { open: "This one fails on purpose. Run it and read what the compiler says.", compile: "That failure is the lesson. The compiler names the rule in its message." },
};

// The front door (section A), as the heart says it.
export const FRONT = {
  open: "Press Run. This compiles for real.",
  first: "That was iyi {version}, in a sandbox. Change world to your name and run it again.",
  second: "Ten levels from here, one dot each.",
};

export const FINALE = {
  start: "track/dots.start", solve: "track/dots.solve",
  prompt: "upcase is ASCII only by design, so it turns iyi into IYI and drops both dots. Make the second line keep them.",
  hint: "The compiler names two modules that add gsub. Import the one whose gsub takes two strings: import std/text::*.",
  heart: { open: "My name has two dots, and upcase drops them.", compile: "Stopped at line {line}. The compiler names the import it needs.", pass: "Keep the dots, then publish it." },
};

// The race on level 3 (section F): attempts written for this mock to show a
// race's shape, each one recorded with iyi 0.22.0. Not a live agent.
export const RACE = { level: "types-say-no", by: "scripted for the mock", steps: ["tour/05.start", "race/agent-2", "race/agent-3"] };

// What the mock itself does not settle, listed in the mock's Dev notes.
export const DEV_NOTES = [
  { tag: "pose needed", text: "Pointing, at Run or a line: the front door bubble and every level's open line. The waving pose stands in." },
  { tag: "pose needed", text: "Reading, the error card: the compile-failure line beside The compiler says. The waving pose stands in." },
  { tag: "pose needed", text: "Thinking, Explain: the heart beside an explanation. The waving pose stands in." },
  { tag: "pose needed", text: "Holding a dot, a pass: the pass line and the act cards. The waving pose stands in." },
  { tag: "pose needed", text: "Resting, busy or budget spent: the recorded-fallback line. The waving pose stands in." },
  { tag: "needs Serdar", text: "Any new pose, and using the heart as a story character, needs Serdar's consent (spec S1). Until then only the existing waving asset appears, and only in the coach panel, the track map and the act cards." },
  { tag: "copy", text: "Every heart line is the spec's proposal (B.3, D10). Jason judges the voice here." },
  { tag: "recorded", text: "The front door has recordings for the names Ada, Ayşe, Jason and Serdar. Any other name shows the request the real page would send." },
  { tag: "recorded", text: "The race's agent lane is three attempts written for the mock, each run with iyi 0.22.0. It is not a live agent." },
  { tag: "storage", text: "Inside a Relic frame the browser refuses localStorage and downloads, so progress lasts for the visit and Download shows the file to copy. Opened from disk, the same code saves to iyi:try:progress." },
  { tag: "gap for guides", text: "No chapter teaches III.13 yet, so level 9 links none; no chapter teaches enums and case over an enum; there is no Publishing a module chapter." },
  { tag: "redirect", text: "try.iyi.dev is meant to redirect to this site's first page with Scratch open, the fragment kept (src, in, p), and its /tour paths to the same paths. The old #/play and #/examples/<slug> addresses do the same here. The redirect itself is not built." },
  { tag: "iyi.dev nav", text: "There is no Playground in this site's masthead. iyi.dev's own nav should point its Playground link at this site's first page, where Scratch is one tab away; that change is in iyilang/website, not here." },
  { tag: "show me", text: "Show me is on every editor from the first visit, as Jason asked. Spec B.4 unlocked the solution only after four failed runs; the spec needs that line changed." },
  { tag: "try-it", text: "Three chapters open on a block that prints nothing, so their try-it cells run an example or a short program written for them (programs/extra), recorded like the rest." },
];

// C-E, with the plain-language reading each problem page gives.
export const PROBLEMS = [
  { code: "invalid-request", status: 400, title: "The request was not understood", meaning: "The body was not JSON, had no source, or a field had the wrong type.", fix: "Send a JSON object with a source string." },
  { code: "source-too-large", status: 413, title: "The program is too large", meaning: "source is over 65,536 bytes.", fix: "Send a shorter program." },
  { code: "stdin-too-large", status: 413, title: "The input is too large", meaning: "stdin is over 65,536 bytes.", fix: "Send less input." },
  { code: "unsupported-media-type", status: 415, title: "Only JSON is accepted", meaning: "The request was not sent as application/json. A form on another site cannot send JSON without asking first, and we never answer that question, which is how the API refuses drive-by runs.", fix: "Send Content-Type: application/json." },
  { code: "unsupported-version", status: 422, title: "That version is not here", meaning: "version names a compiler /api/v1/versions does not list.", fix: "Leave version out, or use 0.22.0." },
  { code: "rate-limited", status: 429, title: "Too many runs from you", meaning: "Your ten runs in hand are used up. One comes back every 6 seconds.", fix: "Wait the Retry-After seconds, then send it again." },
  { code: "concurrent-run", status: 429, title: "One run at a time", meaning: "A run of yours is still going. Each visitor gets one in flight.", fix: "Wait for the first answer." },
  { code: "busy", status: 503, title: "Busy", meaning: "Two runs are going and eight are waiting, for everyone. A run waits at most 8 seconds for a place.", fix: "Try again after Retry-After." },
  { code: "daily-budget-exhausted", status: 503, title: "Budget spent", meaning: "Today's runner time is used up for everyone. It resets at midnight UTC.", fix: "Reading pages, examples and recorded output still works. Runs come back after Retry-After." },
  { code: "runner-unavailable", status: 503, title: "The runner is not reachable", meaning: "The front could not reach the runner. Nothing ran.", fix: "Try again later. Recorded output still works." },
  { code: "runner-failed", status: 502, title: "The runner failed", meaning: "The runner took the program and then failed or dropped the connection. The program may have partly run.", fix: "Try again. We never retry for you." },
  { code: "runner-timeout", status: 504, title: "No answer in 25 seconds", meaning: "The front waited 25 seconds for the runner and stopped waiting.", fix: "Try again later." },
  { code: "not-found", status: 404, title: "Not found", meaning: "There is nothing at that path.", fix: "Start from /api/v1." },
  { code: "method-not-allowed", status: 405, title: "Method not allowed", meaning: "That path does not answer that method.", fix: "Check /openapi.json." },
  { code: "internal", status: 500, title: "Internal error", meaning: "Something in the front failed.", fix: "Try again." },
];

// What the mock's "Simulate" control can make the next Run answer.
export const SIMULATE = [
  { id: "", label: "Answer normally" },
  { id: "rate-limited", label: "429 rate-limited", retry: 6 },
  { id: "concurrent-run", label: "429 concurrent-run", retry: 1 },
  { id: "busy", label: "503 busy", retry: 8 },
  { id: "daily-budget-exhausted", label: "503 daily-budget-exhausted", retry: "midnight" },
  { id: "runner-unavailable", label: "503 runner-unavailable", retry: 30 },
  { id: "runner-failed", label: "502 runner-failed" },
];

export const API = [
  ["GET", "/api/v1", "Index: links to every endpoint, OpenAPI, MCP and the limits."],
  ["GET", "/api/v1/versions", "The compilers you can ask for. Today one: 0.22.0."],
  ["GET", "/api/v1/limits", "Every limit, your bucket right now, and the address we derived for you."],
  ["GET", "/api/v1/examples", "The gallery, with recorded output."],
  ["GET", "/api/v1/examples/{slug}", "One example."],
  ["POST", "/api/v1/run", "Compile and run."],
  ["POST", "/api/v1/check", "Diagnostics only."],
  ["POST", "/api/v1/format", "iyi tool format, on your source."],
  ["POST", "/api/v1/explain", "Check, then each diagnostic with its SPEC section, the suggested edit and the fixed source."],
  ["POST", "/api/v1/highlight", "Token HTML from the compiler's own lexer."],
  ["GET", "/api/v1/runs/{id}", "A cached result."],
];

export const MCP_TOOLS = [
  { name: "list_guides", input: "{}", output: "{chapters: [{slug, title, part, order, summary, url, markdown_url, spec}]}", note: "Read-only." },
  { name: "read_guide", input: "{slug, section?}", output: "{slug, title, url, markdown}", note: "Read-only. The Markdown also comes back as text." },
  { name: "search_guides", input: "{query, limit?}", output: "{results: [{slug, title, heading, url, snippet}]}", note: "Same ranking as the guides' search page." },
  { name: "run_snippet", input: "{source, stdin?, version?, mode?, expect?}", output: "The run response, as POST /api/v1/run answers it.", note: "stdout is untrusted program output." },
  { name: "explain_error", input: "{source, version?}", output: "{clean, diagnostics}", note: "Deterministic. No language model is involved." },
  { name: "list_levels", input: "{}", output: "/track.json: acts, levels, goals, starters, chapters", note: "Read-only." },
  { name: "read_level", input: "{id}", output: "{id, title, url, markdown}", note: "Read-only. The level's Markdown twin." },
  { name: "share_link", input: "{source, stdin?, path?, steps?}", output: "{url, length, over}", note: "A pure function. With steps, it writes a race link." },
];

export const LIMITS = {
  wall_ms: 10000,
  output_bytes: 65536,
  source_bytes: 65536,
  bucket: 10,
  refill_s: 6,
  highlight_per_min: 120,
  slots: 2,
  queue: 8,
  queue_wait_s: 8,
  daily_seconds: 36000,
  cache_h: 24,
  share_chars: 8192,
};

// The /about page: plain words in the column, the exact figures in the margin.
export const ABOUT = [
  { id: "where", h: "Where your program runs",
    p: ["Every run happens on our server, in a sandbox, even a one-line program. Your browser sends the program, the server compiles it with iyi 0.22.0 for Linux and runs it, and the output comes back as text.",
      "Nothing runs until someone presses Run. A shared link loads the code into the editor and stops there."],
    notes: [["Compiler", "iyi 0.22.0, x86_64-linux-gnu"], ["Runs", "one at a time per sandbox, then every process of the run is killed"]] },
  { id: "sandbox", h: "What a program can do there",
    p: ["It can compute, print, and read the input box. It cannot reach the network: no connections, no name lookups, no cloud metadata. It cannot see the server's files, environment or credentials, because the sandbox holds none. It writes only into its own scratch directory, which is wiped before the next visitor.",
      "Code that runs while compiling (iyi's macros) is held to the same walls as the program itself."],
    notes: [["Network", "denied, DNS included"], ["Writable", "its own scratch directory only"], ["Credentials", "none to find"]] },
  { id: "per-run", h: "How much one run gets",
    p: ["Ten seconds of wall clock for compiling and running together. Past that the program is stopped and you see what it printed before. Output stops at 64 KiB for each of stdout and stderr; the page says when it was cut.",
      "A program and its input can each be up to 64 KiB."],
    notes: [["Wall clock", "10,000 ms"], ["stdout, stderr", "65,536 bytes each"], ["Source, input", "65,536 bytes each"], ["Processes", "256"], ["Files written", "64 MiB each"], ["Scratch", "512 MiB"]] },
  { id: "per-visitor", h: "How much each visitor gets",
    p: ["You have ten runs in hand. Run, Check, Format and Explain each take one, and one comes back every six seconds, so steady typing and running never notices. One of yours runs at a time.",
      "Reading pages, examples and recorded output is never limited. Neither is anything an agent fetches with GET."],
    notes: [["Runs in hand", "10"], ["Back", "one every 6 s"], ["In flight", "one per visitor"], ["Highlighting", "120 a minute, separately"]] },
  { id: "everyone", h: "How much everyone gets",
    p: ["Two programs run at once across the whole site, and eight more can wait up to eight seconds for a place. When that is full the page says Busy and when to try again.",
      "Each day has a budget of runner time, 36,000 seconds across everyone. When it is spent the page says Budget spent, recorded output keeps working, and runs come back at midnight UTC. The budget is what keeps the bill bounded; it is one setting, and it is public here."],
    notes: [["At once", "2"], ["Waiting", "8, for at most 8 s"], ["Daily budget", "36,000 runner-seconds, reset at 00:00 UTC"]] },
  { id: "fairness", h: "Fairness, without CAPTCHAs",
    p: ["There are no accounts, no keys and no CAPTCHA, for people or for agents. Limits are counted per address: the one our hosting reports for you, with IPv6 counted by its /64. That address lives only in memory and is never written to a log. GET /api/v1/limits shows you the address we derived and where it came from.",
      "Addresses that abuse the site can be blocked. The list changes only through a reviewed change to our infrastructure."],
    notes: [["Accounts", "none"], ["Address", "kept in memory, never logged"], ["Check it", "GET /api/v1/limits"]] },
  { id: "kept", h: "What we keep",
    p: ["We never log your program or its input. Logs carry a short hash, sizes, the mode, how it ended and how long it took.",
      "Results are kept in memory for 24 hours, so the same program with the same input answers the same and says it was cached, with the time it ran. Ask for a fresh run and it runs again. Programs that read the clock or random numbers return the cached answer inside that window.",
      "Your progress lives in this browser and in the files and links you choose to make. None of it is sent to us: a progress link keeps its code after the #, which browsers never send, and this site does not upload its storage. When you press Run, your program goes to the sandbox like any run, as described above. Clearing this site's data clears your progress."],
    notes: [["Logged", "hash prefix, sizes, mode, phase, exit, durations"], ["Never logged", "source, input, your address"], ["Cache", "24 h, in memory"], ["Your progress", "this browser, under iyi:try:progress"], ["Accounts", "none"]] },
];
