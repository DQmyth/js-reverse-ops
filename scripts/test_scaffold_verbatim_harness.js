#!/usr/bin/env node
// Regression tests for the harness generator of the workspace (scaffold_verbatim_harness.js,
// which the public export leaves out)
// Verifies every generated harness variant compiles and carries the
// verified rules (references/env-rebuild-recipes.md). Run: node scripts/test_scaffold_verbatim_harness.js
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const USAGE = 'Usage: test_scaffold_verbatim_harness.js   (takes no options) — checks every harness variant the workspace\'s generator writes; in the public bundle, which does not carry the generator, it says so';
const { help } = require('./lib/usage');
const { textFile } = require('./lib/input');
help(USAGE);

const script = path.join(__dirname, 'scaffold_verbatim_harness.js');
// that generator is not in every copy of the bundle: the public export leaves it out. This test
// stacked on its absence there — with anything on the command line (v1.10.1, found by the test
// that asks every script with a path that is not there). Where the generator is not, nothing is
// tested and that is said, on stdout, with exit 0 — as the tests that need the workspace's own
// material skip in the public copy; until v1.10.2 this script exited 2 there, and the public CI
// step that runs it hid that behind `|| echo`
if (!fs.existsSync(script)) {
  console.log('SKIPPED: the harness generator (scaffold_verbatim_harness.js) is not in this copy of the bundle — the public export leaves it out, and there is nothing here to test');
  process.exit(0);
}
// the session-cookie name and the site name a harness must not carry: the workspace's own, from
// the private helper where there is one; placeholders elsewhere. Until v1.9.9 both were written
// here in pieces — which told every reader what they were meant to hide
const PRIVATE = (() => { try { return require('../tests/helpers/private-samples'); } catch (_err) { return { bannedSite: 'placeholder-site', bannedCookie: 'placeholder-cookie' }; } })();
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'scaffold-test-'));
let failures = 0;

function check(name, cond, detail) {
  if (!cond) { failures++; console.error(`FAIL ${name}${detail ? ': ' + detail : ''}`); }
  else console.log(`PASS ${name}`);
}

const VARIANTS = [
  { args: ['t1', '--sandbox', 'vm', '--pagination', 'call'], out: 't1' },
  { args: ['t2', '--sandbox', 'vm', '--pagination', 'handler'], out: 't2' },
  { args: ['t3', '--sandbox', 'jsdom', '--pagination', 'click'], out: 't3' },
];

const RULES = {
  all: [
    ['explicit exit', /process\.exit\(0\)/],
    ['fresh per-page clock', /FRESH_NOW|NOW = String\(Date\.now\(\)\)/],
    ['no hard-coded auth-cookie name', new RegExp('^(?!.*' + PRIVATE.bannedCookie + ')', 's')],
    ['no site-name literal', new RegExp('^(?!.*' + PRIVATE.bannedSite + ')', 'is')],
  ],
  vm: [
    ['uncaughtException no-op (microtask probe throws)', /uncaughtException/],
    ['real timers with guarded callbacks', /setInterval: \(fn, ms\) => setInterval/],
    ['placeholder page script path', /page\.js/],
  ],
  jsdom: [
    ['resource interceptor wired', /requestInterceptor/],
    ['real DOM pagination click', /querySelectorAll\('button'\)/],
    ['inline proxy forwards protected request', /https\.request/],
  ],
};

for (const v of VARIANTS) {
  execFileSync('node', [script, ...v.args, '--output-dir', path.join(tmp, v.out)], { stdio: 'pipe' });
  const file = path.join(tmp, v.out, 'collect.js');
  const src = textFile(file);

  // 1. generated collector must compile
  try { execFileSync('node', ['--check', file], { stdio: 'pipe' }); check(`${v.out} compiles`, true); }
  catch (e) { check(`${v.out} compiles`, false, e.message); }

  // 2. verified rules present
  for (const [label, re] of RULES.all) check(`${v.out} ${label}`, re.test(src));
  for (const [label, re] of RULES[v.out === 't3' ? 'jsdom' : 'vm']) check(`${v.out} ${label}`, re.test(src));

  // 3. TODO handoff list exists
  check(`${v.out} TODO list`, fs.existsSync(path.join(tmp, v.out, 'TODO.md')));
}

// 4. invalid combination rejected
let rejected = false;
try { execFileSync('node', [script, 't4', '--sandbox', 'vm', '--pagination', 'click', '--output-dir', path.join(tmp, 't4')], { stdio: 'pipe' }); }
catch (e) { rejected = true; }
check('vm+click combination rejected', rejected);

fs.rmSync(tmp, { recursive: true, force: true });
console.log(failures ? `\n${failures} FAILURES` : '\nALL PASS');
process.exit(failures ? 1 : 0);
