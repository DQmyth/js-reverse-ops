'use strict';
// The generic gym solver (scripts/gym_generic_solver.js) on the challenges the generator makes
// (scripts/gym_generate_targets.js), and on one written to need more time than the solver used to
// wait. Until v1.10.0 no test started either script: they ran only in the release preflight —
// which failed there once, on a telemetry gate that wants two distinct timer intervals, in a way
// that did not come back in twenty runs. The solver then waited a fixed 120 ms for timers and
// asked three times in a row; three identical fake answers, and the challenge was given up.
// It waits for the answer now: again every 100 ms, for up to 400 ms more.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.join(__dirname, '..', '..');
const GENERATOR = path.join(ROOT, 'scripts', 'gym_generate_targets.js');
const SOLVER = path.join(ROOT, 'scripts', 'gym_generic_solver.js');
const OPT = { timeout: 120000 };
const generate = (dir) => spawnSync(process.execPath, [GENERATOR, '--out', dir], { encoding: 'utf8', timeout: 60000 });
const solve = (dir) => spawnSync(process.execPath, [SOLVER, '--targets', dir, '--json'], { encoding: 'utf8', timeout: 60000 });

test('the generic solver solves every generated challenge with its one recipe tree', OPT, (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gym-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const made = generate(dir);
  assert.strictEqual(made.status, 0, made.stderr);
  const solved = solve(dir);
  assert.strictEqual(solved.status, 0, `${solved.stdout.slice(0, 400)} ${solved.stderr}`);
  const { report } = JSON.parse(solved.stdout);
  assert.ok(report.length >= 11, `${report.length} challenges`);
  assert.deepStrictEqual(report.filter((r) => !r.ok).map((r) => r.flavor), []);
  // the generated challenges encode the failure modes the recipe cards are about: each is answered
  // by a different kind of finding
  const kinds = new Set(report.flatMap((r) => r.findings.map((f) => f.kind)));
  for (const kind of ['token', 'token-with-iv-tail', 'derived-array', 'real-endpoint']) assert.ok(kinds.has(kind), kind);
});

test('a gate that answers fake until its timers have run is solved by waiting for the answer, not a fixed 120 ms', OPT, (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gym-slow-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  assert.strictEqual(generate(dir).status, 0);
  // ticks every 60 ms; real from the sixth tick on — 300 ms after the load, further than the
  // 120 ms the solver waited before v1.10.0
  fs.mkdirSync(path.join(dir, 'slow_telemetry'));
  fs.writeFileSync(path.join(dir, 'slow_telemetry', 'target.js'), [
    '// challenge: a telemetry gate that needs time — real only once six ticks have passed',
    'const ticks = [];',
    'const tick = () => { ticks.push(Date.now()); setTimeout(tick, 60); };',
    'setTimeout(tick, 60);',
    'globalThis.readTelemetry = () => (ticks.length >= 6',
    '  ? { status: 200, data: [51, 52, 53], real: true }',
    '  : { status: 200, data: [7, 7, 7], real: false });',
    '',
  ].join('\n'));
  fs.writeFileSync(path.join(dir, 'slow_telemetry', 'challenge.json'), `${JSON.stringify({ flavor: 'slow_telemetry', symptom: 'the entry answers 200 with the same fake until its timers have run for a while', wrong_approach: 'forging the telemetry synchronously, or giving up after one fixed wait' }, null, 2)}\n`);
  const solved = solve(dir);
  const { report } = JSON.parse(solved.stdout);
  const slow = report.find((r) => r.flavor === 'slow_telemetry');
  assert.ok(slow, 'the challenge of this directory was solved too');
  assert.strictEqual(slow.ok, true, JSON.stringify(slow));
  assert.ok(slow.findings.some((f) => f.kind === 'real-endpoint'), JSON.stringify(slow.findings));
  assert.ok(slow.steps.some((s) => /M3 again/.test(s)), JSON.stringify(slow.steps));
  // the others are as before
  assert.deepStrictEqual(report.filter((r) => r.flavor !== 'slow_telemetry' && !r.ok).map((r) => r.flavor), []);
});
