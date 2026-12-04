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
//
// A second engine, of another family (v1.11.0): SECOND_ENGINE_PYTHON=<python> [SECOND_ENGINE=ruyijs]
// also runs every program, cleaned and as it was, under an engine reached through
// tests/helpers/second-engine-runner.py — ruyijs is SpiderMonkey where Node is V8 — and what a program
// answers there has to be what it answers under Node: the same outcome (one that throws throws), the
// same stdout, the same kind of error — its name, not its text (V8 says "Cannot read properties of
// null", SpiderMonkey "can't access property"). A result that depends on the engine family is found
// this way and no other in the bundle: a cleaning that is right for V8 only. Not set, the programs
// run under Node as before and the test says so in its diagnostics.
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
const SECOND_PYTHON = process.env.SECOND_ENGINE_PYTHON || '';
const SECOND_NAME = process.env.SECOND_ENGINE || 'ruyijs';
// SECOND_ENGINE_BACKENDS=<dir>: where the backend is (tests give a stand-in there; an installed
// backend is found without it)
const SECOND_BACKENDS = process.env.SECOND_ENGINE_BACKENDS || '';

// what Node's run of a program and the second engine's answer have to agree on: outcome, stdout,
// the error's name
const sameAnswer = (run, answer) => (run.status === 0) === answer.ok && run.stdout.trim() === String(answer.out).trim()
  && (run.error || '').split(':')[0] === (answer.err || '').split(':')[0];

function secondEngine(queued, t) {
  const runner = path.join(__dirname, '..', 'helpers', 'second-engine-runner.py');
  const requests = queued.flatMap(({ seed, source, clean }) => [{ id: `${seed} orig`, code: source }, { id: `${seed} clean`, code: clean }]);
  const run = spawnSync(SECOND_PYTHON, [runner, '--engine', SECOND_NAME, ...(SECOND_BACKENDS ? ['--backends', SECOND_BACKENDS] : [])], {
    input: requests.map((request) => JSON.stringify(request) + '\n').join(''), encoding: 'utf8', timeout: 240000, maxBuffer: 1 << 28,
  });
  assert.ok(!run.signal, `second engine: the runner did not finish — a program that never returns under it holds it (stderr: ${(run.stderr || '').slice(0, 300)})`);
  assert.strictEqual(run.status, 0, `second engine: the runner ended with ${run.status} — ${(run.stderr || '').split('\n').find(Boolean)}`);
  const answers = new Map(run.stdout.split('\n').filter(Boolean).map((line) => { const answer = JSON.parse(line); return [String(answer.id), answer]; }));
  assert.strictEqual(answers.size, requests.length, `second engine: ${answers.size} answers for ${requests.length} programs`);
  let agreed = 0;
  for (const { seed, before, after } of queued) {
    const original = answers.get(`${seed} orig`);
    const clean = answers.get(`${seed} clean`);
    for (const [which, answer] of [['as it was', original], ['cleaned', clean]]) {
      assert.ok(!answer.failed, `seed ${seed}, ${which}: the second engine could not run it — ${answer.failed}`);
      assert.ok(sameAnswer(before, answer), `seed ${seed}, ${which}: ${SECOND_NAME} answers another way than Node — Node: exit ${before.status}, ${(before.stdout || '').trim().slice(0, 80)}, ${before.error}; ${SECOND_NAME}: ${JSON.stringify(answer).slice(0, 200)}`);
    }
    agreed += 1;
  }
  t.diagnostic(`${agreed} programs also under a second engine (${SECOND_NAME}): the same outcome, stdout and error name as Node, cleaned and as they were`);
}

test(`property: cleaning keeps behaviour and every comment — ${COUNT} random programs`, { timeout: 180000 }, (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ast-prop-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const input = path.join(dir, 'p.js');
  const cleaned = path.join(dir, 'c.js');
  const errorLine = (stderr) => (stderr || '').split('\n').find((line) => /Error: /.test(line)) || null;
  let checked = 0;
  const skipped = [];
  const queued = [];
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
    if (SECOND_PYTHON) queued.push({ seed, source: program.text, clean: text, before: { status: before.status, stdout: before.stdout, error: errorLine(before.stderr) }, after: { status: after.status, stdout: after.stdout, error: errorLine(after.stderr) } });
    checked += 1;
  }
  assert.ok(checked >= COUNT - COUNT / 4, `programs checked: ${checked} of ${COUNT} (generator rejected ${skipped.length}: ${skipped.join(', ')})`);
  t.diagnostic(`${checked} programs cleaned: same output, same status, each comment once`);
  if (SECOND_PYTHON) secondEngine(queued, t);
  else t.diagnostic(`second engine: not connected — set SECOND_ENGINE_PYTHON=<python> (SECOND_ENGINE=${SECOND_NAME} by default) and the programs also run under it`);
});
