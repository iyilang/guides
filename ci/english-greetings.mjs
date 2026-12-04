import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { TextDecoder } from 'node:util';
import assert from 'node:assert/strict';

const words = [
  [109, 101, 114, 104, 97, 98, 97],
  [100, 252, 110, 121, 97],
  [109, 101, 114, 104, 101, 98, 101],
  [109, 105, 121, 97, 118],
].map((chars) => String.fromCodePoint(...chars));
const paths = execFileSync('git', ['ls-files', '-c', '-o', '--exclude-standard', '-z'], { encoding: 'utf8' }).split('\0').filter(Boolean);
const decoder = new TextDecoder('utf-8', { fatal: true });
const matches = [];
for (const path of new Set(paths)) {
  let data;
  try { data = readFileSync(path); } catch (error) { if (error.code === 'ENOENT') continue; throw error; }
  if (data.includes(0)) continue;
  let text;
  try { text = decoder.decode(data).toLowerCase(); } catch { continue; }
  if (words.some((word) => text.includes(word))) matches.push(path);
}
assert.deepEqual(matches, [], 'A retired greeting remains in tracked or newly added text');
const examples = JSON.parse(readFileSync('track/examples.json', 'utf8'));
assert(examples.examples.some((example) => example.slug === 'hello' && example.title === 'Hello'), 'The Hello example is missing');
assert(!examples.examples.some((example) => words.includes(example.slug.toLowerCase())), 'A retired example slug remains');
console.log(`English greeting guard: ${paths.length} tracked and untracked paths checked; zero retired greetings`);
