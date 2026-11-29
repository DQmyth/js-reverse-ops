'use strict';
// Property test of the cleaning pipeline: random small programs through run_ast_pipeline.js, and
// what must hold for every one of them —
//   - the cleaned file runs as the input did (same exit status, same stdout, same error where one
//     is thrown uncaught);
//   - every comment of the input is in the cleaned file exactly once;
//   - the tool comes back.
// The programs are built from what the passes touch (tests/helpers/random-program.js): one-line
// functions and calls with every kind of argument, const tables and writes to them, sequences in
// every kind of statement list, flattened switch loops in every shape, constants with edge values,
// unique comments in many places — and the edge shapes of the 1.9.7 review, each in a function of
// its own: dead branches that declare, tables declared after their use, strings that must not
// become directives, `undefined` as a parameter, names across the cases of a switch.
// 40 seeds on every test run; the review swept 6,400. MUTATOR_TOOL=<path> swaps the tool.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { generate, commentsOnce } = require('../helpers/random-program');

const TOOL = process.env.MUTATOR_TOOL || path.join(__dirname, '..', '..', 'scripts', 'run_ast_pipeline.js');
const FIRST = Number(process.env.FUZZ_FIRST_SEED || 20000);
const COUNT = Number(process.env.FUZZ_COUNT || 40);

test(`property: cleaning keeps behaviour and every comment — ${COUNT} random programs`, { timeout: 180000 }, (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ast-prop-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const input = path.join(dir, 'p.js');
  const cleaned = path.join(dir, 'c.js');
  const errorLine = (stderr) => (stderr || '').split('\n').find((line) => /Error: /.test(line)) || null;
  let checked = 0;
  const skipped = [];
  for (let seed = FIRST; seed < FIRST + COUNT; seed += 1) {
    const program = generate(seed);
    fs.writeFileSync(input, program.text);
    const before = spawnSync(process.execPath, [input], { encoding: 'utf8', timeout: 5000 });
    // a program the generator broke (it never ends, or does not parse) is not evidence either way
    if (before.signal || (before.status !== 0 && /^(?:SyntaxError|ReferenceError)/m.test(before.stderr || ''))) { skipped.push(seed); continue; }
    const tool = spawnSync(process.execPath, [TOOL, input, cleaned], { encoding: 'utf8', timeout: 8000 });
    assert.ok(!tool.signal, `seed ${seed}: the tool did not finish`);
    assert.strictEqual(tool.status, 0, `seed ${seed}: refused — ${tool.stderr.slice(0, 300)}`);
    const after = spawnSync(process.execPath, [cleaned], { encoding: 'utf8', timeout: 5000 });
    assert.ok(!after.signal, `seed ${seed}: the cleaned program never ends`);
    assert.strictEqual(after.stdout, before.stdout, `seed ${seed}: the cleaned program prints something else`);
    assert.strictEqual(after.status, before.status, `seed ${seed}: exit status`);
    assert.strictEqual(errorLine(after.stderr), errorLine(before.stderr), `seed ${seed}: the error thrown`);
    const text = fs.readFileSync(cleaned, 'utf8');
    const gone = commentsOnce(text, program.comments);
    assert.strictEqual(gone, 0, `seed ${seed}: comment c${gone} is not in the cleaned file exactly once`);
    checked += 1;
  }
  assert.ok(checked >= COUNT - COUNT / 4, `programs checked: ${checked} of ${COUNT} (generator rejected ${skipped.length}: ${skipped.join(', ')})`);
  t.diagnostic(`${checked} programs cleaned: same output, same status, each comment once`);
});
