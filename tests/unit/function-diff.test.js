'use strict';
// function_diff on two builds of one file: which functions changed, which appeared, which went,
// ranked by what matters to reverse engineering — and what the tool says about a file it cannot
// read. (Until v1.9.4 this script had no test and no header, and its parser read syntax up to
// ES2019 only: a file with a class field was answered with the parser's stack trace.)
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

// MUTATOR_TOOL=<path> swaps the tool under test
const TOOL = process.env.MUTATOR_TOOL || path.join(__dirname, '..', '..', 'scripts', 'function_diff.js');
const OPT = { timeout: 60000 };

function diff(oldText, newText, ...args) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fdiff-'));
  try {
    const oldFile = path.join(dir, 'old.js');
    const newFile = path.join(dir, 'new.js');
    fs.writeFileSync(oldFile, oldText);
    fs.writeFileSync(newFile, newText);
    const outIndex = args.indexOf('--output');
    const out = outIndex === -1 ? null : path.join(dir, 'report.json');
    if (out) args[outIndex + 1] = out;
    const r = spawnSync(process.execPath, [TOOL, oldFile, newFile, ...args], { encoding: 'utf8', timeout: 20000 });
    const written = out ? fs.existsSync(out) : false;
    return { status: r.status, stderr: r.stderr, json: out ? JSON.parse(fs.readFileSync(out, 'utf8')) : (r.stdout.trim() ? JSON.parse(r.stdout) : null), written };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

const OLD = [
  'function getNonce(size) {',
  '  const t = Date.now();',
  '  return t.toString(16).slice(0, size);',
  '}',
  'function signRequest(payload) {',
  '  const n = getNonce(8);',
  '  return n + ":" + JSON.stringify(payload);',
  '}',
  'function render(v) { return String(v); }',
  'function track(event) { return event + ":" + getNonce(4); }',
].join('\n');
const NEW = [
  'function getNonce(size) {',
  '  const t = Date.now();',
  '  return t.toString(16).slice(0, size) + "|v2";',
  '}',
  'function signRequest(payload) {',
  '  const n = getNonce(8);',
  '  return n + ":" + JSON.stringify(payload) + ":" + hmac(payload);',
  '}',
  'function hmac(payload) {',
  '  return crypto.createHmac("sha256", "k").update(JSON.stringify(payload)).digest("hex");',
  '}',
  'function track(event) { return event + ":" + getNonce(4); }',
].join('\n');

test('two builds of one file: changed, added and removed by name; the signature helper that gained a call ranks first, with the call named', OPT, () => {
  const r = diff(OLD, NEW, '--top', '10');
  assert.strictEqual(r.status, 0, r.stderr);
  assert.deepStrictEqual(r.json.totals, { old_functions: 4, new_functions: 4, changed: 2, added: 1, removed: 1 });
  assert.deepStrictEqual(r.json.top_changed.map((c) => c.name), ['signRequest', 'getNonce'], 'by score: the one with the security words first');
  const sign = r.json.top_changed[0];
  assert.deepStrictEqual(sign.calls_added, ['hmac'], 'the edge that appeared');
  assert.deepStrictEqual(sign.calls_removed, []);
  assert.ok(sign.keyword_shift >= 1, `a security word appeared in it: ${sign.keyword_shift}`);
  assert.deepStrictEqual(r.json.top_added.map((a) => a.name), ['hmac']);
  assert.deepStrictEqual(r.json.top_removed.map((a) => a.name), ['render']);
  assert.ok(r.json.hints.some((h) => /call graph edges moved/i.test(h)));
  for (const entry of [...r.json.top_changed, ...r.json.top_added, ...r.json.top_removed]) {
    for (const hash of [entry.old_hash, entry.new_hash]) if (hash !== null) assert.match(hash, /^[0-9a-f]{64}$/);
  }
});

test('the same file against itself: nothing changed, and the report can be written with --output', () => {
  const r = diff(OLD, OLD, '--output', 'ignored');
  assert.strictEqual(r.status, 0, r.stderr);
  assert.deepStrictEqual(r.json.totals, { old_functions: 4, new_functions: 4, changed: 0, added: 0, removed: 0 });
  assert.ok(r.written, 'written where --output says');
  assert.deepStrictEqual(Object.keys(r.json).sort(), ['hints', 'new_file', 'old_file', 'top_added', 'top_changed', 'top_removed', 'totals'].sort());
});

test('the arithmetic of nested functions is kept: a call inside an inner function is a call of the outer one too', () => {
  const r = diff('function outer(a) { return a.map(function inner(x) { return x + helper(); }); }\n', 'function outer(a) { return a.map(function inner(x) { return x + helper2(); }); }\nfunction helper() { return 1; }\n', '--top', '5');
  assert.strictEqual(r.status, 0, r.stderr);
  const outer = r.json.top_changed[0];
  assert.strictEqual(outer.name, 'outer');
  assert.deepStrictEqual(outer.calls_added, ['helper2']);
  assert.deepStrictEqual(outer.calls_removed, ['helper']);
});

test('the syntax of current code — class fields, private names, optional chaining, arrows — is read like any other', () => {
  const source = [
    'class Query {',
    '  cache = {};',
    '  #secret = "s";',
    '  sign(params) { return params?.token ?? this.#secret; }',
    '  static make = () => new Query();',
    '}',
    'const fetchToken = async (url) => (await fetch(url))?.headers?.get("authorization");',
    '',
  ].join('\n');
  const r = diff('', source, '--top', '5');
  assert.strictEqual(r.status, 0, r.stderr);
  assert.strictEqual(r.json.totals.old_functions, 0);
  // sign, the arrow of the static field, fetchToken — no function is lost to the parser
  // sign, the arrow of the `make` field, fetchToken — no function is lost to the parser
  assert.deepStrictEqual(r.json.top_added.map((a) => a.name).sort(), ['fetchToken', 'make', 'sign'].sort());
  assert.ok(r.json.top_added.every((a) => !/^<anonymous/.test(a.name)), 'each has a name');
  assert.ok(r.json.top_added.some((a) => a.name === 'sign' && a.keyword_shift >= 1), 'the method is named after its key, and its security word counted');
});

test('a file that is not JavaScript as written: exit 1 with the place, to stderr; no report on stdout', () => {
  const r = diff(OLD, 'function f(a) {\n  return a + ;\n}\n');
  assert.strictEqual(r.status, 1);
  assert.match(r.stderr, /^function_diff: .*new\.js — not JavaScript as written — /m);
  assert.match(r.stderr, /line 2, column \d+/);
  assert.doesNotMatch(r.stderr, /^\s+at /m, 'a reason, not a stack');
  assert.strictEqual(r.json, null);
  const missing = spawnSync(process.execPath, [TOOL, path.join(os.tmpdir(), 'no-such-old.js'), path.join(os.tmpdir(), 'no-such-new.js')], { encoding: 'utf8' });
  assert.strictEqual(missing.status, 1);
  assert.match(missing.stderr, /cannot read/);
});

test('usage is 1: nothing given, and what is wrong is named (the 1.9.7 review: `--top abc`, `--output` without a file and an unknown option were passed over in silence)', () => {
  const bare = spawnSync(process.execPath, [TOOL], { encoding: 'utf8' });
  assert.strictEqual(bare.status, 1);
  assert.match(bare.stderr, /^Usage: function_diff\.js/m);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fdiff-cli-'));
  try {
    const a = path.join(dir, 'a.js');
    fs.writeFileSync(a, 'function sign(x) { return x; }\n');
    for (const [args, expected] of [
      [['--top', 'abc'], /--top needs a whole number of 1 or more, not abc/],
      [['--top', '0'], /whole number of 1 or more, not 0/],
      [['--top', '-3'], /whole number of 1 or more, not -3/],
      [['--top', '2.7'], /whole number of 1 or more, not 2\.7/],
      [['--top'], /--top needs a whole number/],
      [['--output'], /--output needs a file/],
      [['--json', 'r.json'], /unknown option --json/],
    ]) {
      const r = spawnSync(process.execPath, [TOOL, a, a, ...args], { encoding: 'utf8' });
      assert.strictEqual(r.status, 1, `${args.join(' ')}: ${r.stderr}`);
      assert.match(r.stderr, expected, args.join(' '));
      assert.ok(!/^[^\n]*node:fs/m.test(r.stderr), 'a reason, not a stack');
    }
    // an output that cannot be written: said, and the report is not lost on stdout either
    const r = spawnSync(process.execPath, [TOOL, a, a, '--output', path.join(dir, 'no-such-dir', 'r.json')], { encoding: 'utf8' });
    assert.strictEqual(r.status, 1);
    assert.match(r.stderr, /cannot write .*r\.json/);
    assert.match(r.stderr, /did the report print|ENOENT/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
