// Records the finale's "on your machine" ritual (learning spec, section G)
// with the pinned iyi 0.22.0, in a scratch directory, and writes ritual.json.
//   bun record-ritual.mjs
// Everything stays local: git commits and tags in the scratch repository,
// nothing pushed, no network beyond what `iyi` itself does for these
// commands (none). The module path names an example owner, `someone`.
import { mkdtempSync, writeFileSync, rmSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

const ROOT = import.meta.dir;
const IYI = join(ROOT, "iyi/bin/iyi");
const scratch = mkdtempSync(join(tmpdir(), "iyi-ritual-"));
const dir = join(scratch, "noktali");
const env = { ...process.env, IYI_CACHE_DIR: join(scratch, "cache"), HOME: scratch, GIT_CONFIG_NOSYSTEM: "1",
  GIT_AUTHOR_NAME: "someone", GIT_AUTHOR_EMAIL: "someone@example.com", GIT_COMMITTER_NAME: "someone", GIT_COMMITTER_EMAIL: "someone@example.com",
  GIT_AUTHOR_DATE: "2026-12-01T12:00:00Z", GIT_COMMITTER_DATE: "2026-12-01T12:00:00Z" };
const dec = (b) => new TextDecoder().decode(b);
// The scratch path never reaches the record.
const clean = (s) => s.split(scratch).join("~");

async function sh(cmd, shown) {
  const p = Bun.spawn(cmd, { cwd: dir, env, stdout: "pipe", stderr: "pipe" });
  const [o, e] = await Promise.all([new Response(p.stdout).arrayBuffer(), new Response(p.stderr).arrayBuffer()]);
  const code = await p.exited;
  return { command: shown ?? cmd.map((a) => (a === IYI ? "iyi" : a)).join(" "), stdout: clean(dec(o)), stderr: clean(dec(e)), exit: code };
}
const write = (f, text) => { writeFileSync(join(dir, f), text); return { file: f, text }; };
const git = (...a) => sh(["git", ...a]);

const MODULE_NO_TYPE = `module noktali

# Upcases text the Turkish way: i becomes İ first, so the dots stay.
pub def upcase_tr(text : String)
  text.gsub('i', 'İ').upcase
end
`;
const MODULE_NO_IMPORT = MODULE_NO_TYPE.replace("pub def upcase_tr(text : String)", "pub def upcase_tr(text : String) : String");
const MODULE = MODULE_NO_IMPORT.replace("module noktali\n", "module noktali\n\nimport std/text::*\n");
const TEST = `import noktali::*

test "keeps the dots" do
  assert_eq "İYİ", upcase_tr("iyi")
end

test "leaves other letters to upcase" do
  assert_eq "MERHABA", upcase_tr("merhaba")
end
`;
const MODULE_V011 = MODULE + `
# Downcases text the Turkish way: I becomes ı first, so no dot appears.
pub def downcase_tr(text : String) : String
  text.gsub('I', 'ı').downcase
end
`;

const steps = [];
const step = (n, title, items) => steps.push({ n, title, items });
try {
  Bun.spawnSync(["mkdir", "-p", dir]);
  step(1, "Start a module named for where it will live", [await sh([IYI, "init", "github.com/someone/noktali"]), { file: "iyi.mod", text: readFileSync(join(dir, "iyi.mod"), "utf8") }]);
  step(2, "Write one exported function; the compiler wants its full type", [write("noktali.iyi", MODULE_NO_TYPE), await sh([IYI, "check", "--no-color", "noktali.iyi"])]);
  step(3, "Annotate it; gsub needs an import", [write("noktali.iyi", MODULE_NO_IMPORT), await sh([IYI, "check", "--no-color", "noktali.iyi"])]);
  step(4, "Import std/text and test it", [write("noktali.iyi", MODULE), write("noktali_test.iyi", TEST), await sh([IYI, "test"])]);
  step(5, "Read what you export", [await sh([IYI, "doc", "noktali.iyi"])]);
  await git("init", "-q", "-b", "main"); await git("add", "-A"); await git("commit", "-q", "-m", "noktali");
  step(6, "Ask what the first release is", [await sh([IYI, "mod", "release"])]);
  await git("tag", "v0.1.0");
  write("noktali.iyi", MODULE_V011); await git("commit", "-qam", "downcase_tr");
  step(7, "Add an export, and ask again", [{ file: "noktali.iyi", text: MODULE_V011 }, await sh([IYI, "mod", "release"]), await sh([IYI, "mod", "release", "v0.1.1"])]);
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
const version = (await Bun.$`${IYI} version`.text()).trim();
writeFileSync(join(ROOT, "ritual.json"), JSON.stringify({ compiler: version, recorded_at: new Date().toISOString(), host: `${process.platform}-${process.arch}`, steps }, null, 1) + "\n");
for (const s of steps) for (const it of s.items) if (it.command) console.log(`${s.n} $ ${it.command} -> exit ${it.exit}\n${(it.stdout + it.stderr).trim()}\n`);
