'use strict';
// scripts catalog: the index must describe exactly what the public bundle
// ships — and must not silently degrade to a list of "(no header)" again. It
// did exactly that for months: the generator required a file to START with
// "//", the shebang on line 1 hid every header, and the freshness gate
// (catalog file == generator output) stayed green because both sides were
// equally empty. So this test looks at the CONTENT.
// The third column says what the test suite proves about a script (recorded by
// scripts/trace_script_evidence.js in assets/script-evidence.json): "real sample", "not from a
// tool", "usage only", "untested". "untested" is pinned as a list that may only shrink — the same
// rule as for headerless scripts — because the number was never looked at: 120 of 162 at v1.9.0.
// Since v1.9.10 every script is asked for its usage by tests/unit/cli-usage.test.js, and a script
// started only that way reads "usage only": it says the script loads, not what it does.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..', '..');
const GEN = path.join(ROOT, 'scripts', 'generate_scripts_catalog.js');
const MANIFEST = path.join(ROOT, 'assets', 'public-export-manifest.json');
const EVIDENCE = path.join(ROOT, 'assets', 'script-evidence.json');
const CATALOG = path.join(ROOT, 'references', 'scripts-catalog.md');
const readEntries = () => Object.fromEntries(
  [...fs.readFileSync(CATALOG, 'utf8').matchAll(/^\| `([^`]+)` \| (.*?) \| (real sample|not from a tool|usage only|untested) \|$/gm)]
    .map((m) => [m[1], { desc: m[2], ev: m[3] }]));

// Older scripts that never got a header comment. Add a header to a script, then remove its name
// here — a NEW script must never land on this list. Empty since v1.9.10 (89 names until then, each
// written from the script's code); the list stays so that a script without one is noticed.
const HEADERLESS = [];

test('scripts-catalog: fresh, covers js/py/sh, described entries carry words, and headerless scripts are exactly the known list', () => {
  execFileSync('node', [GEN, '--check'], { encoding: 'utf8' }); // throws when stale
  const cat = readEntries();
  const names = Object.keys(cat);
  assert.ok(names.length > 150, 'the catalog must cover the whole scripts dir, got ' + names.length);
  for (const ext of ['.js', '.py', '.sh']) assert.ok(names.some((n) => n.endsWith(ext)), 'must index ' + ext);
  const bare = names.filter((n) => cat[n].desc === '(no header)').sort();
  assert.deepStrictEqual(bare, HEADERLESS.slice().sort());
  const described = names.filter((n) => cat[n].desc !== '(no header)');
  assert.ok(described.length >= 60, 'described entries: ' + described.length);
  for (const n of described) assert.ok(cat[n].desc.length >= 4, 'suspiciously short description for ' + n + ': ' + cat[n].desc); // Chinese labels are 5-7 chars
});

// Scripts no test starts — not even for their usage. Until v1.9.10 this list held 109 names; then
// tests/unit/cli-usage.test.js came to ask every script for its usage, and a script started only
// that way reads "usage only" above. The list stays: a script that is never started lands here and
// is noticed — write a test that starts it on REAL tool output (tests/fixtures/provenance.json says
// what counts), regenerate the evidence, then remove its name.
const UNTESTED = [];

const EVIDENCE_LABEL = { 'real-sample': 'real sample', 'input-not-from-a-tool': 'not from a tool', 'usage-only': 'usage only', untested: 'untested' };

test('scripts-catalog: the evidence column is the recorded evidence, and "untested" is exactly the known list', () => {
  assert.ok(fs.existsSync(EVIDENCE), 'assets/script-evidence.json ships with the bundle');
  const recorded = JSON.parse(fs.readFileSync(EVIDENCE, 'utf8'));
  // The producer refuses to write evidence from a suite with a failing file, so the committed
  // file never carries one. This test must not assert that itself: it is part of the recorded
  // run, and reading its own previous failure kept it failing for good.
  // …and so the one thing worth reading here is that the record names its environment.
  assert.ok(recorded.environment && recorded.environment.complete === true, 'evidence was recorded on a complete environment');
  const cat = readEntries();
  for (const [name, entry] of Object.entries(cat)) {
    const record = recorded.scripts[name];
    assert.strictEqual(entry.ev, record ? EVIDENCE_LABEL[record.tier] : 'untested', `${name}: column vs evidence file`);
  }
  const untested = Object.keys(cat).filter((n) => cat[n].ev === 'untested').sort();
  assert.deepStrictEqual(untested, UNTESTED.slice().sort());
  // tests/unit/scripts-catalog.test.js itself runs generate_scripts_catalog.js: it shows as "not from a tool"
  for (const n of ['recover_string_table.js', 'inspect_obfuscation_family.js', 'unbundle.js', 'run_ast_pipeline.js',
    'decode_string_array_runtime.js', 'extract_request_neighborhood.js', 'trace_module_graph.js', 'extract_module_entry_contract.js']) {
    assert.strictEqual(cat[n].ev, 'real sample', `${n} must keep its real-sample evidence`);
  }
  for (const n of Object.keys(recorded.scripts)) {
    if (recorded.scripts[n].tier === 'real-sample') assert.ok(recorded.scripts[n].inputs.real > 0, `${n}: real-sample needs a real input on record`);
  }
});

test('scripts-catalog: SKILL.md quotes the evidence counts in prose — they are the catalog\'s', () => {
  // public/SKILL.md in this workspace is SKILL.md at the root of the exported bundle
  const skill = [path.join(ROOT, 'public', 'SKILL.md'), path.join(ROOT, 'SKILL.md')].find((p) => fs.existsSync(p));
  assert.ok(skill, 'SKILL.md found');
  const quoted = /(\d+) are run on real tool output, (\d+) only on plain input, (\d+) are only asked for their usage[^,\n]*, and (\d+) are never started by a test/.exec(fs.readFileSync(skill, 'utf8'));
  assert.ok(quoted, 'the sentence that carries the four numbers reads: N are run on real tool output, M only on plain input, U are only asked for their usage …, and K are never started by a test');
  const tally = (label) => Object.values(readEntries()).filter((entry) => entry.ev === label).length;
  assert.deepStrictEqual([Number(quoted[1]), Number(quoted[2]), Number(quoted[3]), Number(quoted[4])], [tally('real sample'), tally('not from a tool'), tally('usage only'), tally('untested')],
    'SKILL.md was not updated after the evidence changed (or vice versa)');
});

test('scripts-catalog: scripts the export skips are not indexed', { skip: !fs.existsSync(MANIFEST) && 'no manifest inside the exported bundle' }, () => {
  const manifest = JSON.parse(fs.readFileSync(MANIFEST, 'utf8'));
  const skipped = new Set(manifest.skippedScriptFiles || []);
  for (const d of manifest.copyDirectories || []) {
    if (d.from === 'scripts') for (const n of [...(d.skipFiles || []), ...(d.skipNames || [])]) skipped.add(n);
  }
  assert.ok(skipped.size > 0);
  const cat = readEntries();
  for (const n of skipped) if (/\.(js|py|sh)$/.test(n)) assert.ok(!(n in cat), 'skipped by the export but indexed: ' + n);
});
