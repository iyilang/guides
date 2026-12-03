// A code comment is not a chapter heading. Run the real model loader on both.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const root = await mkdtemp(path.join(tmpdir(), 'guides-fence-'));
const repo = process.cwd();
try {
  const info = spawnSync('iyi', ['env'], { cwd: repo, encoding: 'utf8', timeout: 5000 });
  assert.equal(info.status, 0, `iyi env failed: ${info.stderr}`);
  const compilerPath = info.stdout.match(/^IYI_PATH=(.*)$/m)?.[1];
  assert(compilerPath, 'iyi env did not report IYI_PATH');
  await mkdir(path.join(root, 'guides', 'sample'), { recursive: true });
  await writeFile(path.join(root, 'guides', 'groups.yml'), '- dir: sample\n  title: Sample\n');
  const chapter = path.join(root, 'guides', 'sample', '01-sample.md');
  const probe = path.join(root, 'probe.iyi');
  await writeFile(probe, 'module model_probe\nimport src/model::{load}\nload(ENV.fetch("MODEL_FIXTURE_ROOT", ""))\nputs "loaded"\n');
  const header = '---\ntitle: Sample\norder: 1\nsummary: A sample.\n---\n\n';
  const run = () => {
    const result = spawnSync('iyi', ['run', probe], {
      cwd: repo, encoding: 'utf8', timeout: 30000,
      env: { ...process.env, IYI_PATH: `${repo}${path.delimiter}${compilerPath}`, MODEL_FIXTURE_ROOT: root },
    });
    assert(!result.error, String(result.error));
    return result;
  };
  await writeFile(chapter, header + '## Example\n\n```text\n# a comment\n~~~\n# still a comment\n```\n\n~~~sh\n# another comment\n```\n# still a comment\n~~~\n');
  const fenced = run();
  assert.equal(fenced.status, 0, `fenced comments were rejected: ${fenced.stderr}`);
  assert.equal(fenced.stdout.trim(), 'loaded');
  await writeFile(chapter, header + '## Example\n\n# A second page title\n');
  const heading = run();
  assert.notEqual(heading.status, 0, 'an actual h1 was accepted');
  assert.match(heading.stderr, /a body starts at ##/, 'the h1 failed for another reason');
  console.log('chapter model fence ok: comments accepted, actual h1 refused');
} finally {
  await rm(root, { recursive: true, force: true });
}
