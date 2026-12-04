'use strict';
// The card of what a browser is (tests/helpers/engine-calibration-card.js) and how an answer is
// told from it (judge, in tests/helpers/engine-calibration.js) — held to a real browser and to none:
//   the card Chrome 158 answered on macOS (tests/fixtures/engine-cards/chromium-158-macos.json,
//   v1.11.0) passes every field that is judged;
//   the same card under Node's vm — a JavaScript engine and no browser — fails most of them;
//   a field the card did not ask fails, and is named;
//   every field the card asks is either judged or reported: none is read and forgotten.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const HELPERS = path.join(__dirname, '..', 'helpers');
const CARDS = path.join(__dirname, '..', 'fixtures', 'engine-cards');
const { CARD, EXPECT, judge } = require(path.join(HELPERS, 'engine-calibration.js'));
const counts = (rows) => ({ pass: rows.filter((row) => row.verdict === 'pass').length, fail: rows.filter((row) => row.verdict === 'fail').length, report: rows.filter((row) => row.verdict === 'report').length });

test('engine calibration: the card Chrome answered passes every field that is judged', () => {
  const chrome = JSON.parse(fs.readFileSync(path.join(CARDS, 'chromium-158-macos.json'), 'utf8'));
  const rows = judge(JSON.stringify(chrome));          // as text, the way an engine hands it back
  assert.deepStrictEqual(counts(rows), { pass: 29, fail: 0, report: 3 });
  assert.deepStrictEqual(rows.filter((row) => row.verdict === 'fail'), []);
  assert.deepStrictEqual(rows.slice(0, EXPECT.length).map((row) => row.key), EXPECT.map(([key]) => key), 'every rule, in its order');
});

test('engine calibration: under Node\'s vm — a JavaScript engine and no browser — most fields fail', () => {
  const saved = JSON.parse(fs.readFileSync(path.join(CARDS, 'node-vm.json'), 'utf8'));
  const rows = judge(saved);
  const c = counts(rows);
  assert.ok(c.fail >= 20, `fails: ${c.fail}`);
  assert.ok(c.pass <= 10, `passes: ${c.pass}`);
  // the card asked of this Node answers the same as when the fixture was saved (through JSON: an object of
  // another realm is not the same object to deepStrictEqual). Three fields are left out, because they
  // are not the card's: the stack (its text names the file and the line as each Node prints them), the
  // count of the global object's names (62 under Node 18, 67 under Node 24), and the time zone (the
  // machine's: Asia/Shanghai where the fixture was saved, UTC on the CI runner — v1.11.0's CI was red
  // on this line for that)
  const now = JSON.parse(vm.runInNewContext(CARD, {}));
  const notTheCards = new Set(['stack', 'globalThisKeysCount', 'locale']);
  const except = (answer) => Object.fromEntries(Object.entries(answer).filter(([key]) => !notTheCards.has(key)));
  assert.deepStrictEqual(now && except(now), except(saved));
  // the field itself is the machine's answer and no other: it names a time zone, as the runner has one
  assert.match(String(now.locale), /^[\w+\-]+(?:\/[\w+\-]+)* \/ $/);
});

test('engine calibration: a field the card did not ask fails and is named; every field is judged or reported', () => {
  const [first, second] = judge({ window: 'object,object,object,object,object,object' });
  assert.deepStrictEqual([first.verdict, second.verdict, second.answer], ['pass', 'fail', '(not asked)']);
  assert.deepStrictEqual([first.key, second.key], EXPECT.slice(0, 2).map(([key]) => key));
  const chrome = JSON.parse(fs.readFileSync(path.join(CARDS, 'chromium-158-macos.json'), 'utf8'));
  const seen = new Set(judge(chrome).map((row) => row.key));
  for (const key of Object.keys(chrome)) assert.ok(seen.has(key), `the card asks ${key} and nothing reads it`);
  // the card is one script that starts as it is read: a comment, then an expression
  assert.ok(CARD.startsWith('// engine-calibration-card —') && CARD.trimEnd().endsWith('})()'));
});
