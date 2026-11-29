'use strict';
// run_ast_pipeline.js on the syntax of current code — the shapes the random programs of
// tests/helpers/random-program.js do not make. Each program is run, cleaned and run again: what it
// prints, and how it fails, must be the same; and the cleaned text keeps the construct (the read-back
// of the pipeline holds the tree, this holds what the tree was written for).
// On a Node that cannot read one of them the pair fails alike — that is compared too; the pipeline
// itself reads them on every Node, acorn reads `ecmaVersion: latest`.
// MUTATOR_TOOL=<path> swaps the tool under test.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const TOOL = process.env.MUTATOR_TOOL || path.join(__dirname, '..', '..', 'scripts', 'run_ast_pipeline.js');
const OPT = { timeout: 120000 };

const CASES = [
  { name: 'using', file: 'using.js', text: 'function f() {\n  using res = { [Symbol.dispose]() { console.log("disposed"); }, read() { return 7; } };\n  console.log(res.read());\n}\nf();\n', keeps: /\busing res =/ },
  { name: 'await using', file: 'await-using.js', text: 'async function f() {\n  await using res = { [Symbol.asyncDispose]() { console.log("disposed"); }, read() { return 7; } };\n  console.log(res.read());\n}\nf();\n', keeps: /\bawait using res =/ },
  { name: 'a labelled block with using and break', file: 'labelled-using.js', text: 'label: { using x = null; break label; }\nconsole.log("out");\n', keeps: /label: \{\s*using x = null;\s*break label;\s*\}/ },
  { name: 'a v-flag regex', file: 'vflag.js', text: 'const re = /[\\q{abc|d}]/v;\nconsole.log(re.test("d"), re.test("x"));\n', keeps: /\[\\q\{abc\|d\}\]\/v/ },
  { name: 'a d-flag regex and duplicate group names', file: 'dflag.js', text: 'const re = /(?<y>a)|(?<y>b)/d;\nconst m = re.exec("b"); console.log(m.indices.groups.y, m[0]);\n', keeps: /\(\?<y>a\)\|\(\?<y>b\)\/d/ },
  { name: 'an import attribute', file: 'import-attribute.mjs', text: 'import data from "./data.json" with { type: "json" };\nconsole.log(data.a);\n', keeps: /with \{ type: "json" \}/, beside: { 'data.json': '{"a":1}\n' } },
  { name: 'export * as, with an attribute', file: 'export-star.mjs', text: 'export * as ns from "./data.json" with { type: "json" };\n', keeps: /export \* as ns from "\.\/data\.json" with \{ type: "json" \};/ },
  { name: 'private static field, method and accessor; #x in', file: 'private.js', text: 'class C { #m() { return 1; } static #s = 5; get #g() { return 2; } static has(o) { return #m in o; } }\nconsole.log(new C().m, C.has(new C()), C.has({}));\n', keeps: /get #g\(\)/ },
  { name: 'a static block, a computed getter, class fields', file: 'class.js', text: 'class A {\n  #x = 1;\n  static { A.kind = "A"; }\n  get [Symbol.toStringTag]() { return "A"; }\n  ["m" + 1]() { return this.#x; }\n}\nconsole.log(new A() instanceof A, A.kind, Object.prototype.toString.call(new A()), new A().m1());\n', keeps: /static \{/ },
  { name: 'for await', file: 'for-await.js', text: 'async function f() {\n  for await (const x of [1, 2]) console.log(x);\n}\nf();\n', keeps: /for await \(const x of/ },
  { name: 'BigInt operations', file: 'bigint.js', text: 'const a = 2n, b = a ** 3n, c = -a, d = !b, e = 10n / 3n;\nconsole.log(b, c, d, e, typeof a);\n', keeps: /2n/ },
  { name: 'numeric separators, binary and exponent literals', file: 'numbers.js', text: 'const a = 2_000n, b = 0b1010, c = 1_0.5e2, d = 1e3;\nconsole.log(a, b, c, d);\n', keeps: [/2_000n/, /0b1010/] },
  { name: 'new.target in a method, top-level await, import.meta', file: 'module.mjs', text: 'const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));\nconst o = { m() { return new.target; } };\nconsole.log(o.m(), typeof import.meta.url, await wait(1));\n', keeps: [/await wait\(1\)/, /new\.target/] },
  { name: 'a hashbang', file: 'hashbang.js', text: '#!/usr/bin/env node\nconsole.log("from a hashbang file");\n', keeps: /^#!\/usr\/bin\/env node\n/ },
  { name: 'a generator delegating with yield*', file: 'generator.js', text: 'function* inner() { yield 1; yield 2; }\nfunction* outer() { yield* inner(); yield 3; }\nconsole.log([...outer()].join(","));\n', keeps: [/yield\* inner\(\)/] },
];

// what a run says, without where it ran: status, stdout, the line of the error
function answer(file) {
  const r = spawnSync(process.execPath, [file], { encoding: 'utf8', timeout: 20000 });
  const line = (r.stderr || '').split('\n').find((l) => /Error/.test(l)) || '';
  return { status: r.status, stdout: r.stdout, error: line.replace(/file:\/\/\S+/g, '<file>').replace(/\/[^\s:,'"]+/g, '<file>') };
}

test('the pipeline cleans the syntax of current code and it behaves the same', OPT, (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'current-syntax-'));
  const compared = [];
  try {
    for (const c of CASES) {
      const file = path.join(dir, c.file);
      fs.writeFileSync(file, c.text);
      if (c.beside) for (const [name, text] of Object.entries(c.beside)) fs.writeFileSync(path.join(dir, name), text);
      const out = path.join(dir, c.file.replace(/(\.js|mjs)$/, '.out.$1'));
      const cleaned = spawnSync(process.execPath, [TOOL, file, out, '--force'], { encoding: 'utf8', timeout: 60000 });
      assert.strictEqual(cleaned.status, 0, `${c.name}: the pipeline refused or died — ${cleaned.stderr.split('\n').slice(0, 3).join(' | ')}`);
      const text = fs.readFileSync(out, 'utf8');
      for (const re of [].concat(c.keeps)) assert.match(text, re, `${c.name}: the cleaned text lost ${re}`);
      const before = answer(file);
      const after = answer(out);
      assert.deepStrictEqual(after, before, `${c.name}: the cleaned file answers otherwise`);
      compared.push(`${c.name}${before.status === 0 ? ` (${before.stdout.trim().split('\n').join(' / ').slice(0, 40)})` : ' (fails alike on this Node)'}`);
    }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  t.diagnostic(compared.join('; '));
});

test('a shape neither this Node nor acorn reads is refused with its place, not a stack', OPT, () => {
  // `accessor x = 1` (decorators): not in ECMAScript as acorn reads it — on this machine Node
  // 24 refuses it the same
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'current-syntax-'));
  try {
    const file = path.join(dir, 'accessor.js');
    fs.writeFileSync(file, 'class C {\n  accessor x = 1;\n}\nconsole.log(new C().x);\n');
    const out = path.join(dir, 'out.js');
    const r = spawnSync(process.execPath, [TOOL, file, out, '--force'], { encoding: 'utf8', timeout: 60000 });
    assert.strictEqual(r.status, 1, r.stderr);
    assert.match(r.stderr, /^run_ast_pipeline: cannot parse .* — Unexpected token \(line 2, column \d+\)/m);
    assert.doesNotMatch(r.stderr, /\n\s+at /);
    assert.strictEqual(fs.existsSync(out), false);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
