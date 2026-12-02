// Writes every ```iyi block in content/*.md to programs/guides/<chapter>-<k>.iyi,
// so record.mjs can run each one as main.iyi with iyi 0.22.0. A block that
// compiles and runs, or fails to compile with diagnostics, becomes a runnable
// cell in its chapter; anything else (a fragment, a file of a project) stays
// a plain code block. Run before record.mjs:
//   bun extract-cells.mjs && bun record.mjs
import { readdirSync, readFileSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";

const ROOT = import.meta.dir;
const OUT = join(ROOT, "programs/guides");
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
let n = 0;
for (const f of readdirSync(join(ROOT, "content")).filter((f) => f.endsWith(".md")).sort()) {
  const md = readFileSync(join(ROOT, "content", f), "utf8");
  const slug = /\nslug:\s*(\S+)/.exec(md)[1];
  let k = 0;
  for (const m of md.matchAll(/^```iyi\n([\s\S]*?)^```$/gm)) {
    k++;
    writeFileSync(join(OUT, `${slug}-${String(k).padStart(2, "0")}.iyi`), m[1]);
    n++;
  }
}
console.log(`wrote ${n} blocks to programs/guides`);
