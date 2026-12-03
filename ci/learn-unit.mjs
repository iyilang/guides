import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const learn = require('../assets/learn.js');
const {
  base64url, unbase64url, encodePayload, decodePayload, encodeProgress,
  decodeProgress, cleanProgress, validateImport, classifyOutcome, successfulRun, firstDifference,
  byteColumnOffset, validateRaceLog, raceOutcome,
} = learn;
const utf8 = (s) => new TextEncoder().encode(s);
const compressed = (s) => new Uint8Array(deflateRawSync(utf8(s)));
const id = (letter = 'a') => 'r_' + letter.repeat(26);
const ids = ['01-first', '02-next', '03-last'];

await test('base64url rejects invalid, padded and noncanonical encodings', () => {
  assert.deepEqual([...unbase64url(base64url(Uint8Array.of(0, 255, 42)))], [0, 255, 42]);
  for (const bad of ['A', 'AA=', 'a+b', 'a/b', 'a b', 'AB']) assert.throws(() => unbase64url(bad));
});

await test('shared text round trips and accepts both legacy codecs', async () => {
  const source = 'puts "İyi 🌻"\n';
  const encoded = await encodePayload(source);
  assert.deepEqual(await decodePayload(encoded), { text: source });
  assert.deepEqual(await decodePayload(base64url(Uint8Array.from([0, ...utf8(source)]))), { text: source });
  assert.deepEqual(await decodePayload(base64url(Uint8Array.from([1, ...compressed(source)]))), { text: source });
  assert.match((await decodePayload(base64url(Uint8Array.of(2, 1)))).why, /unknown codec/);
});

await test('shared text refuses oversized, invalid UTF-8 and decompression bombs', async () => {
  assert.match((await decodePayload('v1.' + 'a'.repeat(8190))).why, /too long/);
  assert.match((await decodePayload('v1.A')).why, /invalid format/);
  assert.match((await decodePayload(base64url(Uint8Array.of(0, 0xff)))).why, /UTF-8/);
  assert.match((await decodePayload('v1.' + base64url(compressed('x'.repeat(65537))))).why, /65,536 bytes/);
  assert.match((await decodePayload(base64url(Uint8Array.from([1, ...compressed('x'.repeat(65537))])))).why, /65,536 bytes/);
  await assert.rejects(() => encodePayload('é'.repeat(32769)), RangeError);
  assert.match((await decodePayload(base64url(Uint8Array.of(0, 65)), 'input')).why, /invalid format/);
});

await test('progress bits round trip and reject different or damaged level order', () => {
  const p = { levels: { '01-first': { passed: true }, '03-last': { passed: true } } };
  const encoded = encodeProgress(p, ids, 1);
  assert.deepEqual(decodeProgress(encoded, ids, 1), { levels: ['01-first', '03-last'] });
  assert.match(decodeProgress(encoded, ids, 2).why, /different level order/);
  assert.match(decodeProgress('v1.' + base64url(Uint8Array.of(1, 128)), ids, 1).why, /invalid level data/);
  assert.match(decodeProgress('v1.' + base64url(Uint8Array.of(1)), ids, 1).why, /invalid level data/);
  assert.match(decodeProgress('v1.' + 'A'.repeat(8192), ids, 1).why, /invalid format/);
});

await test('import validates before merging and ignores unknown levels', () => {
  const file = (levels) => JSON.stringify({ format: 'iyi-try-progress', version: 1, levels });
  const good = validateImport(file({ '01-first': { passed: true, source: 'puts 1' }, unknown: { passed: true } }), ids);
  assert.deepEqual({ ...good.levels['01-first'] }, { passed: true, source: 'puts 1', source_saved: true });
  assert.equal(good.ignored, 1);
  assert.match(validateImport(file({ '01-first': { passed: 'yes' } }), ids).why, /invalid data/);
  assert.match(validateImport(file({ '01-first': { source: 'é'.repeat(32769) } }), ids).why, /invalid data/);
  assert.equal(validateImport(file({ '01-first': { source: '', source_saved: true } }), ids).levels['01-first'].source_saved, true);
  assert.match(validateImport(file({ '01-first': { source_saved: true } }), ids).why, /invalid data/);
  assert.match(validateImport(file({ finale: { steps: [11] } }), ids).why, /steps/);
  assert.match(validateImport('{}', ids).why, /version 1/);
  assert.match(validateImport('{', ids).why, /JSON/);
  assert.match(validateImport(' '.repeat(1048577), ids).why, /1 MiB/);
});

await test('stored attempts are bounded and only valid server result ids survive', () => {
  const attempts = Array.from({ length: 25 }, (_, at_ms) => ({ result: id(), at_ms }));
  attempts.push({ result: '../other', at_ms: 26 });
  const data = cleanProgress({ v: 1, levels: { '01-first': { passed: true, source: 'ok', attempts }, unknown: { passed: true } } }, ids);
  assert.equal(data.levels['01-first'].attempts.length, 20);
  assert.equal(data.levels['01-first'].attempts[0].at_ms, 5);
  assert.equal(data.levels['01-first'].source_saved, true);
  assert.equal(cleanProgress({ v: 1, levels: { '01-first': { source: '', source_saved: true } } }, ids).levels['01-first'].source_saved, true);
  assert.equal(data.levels.unknown, undefined);
  assert.equal(Object.getPrototypeOf(data.levels), null);
});

await test('outcome precedence prevents truncated or timed-out output from passing', () => {
  const passed = { mode: 'run', phase: 'run', check: { passed: true } };
  assert.equal(classifyOutcome(null), 'problem');
  assert.equal(classifyOutcome({ ...passed, timed_out: true, phase: 'compile' }), 'timeout');
  assert.equal(classifyOutcome({ ...passed, phase: 'compile', stdout_truncated: true }), 'compile');
  assert.equal(classifyOutcome({ ...passed, stdout_truncated: true }), 'truncated');
  assert.equal(classifyOutcome({ ...passed, stdout: 'goal\n', stderr_truncated: true }), 'truncated');
  assert.equal(classifyOutcome({ ...passed, check: { passed: false } }), 'wrong');
  assert.equal(classifyOutcome(passed), 'pass');
  assert.notEqual(classifyOutcome({ ...passed, phase: 'unknown' }), 'pass');
  assert.equal(classifyOutcome({ mode: 'check', phase: 'compile', exit_code: 0 }), 'ran');
  assert.notEqual(classifyOutcome({ ...passed, mode: 'check' }), 'pass');
  assert.deepEqual(firstDifference('one\nthree\n', 'one\ntwo\n'), { line: 2, got: 'three', expected: 'two' });
  assert.equal(firstDifference('same\n', 'same\n'), null);
});

await test('front door advances only after successful execution', () => {
  const run = { mode: 'run', phase: 'run', exit_code: 0 };
  assert.equal(successfulRun(run), true);
  assert.equal(successfulRun({ ...run, mode: 'check' }), false);
  assert.equal(successfulRun({ ...run, phase: 'compile' }), false);
  assert.equal(successfulRun({ ...run, exit_code: 1 }), false);
  assert.equal(successfulRun({ ...run, timed_out: true }), false);
  assert.equal(successfulRun({ ...run, stdout_truncated: true }), false);
  assert.equal(successfulRun({ ...run, stderr_truncated: true }), false);
  assert.equal(successfulRun({ ...run, signal: 'SIGKILL' }), false);
});

await test('diagnostic byte columns become UTF-16 caret positions', () => {
  const source = 'first\naİ🌻z\nlast';
  assert.equal(byteColumnOffset(source, 2, 1), 6);
  assert.equal(byteColumnOffset(source, 2, 2), 7);
  assert.equal(byteColumnOffset(source, 2, 3), 7);
  assert.equal(byteColumnOffset(source, 2, 4), 8);
  assert.equal(byteColumnOffset(source, 2, 8), 10);
  assert.equal(byteColumnOffset(source, 99, 99), source.length);
  assert.equal(byteColumnOffset(source, 0, 0), 0);
});

await test('race logs require the current level and valid returned result IDs', () => {
  const log = { v: 1, level: '01-first', by: '<agent>', steps: [{ source: '<script>', result: id(), at_ms: 1 }] };
  assert.deepEqual(validateRaceLog(log, '01-first'), log);
  assert.equal(validateRaceLog(log, '02-next'), null);
  assert.equal(validateRaceLog({ ...log, steps: [{ ...log.steps[0], result: '../run' }] }, '01-first'), null);
  assert.equal(validateRaceLog({ ...log, steps: Array(21).fill(log.steps[0]) }, '01-first'), null);
  assert.equal(validateRaceLog({ ...log, steps: [{ ...log.steps[0], source: 'é'.repeat(32769) }] }, '01-first'), null);
  assert.equal(validateRaceLog({ ...log, by: 'a'.repeat(41) }, '01-first'), null);
});

await test('race passes only from the server phase, stdout and required exit', () => {
  const run = { phase: 'run', stdout: 'yes\n', exit_code: 0 };
  assert.equal(raceOutcome(run, 'yes\n', 0), 'pass');
  assert.equal(raceOutcome({ ...run, exit_code: 1 }, 'yes\n', 0), 'wrong');
  assert.equal(raceOutcome({ ...run, exit_code: 1 }, 'yes\n', null), 'pass');
  assert.equal(raceOutcome({ ...run, phase: 'compile' }, 'yes\n', 0), 'compile');
  assert.equal(raceOutcome({ ...run, timed_out: true }, 'yes\n', 0), 'timeout');
  assert.equal(raceOutcome({ ...run, stdout_truncated: true }, 'yes\n', 0), 'truncated');
  assert.equal(raceOutcome({ ...run, stderr_truncated: true }, 'yes\n', 0), 'truncated');
  assert.equal(raceOutcome(run, 'no\n', 0), 'wrong');
});

await test('guided steps track running, reading and the level goal independently', () => {
  assert.deepEqual(learn.stepStates(false, false, false, ''), ['Not run', 'Not yet', 'Not yet']);
  assert.deepEqual(learn.stepStates(true, false, false, 'compile'), ['Passed', 'Not yet', 'Failed']);
  assert.deepEqual(learn.stepStates(true, true, false, 'wrong'), ['Passed', 'Passed', 'Failed']);
  assert.deepEqual(learn.stepStates(false, false, true, ''), ['Passed', 'Passed', 'Passed']);
});

await test('search recognizes a recorded program without presenting it as a chapter', () => {
  const { rank } = require('../assets/search.js');
  const entries = [{ k: 'program', t: 'FizzBuzz', g: 'Programs', u: '/play#example=fizzbuzz', s: 'A loop', h: [], x: 'fizzbuzz loop' }];
  const hits = rank(entries, 'fizz', 8);
  assert.equal(hits[0].kind, 'program');
  assert.equal(hits[0].slug, '');
  assert.equal(hits[0].url, '/play#example=fizzbuzz');
});

await test('legacy links open Scratch on the landing page and preserve share state', () => {
  const { legacyRoute } = require('../assets/site.js');
  assert.equal(legacyRoute('#/play'), '/#scratch=1');
  assert.equal(legacyRoute('#/play?src=v1.source&in=v1.input'), '/#scratch=1&src=v1.source&in=v1.input');
  assert.equal(legacyRoute('#/examples'), '/#scratch=1');
  assert.equal(legacyRoute('#/examples/fizzbuzz'), '/#scratch=1&example=fizzbuzz');
  assert.equal(legacyRoute('#/guides/first-program/one-file'), '/first-program#one-file');
  assert.equal(legacyRoute('#/tour/01-say-something?log=v1.log'), '/tour/01-say-something#log=v1.log');
  assert.equal(legacyRoute('#src=v1.source'), null);
  assert.equal(legacyRoute('#/unknown-page'), '/unknown-page');
});

await test('missing-page suggestions use meaningful path words', () => {
  const { suggestionWords } = require('../assets/site.js');
  assert.deepEqual(suggestionWords('/guides/program-first'), ['program', 'first']);
  assert.deepEqual(suggestionWords('/tour/a_b-no'), []);
  assert.deepEqual(suggestionWords('/%ZZ-typo'), ['%zz', 'typo']);
});

await test('published module paths accept repository names without URLs or extra segments', () => {
  assert.equal(learn.validModulePath('github.com/someone/noktali'), true);
  assert.equal(learn.validModulePath('https://github.com/someone/noktali'), false);
  assert.equal(learn.validModulePath('github.com/someone/noktali/extra'), false);
  assert.equal(learn.validModulePath('github.com/-invalid/noktali'), false);
});
