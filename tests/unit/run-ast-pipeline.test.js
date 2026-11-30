'use strict';
// run_ast_pipeline on real inputs. Six things are pinned:
//   1. behaviour is kept: the cleaned file does what its input does (stdout, compared) — on the
//      bundles of the collection, among them the ones written in the syntax of current code that
//      the pipeline could not read before v1.9.4 (`?.`, `??`, class fields, BigInt: every webpack 5
//      chunk runtime), and with the chunk files a bundle loads while it runs
//   2. every pass has a sample it is held to: it changes what it should, leaves what it must, and
//      the file still runs as it did (until v1.9.4 nine of the twelve passes had no test at all)
//   3. comments are kept: every comment of a file that has them in every place a reader meets them
//      is still in the cleaned file
//   4. what is refused, and how: not JavaScript as written; the hashbang of a script; an ES module
//   5. the documented chain holds — webcrack (recover_string_table.js) then this pipeline — on
//      real javascript-obfuscator output
//   6. crashes and silent breakage that must not come back. v1.8.7: "Numeric literal whose value is
//      negative". v1.9.4, found on bundles from installed packages once they could be read: a table
//      member that held an object was printed as `[object Object]` and the file written with exit
//      0; a one-line function called with an argument named like its parameter never finished;
//      four such functions deep exhausted the memory; `-(0)` could not be printed; `-Infinity`
//      came out as `-1 / 0`. A file whose printed text does not read back as the tree that was
//      printed is refused now, before it exists.
// MUTATOR_TOOL=<path> swaps the tool under test.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { createRequire } = require('module');
const { pathToFileURL } = require('url');

const TOOL = process.env.MUTATOR_TOOL || path.join(__dirname, '..', '..', 'scripts', 'run_ast_pipeline.js');
const RECOVER = path.join(__dirname, '..', '..', 'scripts', 'recover_string_table.js');
const SHIM = path.join(__dirname, '..', 'helpers', 'page-shim.js');
const MISPRINT = path.join(__dirname, '..', 'helpers', 'misprint-astring.js');
const FIX = path.join(__dirname, '..', 'fixtures');
const ST = path.join(FIX, 'static-toolchain');
const OPT = { timeout: 120000 };

// the cleaned file is written under a new directory every time
function clean(input, ...args) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ast-'));
  const output = path.join(dir, fs.existsSync(input) && /\.mjs$/.test(input) ? 'cleaned.mjs' : 'cleaned.js');
  const r = spawnSync(process.execPath, [TOOL, input, output, ...args], { encoding: 'utf8', timeout: 40000, maxBuffer: 64 * 1024 * 1024 });
  // not `...r`: a spawnSync result carries an `output` field of its own (null here), and it would
  // silently replace the cleaned file's path
  return { dir, output, status: r.status, signal: r.signal, stdout: r.stdout, stderr: r.stderr, report: () => { const m = /\{\n[\s\S]*\}\s*$/.exec(r.stderr); return m ? JSON.parse(m[0]) : null; } };
}
function run(file, cwd, env) {
  return spawnSync(process.execPath, [file], { encoding: 'utf8', timeout: 20000, cwd, env: env ? { ...process.env, ...env } : process.env });
}
function onThePage(dir, upFront) {
  return upFront.length > 1
    ? spawnSync(process.execPath, [SHIM], { encoding: 'utf8', timeout: 40000, env: { ...process.env, PAGE_DIR: dir, PAGE_ORDER: upFront.join(',') } })
    : spawnSync(process.execPath, ['-r', SHIM, path.join(dir, upFront[0])], { encoding: 'utf8', timeout: 40000, env: { ...process.env, PAGE_DIR: dir } });
}
const rm = (t, dir) => t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

// input and cleaned file run the same way; their stdout must be the same, and not empty
function assertSameOutput(t, r, before, after, what) {
  rm(t, r.dir);
  assert.strictEqual(r.status, 0, r.stderr);
  assert.strictEqual(before.status, 0, before.stderr);
  assert.strictEqual(after.status, 0, after.stderr);
  assert.strictEqual(after.stdout, before.stdout, what);
  assert.ok(after.stdout.trim().length > 0, 'the input produced something to compare');
}

// 1. behaviour — real input → what it must keep doing. 'program' files print when run; 'lib'
// files export helpers, so their exports are called instead (a library prints nothing to compare)
const LIB_PROBE = (file) => ['--eval', `const m = require(${JSON.stringify(file)}); console.log(JSON.stringify([m.route('x'), m.header('T'), m.classify({ ready: 1, ghost: 0 }), m.MESSAGES, typeof m.header]))`];
const PROBE = {
  'terser-5.minified.js': LIB_PROBE,
  'packer-62.js': LIB_PROBE,
  'webpack-5.development.js': (file) => [file],
  'browserify-17.js': (file) => [file],
};
for (const name of Object.keys(PROBE)) {
  test(`cleaning keeps behaviour: ${name}`, OPT, (t) => {
    const input = path.join(ST, name);
    const r = clean(input);
    const before = spawnSync(process.execPath, PROBE[name](input), { encoding: 'utf8', timeout: 20000 });
    const after = spawnSync(process.execPath, PROBE[name](r.output), { encoding: 'utf8', timeout: 20000 });
    assertSameOutput(t, r, before, after);
    // the probe reached the helpers: their strings are in what the input produced
    assert.ok(before.stdout.includes('/api/v2/') || before.stdout.includes('api.example.test'), before.stdout.slice(0, 120));
  });
}

// The bundles built here in the syntax of current code, and the two written to be hard on a
// tokenizer. Until v1.9.4 the parser behind the pipeline read up to ES2019, and the two modern ones
// were refused (webpack 5, `target: ['web', 'es2022']`: optional chaining, `??` and the logical
// assignments, class fields, private names, a static block, BigInt, `for await`, regexes with the
// `d` flag). Each prints what its source prints; the cleaned file must print the same
const MODERN = [
  { name: 'webpack-5.modern.js', source: 'srcmodern/entry.js' },
  // unminified: the passes have work to do inside the new syntax
  { name: 'webpack-5.modern.development.js', source: 'srcmodern/entry.js', folds: true },
  { name: 'webpack-5.scanner.js', source: 'srct/entry.js' },
  { name: 'webpack-5.scanner.development.js', source: 'srct/entry.js' },
];
for (const modern of MODERN) {
  const { name, source, folds } = modern;
  test(`cleaning keeps behaviour: ${name} (built here from ${source})`, OPT, (t) => {
    const input = path.join(ST, name);
    const r = clean(input);
    assertSameOutput(t, r, run(input), run(r.output));
    assert.strictEqual(run(r.output).stdout, run(path.join(ST, source)).stdout, 'what the source prints');
    if (folds) assert.ok((r.report().stats['fold-constants'] || 0) > 0, 'constants were folded inside the new syntax: %s', JSON.stringify(r.report().stats));
  });
}
// the two of them the pipeline of 1.9.3 could not read at all: it refused them with the boundary said
test('the modern bundles were refused before v1.9.4 — the fixtures themselves carry the syntax the old parser could not read', OPT, () => {
  for (const name of ['webpack-5.modern.js', 'webpack-5.modern.development.js']) {
    const text = fs.readFileSync(path.join(ST, name), 'utf8');
    assert.match(text, /\?\./, `${name}: optional chaining`);
    assert.match(text, /\?\?/, `${name}: nullish coalescing or a logical assignment`);
    assert.match(text, /#[a-z]/, `${name}: a private name`);
    assert.match(text, /\d+n\b/, `${name}: a BigInt literal`);
  }
});

// a bundle that loads chunk files while it runs: cleaned, it must load them as it did. The files
// loaded up front are cleaned; the chunk files are copied as they are. (runtime-webpack-5 is the set
// of v1.9.2 on which the pipeline first refused: its runtime is all `?.`)
const PAGES = [
  { dir: 'split-webpack-5', upFront: ['main.js'], rest: ['lazy-a.js', 'lazy-b.js'] },
  { dir: 'runtime-webpack-5', upFront: ['runtime.js', 'main.js'], rest: ['225.js', 'lazy-a.js', 'lazy-b.js'] },
  { dir: 'dev-webpack-5', upFront: ['main.js'], rest: ['lazy-a.js', 'lazy-b.js'] },
];
for (const page of PAGES) {
  test(`cleaning keeps behaviour: ${page.dir} with its chunk files (page played by the shim)`, OPT, (t) => {
    const original = path.join(ST, page.dir);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ast-page-'));
    rm(t, dir);
    for (const name of page.upFront) {
      const r = clean(path.join(original, name));
      rm(t, r.dir);
      assert.strictEqual(r.status, 0, `${name}: ${r.stderr}`);
      fs.copyFileSync(r.output, path.join(dir, name));
    }
    for (const name of page.rest) fs.copyFileSync(path.join(original, name), path.join(dir, name));
    const before = onThePage(original, page.upFront);
    const after = onThePage(dir, page.upFront);
    assert.strictEqual(before.status, 0, before.stderr);
    assert.strictEqual(after.status, 0, after.stderr);
    assert.ok(/script tag\(s\) attached/.test(before.stderr), 'chunks were asked for');
    assert.strictEqual(after.stdout, before.stdout);
    assert.match(after.stderr, new RegExp(`page-shim: ${page.rest.length} script tag\\(s\\) attached`), 'the cleaned bundle loaded every chunk file');
  });
}

// 2. every pass, on a sample written for it. `stats` are exact counts; `has` / `hasNot` are read
// in the cleaned text. Each sample prints one line that says whether it still runs as it did
const SAMPLES = [
  { pass: 'normalize-literals', source: [
      'const a = !!"x", b = ~2, c = typeof "s", d = void 0, e = +"42", f = !0;',
      'const g = -(0), h = typeof 5n, i = "4" * 2 - -1;',
      'console.log(a, b, c, d === undefined, e, f, Object.is(g, -0), h, i);',
    ], out: 'true -3 string true 42 true true bigint 9', least: 7, has: ['const g = -0'] },
  { pass: 'fold-constants', source: [
      'const a = 1 + 2, b = "a" + "b", c = 5n + 3n, d = null ?? "d", e = 0 ?? "no", f = undefined || "or", k = 2 ** 3;',
      'let g;',
      'console.log(a, b, c, d, e, f, k);',
      'try { g = 5n + 1; } catch (err) { console.log(err.constructor.name); }',
      // nothing here may be folded: each would change what runs
      'let x = 1, y = [];',
      'console.log(x === 1 ? "one" : "other", [] == false, x++ + 1);',
    ], out: '3 ab 8n d 0 or 8\nTypeError\none true 2', least: 6, has: ['g = 5n + 1;'], hasNot: ['6n'] },
  { pass: 'if-prune', source: [
      'const log = [];',
      'if (true) log.push("t1");',
      'if (false) log.push("never"); else log.push("else");',
      'if (1 === 1) { log.push("eq"); }',
      'if (!0) log.push("not0");',
      'if (log.length) log.push("kept");',
      'console.log(log.join(","));',
    ], out: 't1,else,eq,not0,kept', exact: 4, hasNot: ['never'] },
  { pass: 'conditional-prune', source: [
      'const a = 1 < 2 ? "yes" : "no", b = 0 ? 1 : 2, c = "x" ? "truthy" : "falsy", d = [] ? 1 : 2;',
      'console.log(a, b, c, d);',
    ], out: 'yes 2 truthy 1', exact: 4 },
  { pass: 'sequence-split', source: [
      'let n = 0;',
      'function bump() { n += 1; return n; }',
      'bump(), bump();',
      // inside a function — where an obfuscator puts its sequences: until v1.9.4 the pass did not enter one
      'function twice() { bump(), bump(); }',
      'for (let i = 0; i < 1; i++) { twice(), twice(); }',
      'switch (1) { case 1: bump(), bump(); break; }',
      'try { bump(), bump(); } catch (e) {}',
      'const r = (bump(), bump(), n);',
      'console.log(n, r);',
    ], out: '12 12', exact: 5 },
  { pass: 'string-array-inline', source: [
      'const T = ["alpha", "beta", "gamma"];',
      'function f(i) { return T[i]; }',
      'const U = ["x"]; U[0] = "y";',
      // a parameter of the same name as the table: not the table
      'function g(T) { return T[0]; }',
      'console.log(f(1), T[2], T[3], U[0], g(["shadow"]));',
    ], out: 'beta gamma undefined y shadow', exact: 1, has: ['"gamma", T[3], U[0]'] },
  { pass: 'object-map-inline', source: [
      'const M = { n: 3, s: "str", flag: true, zero: 0, list: [1, 2], opts: { deep: 1 }, self: null };',
      'const N = { k: 1 }; N.k = 2;',
      'function h(M) { return M.n; }',
      // a member that holds an object was printed as `[object Object]`, and the file written
      'console.log(M.n, M.s, M["flag"], M.zero, M.list.join(""), JSON.stringify(M.opts), String(M.self), N.k, h({ n: 99 }));',
    ], out: '3 str true 0 12 {"deep":1} null 2 99', exact: 5, hasNot: ['[object Object]'] },
  { pass: 'proxy-inline', source: [
      'function add(a, b) { return a + b; }',
      'function twice(a) { return add(a, a) + add(a, a); }',
      'function quad(a) { return twice(twice(a)); }',
      'function ping(a) { return pong(a) + 1; }',
      'function pong(a) { return ping(a) * 2; }',
      'function inc(a) { return a + 1; }',
      'function first(a, b) { return b.concat(a); }',
      'function lazy(a, b) { return a && b; }',
      'function inner() { function inc(a) { return a * 2; } return inc(4); }',
      'function extra(a) { return a * 3; }',
      'function spread(a) { return a - 1; }',
      'const a = 10;',
      'const calls = [0, 0];',
      'const x = () => { calls[0] += 1; return "x"; };',
      'const y = () => { calls[1] += 1; return "y"; };',
      // `lazy(1, /2/)`, not `lazy(1, 2)`: a regular-expression literal cannot be folded away, so
      // the inlining stays visible in the text — `lazy(1, 2)` was written here until v1.10.2,
      // when the fold began to run once more after the passes that put literals in place
      'console.log(quad("ab").length, inc(a), inner(), extra(5, x()), JSON.stringify(spread(...[7])), lazy(1, /2/));',
      'console.log(JSON.stringify(first(x(), y())), JSON.stringify(calls), lazy(x(), y()), JSON.stringify(calls));',
    ], out: '32 11 8 15 6 /2/\n"yx" [2,1] y [3,2]', least: 4, has: ['a + 1', '1 && /2/'] },
  { pass: 'switch-loop-unroll', source: [
      'function work(x) {',
      '  var out = [];',
      '  var state = "0";',
      '  while (true) {',
      '    switch (state) {',
      '      case "0": out.push("a" + x); state = "1"; break;',
      '      case "1": out.push("b"); state = "2"; break;',
      '      case "2": out.push(out.join("-")); return out.length;',
      '    }',
      '  }',
      '}',
      'console.log(work(1));',
    ], out: '3', exact: 1 },
  // a case that leaves by another way — the next state assigned inside an `if` — or a state that
  // comes round again: which state is next is not for the pass to know; the loop stays, and runs
  { pass: 'switch-loop-unroll', source: [
      'function choice(x, state) {',
      '  var out = [];',
      '  while (true) {',
      '    switch (state) {',
      '      case "a": if (x) { state = "b"; } else { state = "c"; } break;',
      '      case "b": out.push("b"); return out.join("");',
      '      case "c": out.push("c"); return out.join("");',
      '    }',
      '  }',
      '}',
      'function round(start) {',
      '  var seen = [], state = start, guard = 0;',
      '  while (true) {',
      '    switch (state) {',
      '      case "x": seen.push("x"); state = "y"; guard += 1; break;',
      '      case "y": if (guard > 2) return seen.length; state = "x"; break;',
      '    }',
      '  }',
      '}',
      'console.log(choice(true, "a"), choice(false, "a"), round("x"));',
    ], out: 'b c 3', exact: 0, has: ["state = \"b\""] },
  { pass: 'computed-to-static', source: [
      // an object that is not a constant table (that pass would fold it first): made at run time
      'const o = JSON.parse(\'{ "k": 1, "not an id": 2, "if": 3 }\');',
      'console.log(o["k"], o["if"], o["not an id"], o["k" + ""], o[1 + 1]);',
    ], out: '1 3 2 1 undefined', exact: 3, has: ['o.k, o.if, o["not an id"], o.k, o[2]'] },
  { pass: 'runtime-opcode-labels', labels: { label_map: [{ pattern: 'Z.$[5]', label: 'OP_FIVE' }, { pattern: 'Z.$[7]', label: 'OP_SEVEN' }] }, source: [
      'const Z = { $: [] };',
      'Z.$[5] = function (v) { return v * 5; };',
      'Z.$[7] = function (v) { return v * 7; };',
      'console.log(Z.$[5](2), Z.$[7](3));',
    ], out: '10 21', exact: 4, has: ['OP_FIVE(2)', 'OP_SEVEN(3)'], reading: true },
  { pass: 'empty-prune', source: [
      'if (false) { console.log("no"); }',
      ';;;',
      '{ }',
      'console.log("yes");',
    ], out: 'yes', exact: 5, hasNot: ['"no"'] },
];
for (const sample of SAMPLES) {
  test(`the pass "${sample.pass}": its sample is changed as meant, and runs as it did`, OPT, (t) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ast-pass-'));
    rm(t, dir);
    const input = path.join(dir, 'sample.js');
    const labels = path.join(dir, 'labels.json');
    fs.writeFileSync(input, sample.source.join('\n') + '\n');
    if (sample.labels) fs.writeFileSync(labels, JSON.stringify(sample.labels));
    const before = run(input);
    assert.strictEqual(before.status, 0, before.stderr);
    const r = clean(input, ...(sample.labels ? ['--labels', labels] : []));
    rm(t, r.dir);
    // a one-line function called with an argument of the same name never finished (estraverse
    // re-entered what replaced a node): the tool must come back
    assert.ok(r.signal == null, `the tool was killed (${r.signal}); it did not finish`);
    assert.strictEqual(r.status, 0, r.stderr);
    const after = run(r.output);
    assertSameOutput(t, r, before, after);
    if (sample.out !== undefined) assert.strictEqual(after.stdout.trim(), sample.out);
    const text = fs.readFileSync(r.output, 'utf8');
    for (const needle of sample.has || []) assert.ok(text.includes(needle), `the cleaned file has ${JSON.stringify(needle)}:\n${text.slice(0, 600)}`);
    for (const needle of sample.hasNot || []) assert.ok(!text.includes(needle), `the cleaned file must not have ${JSON.stringify(needle)}:\n${text.slice(0, 600)}`);
    const count = r.report().stats[sample.pass] || 0;
    if (sample.exact !== undefined) assert.strictEqual(count, sample.exact, `how often ${sample.pass} ran (${JSON.stringify(r.report().stats)})`);
    else assert.ok(count >= sample.least, `how often ${sample.pass} ran: ${count} (at least ${sample.least}; ${JSON.stringify(r.report().stats)})`);
    if (sample.reading) assert.match(r.stderr, /for reading/, 'labels are names put in for reading: it says so');
  });
}

test('the last three passes in isolation are the same as all twelve together: every pass keeps the file runnable', OPT, (t) => {
  // a file that exercises all of them at once, printed after each pass: the read-back check runs
  // after the passes named, so each combination is checked on its own
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ast-all-'));
  rm(t, dir);
  const input = path.join(dir, 'all.js');
  fs.writeFileSync(input, [
    '/*! banner */',
    'const T = ["one", "two"], M = { k: "v" };',
    'function inc(a) { return a + 1; }',
    'const log = [];',
    'var state = 0;',
    'while (true) {',
    '  switch (state) {',
    '    case 0: log.push(T[0], M.k, inc(1), 1 - 3, -(1 / 0) === -(1 / 0), (true ? "t" : "f")); state = 1; break;',
    '    case 1: log.push(Object["keys"](M).join("")); break;',
    '  }',
    '  break;',
    '}',
    'if (false) log.push("no");',
    'log.push(1), log.push(2);',
    'console.log(log.join("|"));',
    ';',
  ].join('\n') + '\n');
  const names = ['normalize-literals', 'fold-constants', 'if-prune', 'conditional-prune', 'sequence-split', 'string-array-inline', 'object-map-inline', 'proxy-inline', 'switch-loop-unroll', 'computed-to-static', 'runtime-opcode-labels', 'empty-prune'];
  const want = run(input).stdout;
  for (const passes of [names.join(','), names.slice(0, 5).join(','), names.slice(5, 8).join(','), names.slice(8).join(',')]) {
    const r = clean(input, '--passes', passes);
    rm(t, r.dir);
    assert.strictEqual(r.status, 0, `${passes}: ${r.stderr}`);
    assert.strictEqual(run(r.output).stdout, want, passes);
  }
});

// 3. comments. Every comment of this file — in each place a reader meets them — must still be in
// the cleaned file; the directive stays the first statement; what it prints does not change
const COMMENTED = [
  '/*! banner at the top */',
  '// a line before the first statement',
  "'use strict'; // trailing on the directive line",
  '/* a license,',
  '   in three lines */',
  'function alpha() {',
  '  // inside a function, before its body',
  '  const x = 1; // after a statement',
  '  // after the last statement of the block',
  '}',
  'const table = {',
  '  // before a property',
  '  "one": function () {',
  '    // in a value that is a function, before its return',
  '    return 1;',
  '  }, // after a property',
  '  "two": /* between a key and a value that is not a function */ 2,',
  '};',
  'switch (0) {',
  '  // before a case',
  '  case 0:',
  '    // inside the case',
  '    alpha();',
  '    break;',
  '  // between cases',
  '  default:',
  '    break;',
  '}',
  'class K {',
  '  // a member\'s comment',
  '  m() {}',
  '  static {',
  '    // in a static block',
  '  }',
  '  // at the end of the class body',
  '}',
  'const empty = () => {',
  '  // nothing here',
  '};',
  'empty();',
  'function strictCheck() { try { undeclared = 1; return "sloppy"; } catch (err) { return "strict"; } }',
  'console.log(/* inline, inside a call */ "done", /* a second inline */ 1, strictCheck());',
  '/* at the very end */',
];
test('comments: every comment is kept, the directive stays first, and the file runs as it did', OPT, (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ast-comments-'));
  rm(t, dir);
  const input = path.join(dir, 'commented.js');
  fs.writeFileSync(input, COMMENTED.join('\n') + '\n');
  const before = run(input);
  const r = clean(input);
  rm(t, r.dir);
  assertSameOutput(t, r, before, run(r.output));
  assert.match(before.stdout, /done 1 strict/, 'the input is a strict-mode file that prints its line');
  const text = fs.readFileSync(r.output, 'utf8');
  const flat = (s) => s.replace(/\s+/g, ' ').trim();
  const flatText = flat(text);
  const comments = [];
  require('acorn').parse(fs.readFileSync(input, 'utf8'), { ecmaVersion: 'latest', sourceType: 'script', onComment: comments });
  assert.ok(comments.length >= 20, `${comments.length} comments in the sample`);
  const missing = comments.filter((c) => !flatText.includes(flat(c.value))).map((c) => flat(c.value));
  assert.deepStrictEqual(missing, [], 'every comment is in the cleaned file');
  assert.ok(text.startsWith('/*! banner at the top */\n'), 'the first line is the banner, as written');
  // as written, not trimmed and re-spaced by the printer
  assert.ok(text.includes('/* a license,\n   in three lines */'), 'a block over several lines keeps its shape, as far under `/*` as it stood');
  assert.ok(text.includes("'use strict';\n// trailing on the directive line"), 'a comment after a statement stands after it');
  // a comment that stood before a function's value is the first thing in it
  assert.match(text, /"one": function \(\) \{\n\s+\/\/ in a value that is a function, before its return/);
  assert.strictEqual(r.report().comments, comments.length, 'the report counts them');
});
test('comments: the module banners of an unminified webpack build stay with their module (what a real build is read by)', OPT, (t) => {
  const input = path.join(ST, 'dev-webpack-5', 'main.js');
  const r = clean(input);
  rm(t, r.dir);
  assert.strictEqual(r.status, 0, r.stderr);
  const text = fs.readFileSync(r.output, 'utf8');
  const raw = fs.readFileSync(input, 'utf8');
  // webpack writes a banner between a module's key and its factory: `/*!*…*!\n  !*** ./src/x.mjs ***!\n  \*…*/`
  const banners = [...raw.matchAll(/!\*\*\* (\.\/[^\s]+) \*\*\*!/g)].map((m) => m[1]);
  assert.ok(banners.length >= 3, `${banners.length} module banners in the build`);
  // the entry module has its banner and no key of its own (webpack inlines it after the map)
  const keyed = new Set(banners.filter((module) => text.includes(`"${module}"`)));
  assert.ok(keyed.size >= 2, `${keyed.size} modules with a key and a banner`);
  for (const module of keyed) {
    // each banner opens the module whose key stands above it — after that key, before the next
    // module's key; not under the next module's key, where "what follows the entry" would put it
    const key = text.indexOf(`"${module}"`);
    const banner = text.indexOf(`!*** ${module} ***!`);
    const nextKey = Math.min(...[...new Set(banners)].filter((other) => other !== module).map((other) => { const at = text.indexOf(`"${other}"`, key + 1); return at < 0 ? Infinity : at; }));
    assert.ok(key > 0 && banner > key && banner < nextKey, `the banner of ${module} opens its own module: key at ${key}, banner at ${banner}, next key at ${nextKey}`);
  }
});

// 4. refusals and kinds
test('not JavaScript as written: refused with the place, not a stack trace; nothing written', OPT, (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ast-syntax-'));
  rm(t, dir);
  for (const [name, text, where] of [
    ['cut.js', 'const a = 1;\nconst b = ;\nconst c = 3;\n', /line 2, column 11\)/],
    ['half.js', 'function f(a, b) {\n  return a + b;\n', /line 3, column 1\)/],
    ['page.html', '<!doctype html><script>var a = 1;</script>', /line 1, column \d+\)/],
    ['typed.ts', 'const n: number = 1;\nconsole.log(n);\n', /line 1, column \d+\)/],
  ]) {
    const input = path.join(dir, name);
    const output = path.join(dir, name + '.out');
    fs.writeFileSync(input, text);
    const r = spawnSync(process.execPath, [TOOL, input, output], { encoding: 'utf8', timeout: 20000 });
    assert.strictEqual(r.status, 1, `${name}: ${r.stderr}`);
    assert.match(r.stderr, /^run_ast_pipeline: cannot parse .* — /m, name);
    assert.match(r.stderr, where, `${name}: the place\n${r.stderr}`);
    assert.doesNotMatch(r.stderr, /node_modules\/acorn|^\s+at /m, 'a reason, not the parser\'s stack');
    assert.doesNotMatch(r.stderr, /up to ES2019/, 'the reason is not the old parser');
    assert.ok(!fs.existsSync(output), `${name}: nothing written`);
  }
});

test('a script that names its interpreter: the hashbang line is kept, and stays the first line', OPT, (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ast-shebang-'));
  rm(t, dir);
  const input = path.join(dir, 'tool.js');
  fs.writeFileSync(input, '#!/usr/bin/env node\nconst a = 6 * 7;\nconsole.log("the answer is", a);\n');
  const before = run(input);
  const r = clean(input);
  rm(t, r.dir);
  assert.strictEqual(r.status, 0, r.stderr);
  const text = fs.readFileSync(r.output, 'utf8');
  assert.ok(text.startsWith('#!/usr/bin/env node\n'), 'the hashbang, then a new line');
  assertSameOutput(t, r, before, run(r.output));
  assert.strictEqual(r.report().kind, 'script');
});

test('an ES module (import / export in it): cleaned as an ES module, with a word on how Node is to run it', OPT, (t) => {
  for (const name of ['esm-library-webpack-5.mjs', 'esm-output-webpack-5.mjs']) {
    const input = path.join(ST, name);
    const r = clean(input);
    rm(t, r.dir);
    assert.strictEqual(r.status, 0, `${name}: ${r.stderr}`);
    assert.ok(/\.mjs$/.test(r.output));
    // kind by what is in the file, not by its name: a file named .mjs without an import or an export
    // reads as a script, and is written as what it is
    assert.ok(['script', 'module'].includes(r.report().kind), r.report().kind);
    const load = (file) => spawnSync(process.execPath, ['--input-type=module', '--eval', `import * as m from ${JSON.stringify(pathToFileURL(file).href)}; console.log(JSON.stringify([Object.keys(m).sort(), Object.keys(m.default || {}).sort(), typeof m.default]));`], { encoding: 'utf8', timeout: 20000 });
    const before = load(input);
    const after = load(r.output);
    assert.strictEqual(before.status, 0, before.stderr);
    assert.strictEqual(after.status, 0, after.stderr);
    assert.strictEqual(after.stdout, before.stdout);
  }
  // the same text in a file named .js: written where it was asked, and said to be an ES module
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ast-esm-'));
  rm(t, dir);
  const input = path.join(dir, 'lib.mjs');
  const output = path.join(dir, 'lib.js');
  fs.writeFileSync(input, 'export const twice = (n) => n * 2;\n');
  const r = spawnSync(process.execPath, [TOOL, input, output], { encoding: 'utf8', timeout: 20000 });
  assert.strictEqual(r.status, 0, r.stderr);
  assert.ok(fs.existsSync(output));
  assert.match(r.stderr, /is an ES module \(import \/ export in it\) and so is the cleaned file/);
  assert.match(r.stderr, /ends in \.mjs, or a package\.json above it says "type": "module"/);
  assert.ok(!/is an ES module/.test(clean(path.join(ST, 'esm-library-webpack-5.mjs')).stderr), 'no such word when the name already ends in .mjs');
});

// 5. the documented chain

// where the subject's `require('webcrack')` lands: under the repo after `npm install` (the path the
// script is given), else in an npx cache. The first run of the Node 24 line of CI (v1.9.5) found
// this test skipped there with webcrack installed in the checkout: the npx cache was looked into
// first, and a missing cache directory meant "not found" — on every clean clone and every runner.
// It had run on the machine that writes these tests only because that machine has such a cache
function webcrackNodePath() {
  try {
    createRequire(path.join(__dirname, '..', '..', 'noop.js')).resolve('webcrack');
    return '';
  } catch (_err) { /* not under the repo: an npx cache, if there is one */ }
  let caches = [];
  try { caches = fs.readdirSync(path.join(os.homedir(), '.npm', '_npx')); } catch (_err) { return null; }
  for (const cache of caches) {
    const modules = path.join(os.homedir(), '.npm', '_npx', cache, 'node_modules');
    if (fs.existsSync(path.join(modules, 'webcrack', 'package.json'))) return modules;
  }
  return null;
}
function onSupportedNode() {
  const major = Number(process.versions.node.split('.')[0]);
  return major === 22 || major === 24;
}

test('the documented chain holds: recover_string_table.js → run_ast_pipeline.js, on real javascript-obfuscator output', { ...OPT, skip: !onSupportedNode() || webcrackNodePath() === null ? 'needs webcrack (optional dependency) on Node 22 or 24' : false }, (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ast-chain-'));
  rm(t, dir);
  const sample = path.join(FIX, 'recover-string-table', 'obfuscator-5.10.1-rc4-hardened.js');
  const decoded = path.join(dir, 'decoded.js');
  const nodePath = webcrackNodePath();
  const step1 = spawnSync(process.execPath, [RECOVER, sample, '--output', decoded], { encoding: 'utf8', timeout: 90000, env: nodePath ? { ...process.env, NODE_PATH: [nodePath, process.env.NODE_PATH].filter(Boolean).join(path.delimiter) } : process.env });
  assert.strictEqual(step1.status, 0, step1.stderr);
  const cleaned = path.join(dir, 'cleaned.js');
  const step2 = spawnSync(process.execPath, [TOOL, decoded, cleaned], { encoding: 'utf8', timeout: 60000 });
  assert.strictEqual(step2.status, 0, step2.stderr);
  const want = run(path.join(FIX, 'recover-string-table', 'source.js'));
  const got = run(cleaned);
  assert.strictEqual(got.status, 0, got.stderr);
  assert.strictEqual(got.stdout, want.stdout);
});

test('the read-back: a printer that prints one expression as another, or text that does not parse, is refused — nothing written', OPT, (t) => {
  // found twice on the way to v1.9.4 on bundles from installed packages (a literal spelled `1/0`
  // under a minus; a regex copied as an empty object), and now held: tests/helpers/misprint-astring.js
  // stands in for such a printer
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ast-readback-'));
  rm(t, dir);
  const input = path.join(dir, 'in.js');
  fs.writeFileSync(input, 'const a = 1, b = "1";\nfunction f(x) { if (x === b) return 2; return a; }\nconsole.log(f("1"));\n');
  for (const [mode, expected] of [
    ['eq', /does not read back as the tree that was printed — nothing is written — the statement at line 2 of the input\n  [^\n]*test\.operator: printed as "function f\(x\) \{\\n  if \(x == b\)/],
    ['nobraces', /does not read back as the tree that was printed — nothing is written — the statement at line 2 of the input\n  its text does not parse — Unexpected token \(line 2, column \d+\)/],
  ]) {
    const output = path.join(dir, `${mode}.js`);
    const r = spawnSync(process.execPath, ['-r', MISPRINT, TOOL, input, output], { encoding: 'utf8', timeout: 20000, env: { ...process.env, MISPRINT: mode } });
    assert.strictEqual(r.status, 1, `${mode}: ${r.stderr}`);
    assert.match(r.stderr, expected, mode);
    assert.doesNotMatch(r.stderr, /^\s+at /m, 'a reason, not a stack');
    assert.ok(!fs.existsSync(output), `${mode}: nothing written`);
  }
});

// 6. what must not come back
test('negative numbers survive constant folding: -5 is unary minus on 5, never a negative numeric literal', OPT, (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ast-neg-'));
  rm(t, dir);
  // what obfuscator.io emits once numbers are turned into arithmetic
  const input = path.join(dir, 'numbers.js');
  fs.writeFileSync(input, [
    'const a = 3 - 8;',
    'const b = -(2 * 3);',
    'const c = 0 - 0.5;',
    'const d = (0 - 1) / 0;',
    'const e = 0 / 0;',
    'const f = 0x11a - 0x3ff * 0x1;',
    'if (a < 0) { console.log(JSON.stringify([a, b, c, f, 1 === 1, -(2 - 5)])); console.log(String(d), String(e), d < 0, e !== e); }',
  ].join('\n'));
  const r = clean(input);
  rm(t, r.dir);
  assert.strictEqual(r.status, 0, r.stderr);
  assert.ok(fs.existsSync(r.output), 'an output file was written');
  const ran = run(r.output);
  assert.strictEqual(ran.status, 0, ran.stderr);
  const [json, rest] = ran.stdout.trim().split('\n');
  assert.deepStrictEqual(JSON.parse(json), [-5, -6, -0.5, -741, true, 3]);
  assert.strictEqual(rest, '-Infinity NaN true true');
  assert.ok(!/Numeric literal/.test(String(r.stderr)));
});
test('minus zero stays minus zero (1 / -0 is -Infinity), as `-(0)` and as `-0`', OPT, (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ast-mzero-'));
  rm(t, dir);
  const input = path.join(dir, 'mzero.js');
  fs.writeFileSync(input, 'const a = -(0), b = -0, c = 0 - 0;\nconsole.log(Object.is(a, -0), Object.is(b, -0), Object.is(c, -0), 1 / a, 1 / b, 1 / c);\n');
  // `-(0)` made the printer of the day refuse the tree ("Numeric literal whose value is negative")
  const r = clean(input);
  rm(t, r.dir);
  assertSameOutput(t, r, run(input), run(r.output));
  assert.strictEqual(run(r.output).stdout.trim(), 'true true false -Infinity -Infinity Infinity');
  assert.match(fs.readFileSync(r.output, 'utf8'), /const a = -0, b = -0, c = 0;/, 'printed as minus zero');
});
test('`-Infinity` under a folded expression is `-(1 / 0)`: on a real 1.7 MB bundle it printed as `-1 / 0`, another number', OPT, (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ast-neginf-'));
  rm(t, dir);
  const input = path.join(dir, 'neginf.js');
  fs.writeFileSync(input, 'const inf = 1 / 0;\nconst neg = -(1 / 0);\nconsole.log(neg === -inf, neg < 0, 1 / neg, String(neg), -inf === neg ? "equal" : "different");\n');
  const r = clean(input);
  rm(t, r.dir);
  assertSameOutput(t, r, run(input), run(r.output));
  assert.match(fs.readFileSync(r.output, 'utf8'), /-\(1 \/ 0\)/, 'parenthesised, as the tree says');
});

test('a file that still carries its string table is refused, with a pointer — nothing is written', OPT, (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ast-raw-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const sample = path.join(FIX, 'recover-string-table', 'obfuscator-5.10.1-rc4-hardened.js');
  const output = path.join(dir, 'cleaned.js');
  const r = spawnSync(process.execPath, [TOOL, sample, output], { encoding: 'utf8', timeout: 60000 });
  assert.strictEqual(r.status, 1, r.stderr);
  assert.match(r.stderr, /still carries a string table/);
  assert.match(r.stderr, /recover_string_table\.js/);
  assert.ok(!fs.existsSync(output));
});

test('--force: the tree is printed and parses; the warning says the result is for reading', OPT, (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ast-force-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const sample = path.join(FIX, 'recover-string-table', 'obfuscator-5.10.1-rc4-hardened.js');
  const r = clean(sample, '--force');
  rm(t, r.dir);
  assert.strictEqual(r.status, 0, r.stderr);
  assert.ok(fs.existsSync(r.output));
  assert.match(r.stderr, /for reading only/);
  assert.strictEqual(spawnSync(process.execPath, ['--check', r.output], { encoding: 'utf8' }).status, 0);
});

test('usage is 2; a missing file is 1 with the reason, and no output; an output that cannot be written is 1, said', OPT, () => {
  const usage = spawnSync(process.execPath, [TOOL], { encoding: 'utf8' });
  assert.strictEqual(usage.status, 2);
  assert.match(usage.stderr, /^Usage: run_ast_pipeline\.js/m);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ast-missing-'));
  const out = path.join(dir, 'o.js');
  try {
    const r = spawnSync(process.execPath, [TOOL, path.join(dir, 'none.js'), out], { encoding: 'utf8' });
    assert.strictEqual(r.status, 1);
    assert.match(r.stderr, /cannot read/);
    assert.ok(!fs.existsSync(out));
    // an output path in a directory that is not there
    const w = spawnSync(process.execPath, [TOOL, path.join(ST, 'srcmodern', 'entry.js'), path.join(dir, 'no-such-dir', 'o.js')], { encoding: 'utf8' });
    assert.strictEqual(w.status, 1, w.stderr);
    assert.match(w.stderr, /cannot write/);
    assert.doesNotMatch(w.stderr, /^\s+at /m, 'a reason, not a stack');
    // an unknown pass, once `--passes` names one
    const p = spawnSync(process.execPath, [TOOL, path.join(ST, 'srcmodern', 'entry.js'), path.join(dir, 'ok.js'), '--passes', 'fold-constants,no-such-pass'], { encoding: 'utf8' });
    assert.strictEqual(p.status, 2);
    assert.match(p.stderr, /Unknown pass: no-such-pass/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

// 7. the 1.9.7 review: behaviour is kept where it is easy to lose it. Each program below printed
// something else — or threw where the input did not — when cleaned by the 1.9.4 pipeline. Most
// were found by running random programs through the pipeline and comparing
// (tests/property/pipeline-behaviour.test.js holds the generator); the rest by asking, for each
// rewritten pass, what a pass could remove or reorder that the language still counts on
const EDGE = [
  { name: 'what a removed branch declares for the function around it: var', source: [
      'function f() { if (false) { var x = 1; } return "x:" + x; }',
      'if (0) { var y = 2; }',
      'for (let i = 0; i < 0; i++) { if (0) { var deep = 3; } }',
      'console.log(f(), "y:" + y, "deep:" + deep);',
    ], out: 'x:undefined y:undefined deep:undefined' },
  { name: 'what a removed branch declares for the function around it: a function, where the code is not strict', source: [
      'function f() { if (0) { function g() {} } return "g:" + g; }',
      'if (0) { function h() { var inner = 1; } }',
      'console.log(f(), "h:" + h);',
    ], out: 'g:undefined h:undefined' },
  { name: 'a function declared in a removed branch is bound to the block where the function says "use strict"', source: [
      'function f() { if (0) { function g() {} } try { return "g:" + g; } catch (e) { return e.constructor.name; } }',
      'function own() { "use strict"; if (0) { function m() {} } try { return "m:" + m; } catch (e) { return e.constructor.name; } }',
      'function nested() { if (0) { { "use strict"; function q() {} } } return "q:" + q; }',
      'console.log(f(), own(), nested());',
    ], out: 'g:undefined ReferenceError q:undefined' },
  { name: 'the same in a file that says "use strict" at its head: every function in it is strict', source: [
      '"use strict";',
      'function f() { if (0) { function g() {} } try { return "g:" + g; } catch (e) { return e.constructor.name; } }',
      'function deep() { if (0) { while (false) { if (0) { function h() {} } } } try { return "h:" + h; } catch (e) { return e.constructor.name; } }',
      'console.log(f(), deep());',
    ], out: 'ReferenceError ReferenceError' },
  { name: 'the same in an ES module — which is still written as an ES module', source: [
      'function f() { if (0) { function g() {} } try { return "g:" + g; } catch (e) { return e.constructor.name; } }',
      'export const answer = f();',
    ], module: true, out: 'ReferenceError' },
  { name: 'a function standing bare as a branch: bound in its own way, and left as it is', source: [
      'function f() { if (0) function g() {} ; try { return "g:" + g; } catch (e) { return e.constructor.name; } }',
      'function t() { if (1) function g() { return 3; } return "g():" + g(); }',
      'console.log(f(), t());',
    ], out: 'g:undefined g():3' },
  { name: 'a table declared after its first use: undefined, or the temporal dead zone, as the file has it', source: [
      'function f() { try { return T[0]; } catch (e) { return "T:" + e.constructor.name; } var T = ["a"]; }',
      'function g() { try { return M.k; } catch (e) { return "M:" + e.constructor.name; } const M = { k: 1 }; }',
      'function h() { try { return U[0]; } catch (e) { return "U:" + e.constructor.name; } function U() {} }',
      'console.log(f(), g(), h());',
    ], out: 'T:TypeError M:ReferenceError undefined' },
  { name: 'a table declared after a statement that runs: nothing of it is treated as a constant, and the file answers as it did', source: [
      'let side = 0;',
      'function before() { side += 1; return 0; }',
      'before();',
      'const T = ["a"], M = { k: "v" };',
      'const run = () => { try { return T[0] + M.k + T[side]; } catch (e) { return e.constructor.name; } };',
      'Object.defineProperty(M, "k", { get() { side += 1; return "got"; } });',
      'console.log(run(), side);',
    ], out: 'agotundefined 2' },
  { name: 'a string that was no directive does not become one: a `;` removed before "use strict", a branch without its if', source: [
      '; "use strict"; try { a1 = 1; out.push("top-sloppy"); } catch (e) { out.push("top-strict"); }',
      '"dir"; ; "use strict"; try { a2 = 1; out.push("second-sloppy"); } catch (e) { out.push("second-strict"); }',
      'function f() { if (true) "use strict"; try { a3 = 1; return "branch-sloppy"; } catch (e) { return "branch-strict"; } }',
      'function g() { if (true) { "use strict"; } try { a4 = 1; return "block-sloppy"; } catch (e) { return "block-strict"; } }',
      'function h() { if (0) { done = 1; } "use strict"; try { a5 = 1; return "after-sloppy"; } catch (e) { return "after-strict"; } }',
      'out.push(f(), g(), h()); console.log(out.join(","));',
    ], head: 'const out = [];', out: 'top-sloppy,second-sloppy,branch-sloppy,block-sloppy,after-sloppy' },
  { name: '`undefined` as a name of its own', source: [
      'function f(undefined) { return void 0; }',
      'const g = function (undefined) { return undefined || "or"; };',
      'function h(undefined) { return false ? 1 : undefined; }',
      'console.log(f(5), g(7), h(9));',
    ], out: 'undefined 7 9' },
  { name: 'a one-line function whose body reads a free name between its parameters, called with an argument that writes that name', source: [
      'let free = 3;',
      'function f0(a, b) { return a + free + b; }',
      'function f2(a, b) { return free + a * b; }',
      'function f1(a, b) { return free * 10 + a + b; }',
      'console.log(f0(30, (free = 9)), f2("5", (free = 9)), f1((free = 1), 2));',
    ], out: '48 54 13' },
  { name: 'a body with &&, || or ?? does not evaluate both arguments: a name that is not there must still throw', source: [
      'function f(a, b) { return a ?? b; }',
      'function g(a, b) { return a || b; }',
      'try { console.log(f(1, neverDeclared)); } catch (e) { console.log("f:" + e.constructor.name); }',
      'try { console.log(g(1, later)); } catch (e) { console.log("g:" + e.constructor.name); } let later = 2;',
    ], out: 'f:ReferenceError\ng:ReferenceError' },
  { name: 'what is still inlined, and answers the same: literals, names, an object with a valueOf, a getter in the body left with its call', source: [
      'let counter = 0;',
      'const obj = { valueOf() { counter += 10; return 1; } };',
      'const dep = { get v() { counter += 5; return 1; } };',
      'function add(a, b) { return a + b; }',
      'function via(a) { return dep.v + a; }',
      'function lazy(a, b) { return a ?? b; }',
      'console.log(add(obj, 2), via((dep.v, 4)), lazy(1, 2), lazy(null, "d"), counter);',
    ], out: '3 5 1 d 20' },
  { name: 'a flattened loop whose case declares a name another case reads is left alone; one whose names stay in their case is unrolled', source: [
      'function across() { var state = "a", log = []; while (true) { switch (state) {',
      '  case "a": let x = 1; state = "b"; break;',
      '  case "b": log.push("b" + x); return log.join("");',
      '} } }',
      'function local() { var log = []; var outer = 9; var state = "a"; while (true) { switch (state) {',
      '  case "a": const x = 1; let y = x + 1; log.push(y); state = "b"; break;',
      '  case "b": return log.join("") + outer;',
      '} } }',
      'try { console.log(across()); } catch (e) { console.log("across:" + e.constructor.name); }',
      'console.log(local());',
    ], out: 'across:ReferenceError\n29', unrolls: 1 },
];
for (const edge of EDGE) {
  test(`keeps behaviour: ${edge.name}`, OPT, (t) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ast-edge-'));
    rm(t, dir);
    const input = path.join(dir, edge.module ? 'edge.mjs' : 'edge.js');
    // an ES module prints what it exports; a script prints what it prints
    const textOf = (file) => spawnSync(process.execPath, edge.module
      ? ['--input-type=module', '--eval', `import(${JSON.stringify(pathToFileURL(file).href)}).then((m) => console.log(m.answer)).catch((e) => { console.error(e); process.exit(1); })`]
      : [file], { encoding: 'utf8', timeout: 20000 });
    fs.writeFileSync(input, [edge.head || '', ...edge.source].filter(Boolean).join('\n') + '\n');
    const before = textOf(input);
    assert.strictEqual(before.status, 0, before.stderr);
    const r = clean(input);
    rm(t, r.dir);
    if (edge.module) assert.ok(/\.mjs$/.test(r.output), 'an ES module is written as one');
    // what the test says the input prints is what the input prints
    assert.strictEqual(before.stdout.trim(), edge.out, 'the input');
    const after = textOf(r.output);
    assert.strictEqual(after.status, 0, after.stderr);
    assert.strictEqual(after.stdout, before.stdout);
  });
}

test('kept in line with what removes: the loop of the unrolled sample is unrolled (the other one of it is refused by its own rule)', OPT, (t) => {
  // two loops in one file: `across` must stay (it throws), `local` must open (one unroll)
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ast-edge-'));
  rm(t, dir);
  const input = path.join(dir, 'edge.js');
  fs.writeFileSync(input, EDGE[EDGE.length - 1].source.join('\n') + '\n');
  const r = clean(input, '--passes', 'switch-loop-unroll');
  rm(t, r.dir);
  const text = fs.readFileSync(r.output, 'utf8');
  assert.strictEqual(r.report().stats['switch-loop-unroll'], EDGE[EDGE.length - 1].unrolls, JSON.stringify(r.report().stats));
  // `local` came apart into a block per state; `across` is still a loop
  assert.match(text, /function local\(\) \{\n  var log = \[\];\n  var outer = 9;\n  \{\n    const x = 1;/, text.slice(text.indexOf('function local'), text.indexOf('function local') + 160));
  assert.match(text, /function across\(\) \{\n  var state = "a", log = \[\];\n  while \(true\) \{/);
});

test('comments: each comment exactly once — before a bare block at the top, in a function, in an if, and in a branch that is removed', OPT, (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ast-once-'));
  rm(t, dir);
  const input = path.join(dir, 'once.js');
  // block comments in the middle of a line, so that a line comment cannot swallow the rest
  fs.writeFileSync(input, [
    'const log = [];',
    'function done(v) { log.push(v); return false; }',
    '/* c1 */ { done("bare"); }',
    'function bare() { /* c2 */ { done("in-function"); } } bare();',
    'if (true) { /* c3 */ { done("then"); } }',
    'done("side");',
    'if (false) { /* c4 */ done("never"); }',
    'console.log(log.join(","));',
  ].join('\n') + '\n');
  const before = run(input);
  const r = clean(input);
  rm(t, r.dir);
  const after = run(r.output);
  assertSameOutput(t, r, before, after);
  assert.strictEqual(after.stdout.trim(), 'bare,in-function,then,side');
  const text = fs.readFileSync(r.output, 'utf8');
  for (const c of [1, 2, 3, 4]) {
    const count = (text.match(new RegExp(`c${c}\\b`, 'g')) || []).length;
    assert.strictEqual(count, 1, `comment ${c} is in the cleaned file ${count} times:\n${text}`);
  }
  // the comment of the removed branch stays with what takes the branch's place
  assert.match(text, /\/\* c4 \*\/\n;/);
});

test('wrong and destructive command lines are refused before anything is written', OPT, (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ast-cli-'));
  rm(t, dir);
  const input = path.join(dir, 'in.js');
  const original = 'const a = 6 * 7, b = 1 + 1;\nconsole.log("hi", a, b);\n';
  fs.writeFileSync(input, original);
  const runTool = (args) => spawnSync(process.execPath, [TOOL, ...args], { encoding: 'utf8', timeout: 20000 });
  // the output naming the input: until v1.9.7 this wrote the cleaned file over the input, exit 0
  const same = runTool([input, input]);
  assert.strictEqual(same.status, 2, same.stderr);
  assert.match(same.stderr, /the output is the input/);
  fs.symlinkSync(input, path.join(dir, 'link.js'));
  const viaLink = runTool([path.join(dir, 'link.js'), input]);
  assert.strictEqual(viaLink.status, 2, viaLink.stderr);
  fs.rmSync(path.join(dir, 'link.js'));
  assert.strictEqual(fs.readFileSync(input, 'utf8'), original, 'the input is as it was');
  // an option without its value, a value that is nothing, an option nobody knows: usage, said
  for (const [args, expected] of [
    [[input, 'o.js', '--passes'], /--passes needs a list of passes/],
    [[input, 'o.js', '--passes', ''], /--passes needs a list of passes/],
    [[input, 'o.js', '--labels'], /--labels needs a file/],
    [[input, 'o.js', '--json', 'report.json'], /unknown option --json/],
    [[input, 'o.js', '--extra'], /unknown option --extra/],
  ]) {
    const r = runTool(args);
    assert.strictEqual(r.status, 2, `${args.join(' ')}: ${r.stderr}`);
    assert.match(r.stderr, expected, args.join(' '));
    assert.doesNotMatch(r.stderr, /^\s+at /m, 'a reason, not a stack');
  }
  // a labels file that is not there, or not JSON: refused with the reason
  const none = runTool([input, 'o.js', '--labels', path.join(dir, 'none.json')]);
  assert.strictEqual(none.status, 1, none.stderr);
  assert.match(none.stderr, /cannot read the labels file/);
  fs.writeFileSync(path.join(dir, 'bad.json'), '{ not json');
  const bad = runTool([input, 'o.js', '--labels', path.join(dir, 'bad.json')]);
  assert.strictEqual(bad.status, 1, bad.stderr);
  assert.match(bad.stderr, /is not JSON/);
  // a label that is no name: said before anything is done about it
  fs.writeFileSync(path.join(dir, 'labels.json'), JSON.stringify({ label_map: [{ pattern: 'Z.$[5]', label: 'MY LABEL' }, { pattern: 'Z.$[6]', label: 'class' }] }));
  fs.writeFileSync(path.join(dir, 'z.js'), 'const Z = { $: [] };\nZ.$[5] = function (v) { return v * 5; };\nconsole.log(Z.$[5](2));\n');
  const z = path.join(dir, 'z.js');
  const zOut = path.join(dir, 'z.out.js');
  const labelled = runTool([z, zOut, '--labels', path.join(dir, 'labels.json')]);
  assert.strictEqual(labelled.status, 2, labelled.stderr);
  assert.match(labelled.stderr, /MY LABEL, class/);
  assert.ok(!fs.existsSync(zOut), 'nothing written');
  assert.ok(!fs.existsSync(path.join(dir, 'o.js')), 'nothing written by any of the refused calls');
});

// a file nobody here built, as installed with the pipeline's own packages: esprima's distribution
// file (webpack output, banner comments; kept as a dev dependency for this). Cleaned, it parses and
// tokenizes what the original does, to the same AST
const ESPRIMA_DIST = (() => { try { return createRequire(path.join(__dirname, '..', '..', 'noop.js')).resolve('esprima/dist/esprima.js'); } catch (_err) { return null; } })();
test('a bundle nobody here built: esprima\'s own dist file through the pipeline — it still parses, tokenizes, and reads modules as the bundle does', { ...OPT, skip: !ESPRIMA_DIST && 'esprima is not installed (dev dependency)' }, (t) => {
  const r = clean(ESPRIMA_DIST);
  rm(t, r.dir);
  assert.strictEqual(r.status, 0, r.stderr);
  const tree = require(r.output);
  const bundle = require(ESPRIMA_DIST);
  const sample = 'const re = /[{}"\']/g;\nconst t = `a${ { x: 1 }.x }b`;\n// comment\n/* block */\nlabel: for (const x of [1, 2]) { if (x) continue label; }\nfunction* g() { yield 1; }\n';
  // compared as JSON: as objects they differ in which copy of esprima made their node prototypes
  for (const options of [{ range: true, loc: true, comment: true, tokens: true }, { tolerant: true }, {}]) {
    assert.strictEqual(JSON.stringify(tree.parseScript(sample, options)), JSON.stringify(bundle.parseScript(sample, options)), JSON.stringify(options));
    assert.strictEqual(JSON.stringify(tree.tokenize(sample, options)), JSON.stringify(bundle.tokenize(sample, options)), 'tokenize ' + JSON.stringify(options));
    assert.strictEqual(JSON.stringify(tree.parseModule(sample, options)), JSON.stringify(bundle.parseModule(sample, options)), 'parseModule ' + JSON.stringify(options));
  }
  assert.deepStrictEqual(Object.keys(tree).sort(), Object.keys(bundle).sort());
  assert.ok(r.report().comments > 0, 'the bundle has banner comments, and they were kept');
});

// One run cleans as far as the pipeline can (v1.10.2). Until then two of fourteen real files
// changed on a second run: fold-constants ran before the passes that put literals in place (a
// messages table's string, put beside the string it was joined with, was left as
// `"service is ready" + ": "`), and proxy-inline collected what it might inline before it started
// (a one-line function whose body held a call of another was inlined only on a second run)
test('one run cleans as far as the pipeline can: a table string beside its neighbour is folded, and what is written is left alone by the next run', OPT, (t) => {
  const first = clean(path.join(ST, 'terser-5.minified.js'));
  rm(t, first.dir);
  assert.strictEqual(first.status, 0, first.stderr);
  const text = fs.readFileSync(first.output, 'utf8');
  assert.ok(text.includes('"service is ready: "'), 'the table\'s string and the string joined to it are one literal:\n' + text.slice(0, 600));
  assert.ok(!text.includes('"service is ready" + ": "'), 'not left as a join of two literals');
  const second = clean(first.output);
  rm(t, second.dir);
  assert.strictEqual(second.status, 0, second.stderr);
  assert.strictEqual(fs.readFileSync(second.output, 'utf8'), text, 'a second run changed the file');
});

test('what the pipeline writes over the collection, it leaves alone: a second run writes the same bytes', { timeout: 600000 }, (t) => {
  // every file of the collection a script can be asked for (not a build script or a configuration)
  const files = [];
  (function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(file);
      else if (/\.(js|mjs)$/.test(entry.name) && !/(?:^|\/)(?:build(?:-[a-z]+)?|[^/]*\.config)\.js$/.test(file)) files.push(file);
    }
  })(ST);
  assert.ok(files.length >= 90, `${files.length} files`);
  const changed = [];
  const refused = [];
  for (const file of files) {
    const first = clean(file);
    rm(t, first.dir);
    if (first.status !== 0) { refused.push(path.relative(ST, file)); continue; }   // a file that still carries its string table, by design
    const again = clean(first.output, '--force');
    rm(t, again.dir);
    if (again.status !== 0 || fs.readFileSync(again.output, 'utf8') !== fs.readFileSync(first.output, 'utf8')) changed.push(path.relative(ST, file));
  }
  t.diagnostic(`${files.length} files: ${files.length - refused.length} cleaned, ${refused.length} refused (by design), ${changed.length} changed by a second run`);
  assert.ok(refused.length < files.length / 4, `too many refused: ${refused.join(', ')}`);
  assert.deepStrictEqual(changed, []);
});
