import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export async function mockParityProblems(base) {
  const checks = [
    ['/', 'data-chapter-cards', 'landing chapter cards'],
    ['/', 'data-slot="kept"', 'landing progress count'],
    ['/tour', 'data-limit-interlude', 'track limit interlude'],
    ['/tour', 'data-tour-status', 'track level status'],
    ['/tour/01-say-something', 'data-level-nav', 'level navigation'],
    ['/tour/01-say-something', 'class="agent-panel"', 'level agent panel'],
    ['/first-program', 'class="lesson-head"', 'chapter summary header'],
    ['/first-program', 'data-related-levels', 'chapter links to related levels'],
    ['/tour/finale', 'data-finale-ritual', 'finale publishing checklist'],
    ['/tour/finale', 'data-module-check', 'finale module path checker'],
    ['/about', 'data-live-limits', 'live shared-bucket display'],
    ['/tour/03-types-say-no/race', 'data-race-replay', 'race replay'],
    ['/tour/03-types-say-no/race', 'data-race-share', 'race share'],
  ];
  const pages = new Map();
  for (const [path] of checks) if (!pages.has(path)) {
    const response = await fetch(new URL(path, base));
    pages.set(path, { status: response.status, body: await response.text() });
  }
  return checks.filter(([path, marker]) => pages.get(path).status !== 200 || !pages.get(path).body.includes(marker)).map(([path, , description]) => `${path}: missing ${description}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const base = process.argv[2];
  if (!base) throw new Error('usage: node ci/mock-parity.mjs BASE_URL');
  const problems = await mockParityProblems(base);
  if (problems.length) { console.error(problems.join('\n')); process.exitCode = 1; }
  else console.log('mock parity markup ok');
}
