'use strict';
// Integration tests: end-to-end behaviors on isolated copies — never on the
// real workspace tree.
//  1. the export leak gate actually BLOCKS dirty content (security-critical)
//  2. playbook runs produce the complete artifact set
//  3. trigger evals + benchmarks stay green from the workspace root
//  4. the benchmark suite can run beside itself, and leaves the checkout as it was
// Run: node --test tests/integration/*.test.js
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync, spawn } = require('child_process');

const ROOT = path.join(__dirname, '..', '..');
// the exporter and the word planted below belong to the workspace that exports; where either is
// not (the public copy), the first test has nothing to block and skips
const EXPORTER = path.join(ROOT, 'scripts', 'export_public_skill.js');
const PRIVATE = (() => { try { return require('../helpers/private-samples'); } catch (_err) { return null; } })();

function sh(cmd, args, opts = {}) {
  return execFileSync(cmd, args, { encoding: 'utf8', cwd: opts.cwd || ROOT, ...opts });
}

test('integration: export leak gate blocks banned tokens end-to-end', { timeout: 120000, skip: (!fs.existsSync(EXPORTER) || !PRIVATE) && 'needs the exporter and the private words (the private workspace only)' }, () => {
  // isolate: copy the skill tree, plant a dirty reference, run the exporter,
  // expect failure with the planted file named in the report. The word planted comes from the
  // private helper (until v1.9.9 it was written here in three pieces)
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'leakgate-'));
  try {
    sh('cp', ['-R', ROOT, path.join(tmp, 'js-reverse-ops')]);
    const copy = path.join(tmp, 'js-reverse-ops');
    const dirty = path.join(copy, 'references', 'env-rebuild-recipes.md');
    fs.appendFileSync(dirty, '\nverified on the ' + PRIVATE.bannedSite + ' exercise set.\n');
    // a bytecode cache under tests/ (a .py lives there since v1.11.0, and Python writes one
    // beside a file it imports): v1.11.0 found the export stopped on it — "cannot read … it is
    // not a text file" — before it ever looked for the planted word. It is not the export's
    // to read and must not keep it from what is
    const cache = path.join(copy, 'tests', 'helpers', '__pycache__');
    fs.mkdirSync(cache);
    fs.writeFileSync(path.join(cache, 'second-engine-runner.cpython-310.pyc'), Buffer.from([0x61, 0x0d, 0x0d, 0x0a, 0, 1, 0, 0, 0xab, 0xcd, 0xef, 0x12, 0, 0, 0, 0]));
    let failed = false;
    let report = '';
    try {
      sh('node', [path.join(copy, 'scripts', 'export_public_skill.js')], { cwd: copy, stdio: 'pipe' });
    } catch (e) {
      failed = true;
      report = String(e.stdout || '') + String(e.stderr || '');
    }
    assert.ok(failed, 'exporter must fail on banned token');
    assert.ok(!report.includes('cannot read'), `exporter stopped on something else than the scan: ${report.slice(0, 300)}`);
    assert.ok(report.includes('env-rebuild-recipes.md') || report.includes('leaks'), 'report must name the dirty file');
    // …and the cache is not in what it copied before it stopped
    const outputDir = (report.match(/"output_dir":\s*"([^"]+)"/) || [])[1] || '';
    assert.ok(outputDir && fs.existsSync(path.join(outputDir, 'tests', 'helpers', 'second-engine-runner.py')), `the export says where it wrote, and the helper is there: ${outputDir}`);
    assert.ok(!fs.existsSync(path.join(outputDir, 'tests', 'helpers', '__pycache__')), 'a bytecode cache reached the export');
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('integration: playbook run emits the complete artifact set', { timeout: 120000 }, () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pbart-'));
  try {
    sh('node', [path.join(ROOT, 'scripts', 'run_playbook.js'), 'https://example.com/target', '--out', path.join(tmp, 'run')], { stdio: 'pipe' });
    const REQUIRED = ['playbook-run.json', 'evidence.json', 'claim-set.json', 'risk-summary.json',
      'misdiagnosis-checklist.json', 'provenance-graph.json', 'replay-status.json',
      'provenance-summary.md', 'operator-review.md', 'recommended-scripts.json'];
    for (const f of REQUIRED) assert.ok(fs.existsSync(path.join(tmp, 'run', f)), `missing artifact: ${f}`);
    const checklist = JSON.parse(fs.readFileSync(path.join(tmp, 'run', 'misdiagnosis-checklist.json'), 'utf8'));
    assert.ok(checklist.patterns.length >= 8, 'checklist must carry M1-M8');
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

// a child that ended badly: how, and the last lines of what it said (a suite that says only
// "Command failed" costs a run to find out — v1.11.0 lost three to one that came and went)
function ended(e) {
  const tail = (text) => String(text || '').split('\n').filter((line) => line.trim()).slice(-12).join('\n');
  return `${e.status !== null && e.status !== undefined ? 'exit code ' + e.status : 'signal ' + e.signal}\n--- its last lines ---\n${tail(e.stdout)}\n--- stderr ---\n${tail(e.stderr)}`;
}

test('integration: benchmark + trigger suites pass from the workspace root', { timeout: 300000 }, () => {
  let bm = '';
  try { bm = sh('node', [path.join(ROOT, 'scripts', 'run_public_benchmarks.js')], { stdio: 'pipe' }); }
  catch (e) { assert.fail(`run_public_benchmarks.js ended with ${ended(e)}`); }
  assert.ok(!bm.includes('FAIL'), `a benchmark failed:\n${bm.split('\n').filter((line) => line.includes('FAIL')).join('\n')}`);
  try { sh('node', [path.join(ROOT, 'scripts', 'run_trigger_evals.js')], { stdio: 'pipe' }); }
  catch (e) { assert.fail(`run_trigger_evals.js ended with ${ended(e)}`); }
});

// The benchmark suite writes where a run of its own can write alone. Until v1.11.0 its cases had
// fixed run directories under the checkout's tmp/ — and in this suite there always were two runs at
// once: this file's, and the scorecard generator's, which runs the suite from inside; on the code
// of v1.10.2 three of six runs of the suite failed on a promotion case that read a directory the
// other run was writing. Held here: two runs at once both pass, and neither writes under the checkout
test('integration: two benchmark runs at once both pass, and the checkout is left as it was', { timeout: 300000 }, async () => {
  const cases = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets', 'public-benchmark-cases.json'), 'utf8')).cases;
  const places = [...new Set(cases.map((c) => c.out).filter(Boolean).concat(['tmp/playbook-run']))];
  const stamp = fs.mkdtempSync(path.join(os.tmpdir(), 'benchmark-stamp-'));
  const since = fs.statSync(stamp).mtimeMs;
  // what under a path was written since the stamp (a directory is asked through what it holds)
  const newer = (file) => {
    if (!fs.existsSync(file)) return [];
    const stat = fs.statSync(file);
    if (!stat.isDirectory()) return stat.mtimeMs > since ? [file] : [];
    return fs.readdirSync(file).flatMap((name) => newer(path.join(file, name)));
  };
  const start = () => new Promise((resolve) => {
    const child = spawn('node', [path.join(ROOT, 'scripts', 'run_public_benchmarks.js')], { cwd: ROOT });
    const run = { out: '', err: '' };
    child.stdout.on('data', (chunk) => { run.out += chunk; });
    child.stderr.on('data', (chunk) => { run.err += chunk; });
    child.on('close', (code, signal) => resolve({ code, signal, ...run }));
  });
  try {
    const both = await Promise.all([start(), start()]);
    for (const [i, run] of both.entries()) {
      assert.ok(run.code === 0, `run ${i + 1} ended with ${run.signal ? 'signal ' + run.signal : 'exit code ' + run.code}\n${run.out.split('\n').filter((line) => /FAIL|^ {2}- /.test(line)).join('\n')}\n${run.err.slice(0, 400)}`);
    }
    const touched = places.flatMap((place) => newer(path.join(ROOT, place)).map((file) => path.relative(ROOT, file)));
    assert.deepStrictEqual(touched, [], `the benchmark suite wrote under the checkout: ${touched.slice(0, 5).join(', ')}`);
  } finally { fs.rmSync(stamp, { recursive: true, force: true }); }
});
