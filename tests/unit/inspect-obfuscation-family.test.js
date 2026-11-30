'use strict';
// inspect_obfuscation_family on REAL tool output. Used through the CLI (a child process) so that
// the same cases can be run against another build of the tool: asked to, they must fail on the
// code before v1.9.0, which answered "unknown" for every javascript-obfuscator sample under 500
// hex identifiers and never knew bundles at all.
// MUTATOR_TOOL=<path> swaps the tool under test.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawnSync } = require('child_process');

const TOOL = process.env.MUTATOR_TOOL || path.join(__dirname, '..', '..', 'scripts', 'inspect_obfuscation_family.js');
const FIX = path.join(__dirname, '..', 'fixtures');
const ST = path.join(FIX, 'static-toolchain');
const OPT = { timeout: 60000 };

function run(file, ...args) {
  return spawnSync(process.execPath, [TOOL, file, ...args], { encoding: 'utf8', timeout: 50000 });
}
const inspectPlain = (file) => {
  const r = run(file);
  assert.strictEqual(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
};
function inspect(rel) {
  const r = run(path.join(FIX, rel));
  assert.strictEqual(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
}

const OB = 'recover-string-table/obfuscator-';
const DE = 'decode-string-array-runtime/obfuscator-';

// sample → what it must read as. Every line is real output of the tool named in the file name.
const EXPECTED = [
  [`${OB}0.27.4-plain-table.js`, 'string-table-obfuscation', (d) => d.string_table.layout === 'top-level-array' && d.string_table.key_scheme === 'plain'],
  [`${OB}2.19.1-plain-table.js`, 'string-table-obfuscation', (d) => d.string_table.layout === 'table-function' && d.string_table.key_scheme === 'plain' && d.string_table.lookups.length === 1],
  [`${OB}4.1.1-plain-table.js`, 'string-table-obfuscation', (d) => d.string_table.layout === 'table-function' && d.string_table.key_scheme === 'plain'],
  [`${OB}5.10.1-plain-table.js`, 'string-table-obfuscation', (d) => d.string_table.layout === 'table-function' && d.string_table.key_scheme === 'plain' && !d.control_flow],
  [`${OB}4.1.1-rc4-hardened.js`, 'string-table-obfuscation', (d) => d.string_table.key_scheme === 'rc4' && Boolean(d.control_flow)],
  [`${OB}5.10.1-rc4-hardened.js`, 'string-table-obfuscation', (d) => d.string_table.key_scheme === 'rc4' && Boolean(d.control_flow) && Boolean(d.self_defending)],
  [`${DE}0.27.4-plain-strings.js`, 'string-table-obfuscation', (d) => d.string_table.layout === 'top-level-array' && d.string_table.key_scheme === 'plain'],
  [`${DE}2.19.1-base64.js`, 'string-table-obfuscation', (d) => d.string_table.key_scheme === 'base64'],
  [`${DE}4.1.1-base64.js`, 'string-table-obfuscation', (d) => d.string_table.key_scheme === 'base64'],
  [`${DE}5.10.1-base64.js`, 'string-table-obfuscation', (d) => d.string_table.key_scheme === 'base64'],
  [`${DE}5.10.1-rc4.js`, 'string-table-obfuscation', (d) => d.string_table.key_scheme === 'rc4'],
  ['static-toolchain/webpack-5.production.js', 'webpack-bundle', (d) => d.webpack.module_count === 2 && d.webpack.entry_layout === 'inlined-startup' && d.webpack.startup_requires.length === 2 && !d.webpack.esm_modules],
  ['static-toolchain/webpack-5.development.js', 'webpack-bundle', (d) => d.webpack.module_count === 2 && d.webpack.entry_layout === 'inlined-startup' && d.webpack.startup_requires.join() === './src/lib.js,./src/signer.js'],
  ['static-toolchain/webpack-5.esm.js', 'webpack-bundle', (d) => d.webpack.module_count === 2 && d.webpack.esm_modules],
  // webpack 4: the bootstrap calls `map[id].call(…)`, and the map is the argument of the function
  // that holds it. A bundle built from CommonJS sources has every harmony helper defined and none
  // used — so esm_modules is false there. v1.9.0 had no webpack 4 sample and read these as unknown
  ['static-toolchain/webpack-4.production.js', 'webpack-bundle',
    (d) => d.webpack.module_count === 3 && d.webpack.map_layout === 'iife-argument' && /^webpack-4/.test(d.webpack.bootstrap)
      && d.webpack.entry_layout === 'in-map' && typeof d.webpack.entry_marker === 'string' && d.webpack.startup_requires.length === 0
      && !d.webpack.esm_modules && !d.webpack.chunk_loading && d.webpack.confidence === 'certain'],
  ['static-toolchain/webpack-4.development.js', 'webpack-bundle',
    (d) => d.webpack.module_count === 3 && d.webpack.map_layout === 'iife-argument' && d.webpack.entry_layout === 'in-map'
      && d.webpack.entry_marker === './src/entry.js' && d.webpack.startup_requires.length === 0 && !d.webpack.esm_modules && !d.webpack.chunk_loading],
  // a bundle with one dynamic import: more modules are in a file it loads at run time
  ['static-toolchain/webpack-4.multichunk.js', 'webpack-bundle',
    (d) => d.webpack.module_count === 3 && d.webpack.chunk_loading === true && d.webpack.chunk_loader === true],
  ['static-toolchain/webpack-5.multichunk.js', 'webpack-bundle',
    (d) => d.webpack.module_count === 2 && d.webpack.entry_layout === 'inlined-startup' && d.webpack.chunk_loading === true
      && d.webpack.chunk_calls.length === 1 && /^\d+$/.test(d.webpack.chunk_calls[0])],
  // the file it loads: modules only, no bootstrap. Ids are numbers the build chooses
  ['static-toolchain/webpack-4.multichunk.lazy.js', 'webpack-chunk', (d) => d.webpack_chunk.global === 'webpackJsonp' && d.webpack_chunk.module_count === 1 && d.webpack_chunk.chunk_ids.length === 1],
  ['static-toolchain/webpack-5.multichunk.lazy.js', 'webpack-chunk', (d) => d.webpack_chunk.global === 'webpackChunk' && d.webpack_chunk.module_count === 1 && d.webpack_chunk.chunk_ids.length === 1],
  // a fuller build of the same kind (srcsplit/: two lazy chunks and the module they share), each a
  // directory of the files as webpack named them. "split-": webpack's own cutting, the shared
  // module copied into each chunk file; "split-shared-": splitChunks, a chunk file of its own
  ['static-toolchain/split-webpack-5/main.js', 'webpack-bundle', (d) => d.webpack.module_count === 2 && d.webpack.esm_modules && d.webpack.chunk_calls.length === 2],
  ['static-toolchain/split-webpack-4/main.js', 'webpack-bundle', (d) => d.webpack.module_count === 3 && d.webpack.esm_modules && d.webpack.chunk_calls.length === 2],
  ['static-toolchain/split-shared-webpack-5/main.js', 'webpack-bundle', (d) => d.webpack.chunk_calls.length === 3],
  ['static-toolchain/split-shared-webpack-4/main.js', 'webpack-bundle', (d) => d.webpack.chunk_calls.length === 3],
  ['static-toolchain/split-webpack-5/lazy-a.js', 'webpack-chunk', (d) => d.webpack_chunk.global === 'webpackChunk' && d.webpack_chunk.module_count === 2],
  ['static-toolchain/split-shared-webpack-4/lazy-a~lazy-b.js', 'webpack-chunk', (d) => d.webpack_chunk.global === 'webpackJsonp' && d.webpack_chunk.module_count === 1],
  // a build with runtimeChunk: the bootstrap is a file of its own with no module (webpack 5 names an
  // empty map, webpack 4 hands over an empty array), the entry an entry chunk file with start-up
  // code of its own. Read as "module map not recognised" before v1.9.3
  ['static-toolchain/runtime-webpack-5/runtime.js', 'webpack-bundle', (d) => d.webpack.module_count === 0 && d.webpack.map_layout === 'named' && d.webpack.entry_layout === 'not-in-file' && d.webpack.confidence === 'certain' && d.webpack.chunk_loading],
  ['static-toolchain/runtime-webpack-4/runtime.js', 'webpack-bundle', (d) => d.webpack.module_count === 0 && d.webpack.map_layout === 'iife-argument' && d.webpack.entry_layout === 'not-in-file' && d.webpack.confidence === 'certain'],
  ['static-toolchain/runtime-webpack-5/main.js', 'webpack-chunk', (d) => d.webpack_chunk.entry_chunk === true && d.webpack_chunk.module_count === 3],
  ['static-toolchain/runtime-webpack-4/main.js', 'webpack-chunk', (d) => d.webpack_chunk.entry_chunk === true && d.webpack_chunk.module_count === 3],
  ['static-toolchain/runtime-webpack-5/lazy-a.js', 'webpack-chunk', (d) => d.webpack_chunk.entry_chunk === false],
  // development mode: the ask is `req.e(/* import() */ "lazy-a")` — a comment in front of the id.
  // chunk_calls came out empty here before v1.9.3
  ['static-toolchain/dev-webpack-5/main.js', 'webpack-bundle', (d) => d.webpack.module_count === 2 && d.webpack.esm_modules && d.webpack.chunk_calls.length === 2 && d.webpack.chunk_calls.every((id) => typeof id === 'string')],
  ['static-toolchain/dev-webpack-4/main.js', 'webpack-bundle', (d) => d.webpack.module_count === 3 && d.webpack.chunk_calls.length === 2 && d.webpack.entry_layout === 'in-map'],
  ['static-toolchain/dev-shared-webpack-5/main.js', 'webpack-bundle', (d) => d.webpack.chunk_calls.length === 3],
  ['static-toolchain/dev-webpack-5/lazy-a.js', 'webpack-chunk', (d) => d.webpack_chunk.chunk_ids.join() === 'lazy-a' && d.webpack_chunk.module_count === 3],
  ['static-toolchain/dev-shared-webpack-5/srcsplit_shared_mjs.js', 'webpack-chunk', (d) => d.webpack_chunk.chunk_ids.join() === 'srcsplit_shared_mjs' && d.webpack_chunk.entry_chunk === false],
  // srct/: bundles whose text is hard for a token scanner (a template inside a template's
  // interpolation). They read as "module map not recognised as a whole" before v1.9.3
  ['static-toolchain/webpack-5.scanner.js', 'webpack-bundle', (d) => d.webpack.module_count === 1 && d.webpack.entry_layout === 'inlined-startup' && d.webpack.startup_requires.join() === '970'],
  ['static-toolchain/webpack-4.scanner.js', 'webpack-bundle', (d) => d.webpack.module_count === 2 && d.webpack.entry_layout === 'in-map'],
  ['static-toolchain/webpack-5.scanner.development.js', 'webpack-bundle', (d) => d.webpack.module_count === 1 && d.webpack.startup_requires.join() === './srct/lib.js'],
  ['static-toolchain/webpack-4.scanner.development.js', 'webpack-bundle', (d) => d.webpack.module_count === 2 && d.webpack.entry_marker === './srct/entry.js'],
  // webpack 5 writing an ES module
  ['static-toolchain/esm-output-webpack-5.mjs', 'webpack-bundle', (d) => d.webpack.module_count === 2 && d.webpack.entry_layout === 'inlined-startup'],
  ['static-toolchain/esm-library-webpack-5.mjs', 'webpack-bundle', (d) => d.webpack.module_count === 1 && d.webpack.startup_requires.join() === '970'],
  // module wrappers (the family was "esbuild-bundle" until v1.10.1): esbuild's helpers around the
  // file; unminified its own `__commonJS` body names esbuild as the writer; around one webpack
  // bundle that bundle is still readable in place; around two, the file is not one bundle
  ['static-toolchain/esbuild/esbuild-plain.cjs.js', 'wrapped-module-bundle', (d) => d.wrappers && d.wrappers.written_by === 'esbuild' && /^the call inside __commonJS or __esm/.test(d.wrappers.written_by_basis) && d.wrappers.commonjs_wrappers === 1 && d.wrappers.helpers.includes('commonJS') && d.webpack === null],
  ['static-toolchain/esbuild/esbuild-around-one-bundle.js', 'wrapped-module-bundle', (d) => d.wrappers && d.wrappers.written_by === 'esbuild' && d.webpack && d.webpack.bundles_in_file === 1 && d.webpack.module_count === 3],
  ['static-toolchain/esbuild/esbuild-around-one-bundle.mjs', 'wrapped-module-bundle', (d) => d.wrappers && d.webpack && d.webpack.bundles_in_file === 1],
  ['static-toolchain/esbuild/esbuild-around-two-bundles.js', 'wrapped-module-bundle', (d) => d.wrappers && d.webpack && d.webpack.bundles_in_file === 2],
  // minified, esbuild renames its helpers: nothing names the bundler, and the file is known by
  // the shape of their bodies (until v1.9.10 both read "unknown"). The writer is then not known:
  // `bun build` writes the same short body of __commonJS, so the file names nobody
  ['static-toolchain/esbuild/esbuild-plain.iife.min.js', 'wrapped-module-bundle', (d) => d.wrappers && d.wrappers.written_by === 'not known' && d.wrappers.helper_names.startsWith('renamed') && d.wrappers.shapes.join() === 'commonJS' && d.wrappers.commonjs_wrappers === null && d.webpack === null && d.looks_minified === true],
  ['static-toolchain/esbuild/esbuild-around-one-bundle.min.js', 'wrapped-module-bundle', (d) => d.wrappers && d.wrappers.shapes.join() === 'commonJS' && d.webpack && d.webpack.bundles_in_file === 1 && d.webpack.module_count === 3 && d.looks_minified === true],
  // a dependency esbuild built, as packages ship it: wrapped, and the unminified one names esbuild
  ['static-toolchain/esbuild/dep.plain.cjs.js', 'wrapped-module-bundle', (d) => d.wrappers && d.wrappers.written_by === 'esbuild' && d.wrappers.commonjs_wrappers === 1 && d.webpack === null],
  ['static-toolchain/esbuild/dep.min.cjs.js', 'wrapped-module-bundle', (d) => d.wrappers && d.wrappers.written_by === 'not known' && d.wrappers.shapes.includes('commonJS') && d.webpack === null],
  // ES-module sources with a module started lazily: __esm by name names esbuild as the writer;
  // minified, by the shape of __esm — which is bun's shape too (v1.10.1: until then the shape
  // matched nothing, and a bundle of ES modules with a lazy one read "unknown")
  ['static-toolchain/esbuild/esbuild-esm-lazy.cjs.js', 'wrapped-module-bundle', (d) => d.wrappers && d.wrappers.written_by === 'esbuild' && d.wrappers.esm_wrappers === 1 && d.wrappers.commonjs_wrappers === 0 && d.webpack === null],
  ['static-toolchain/esbuild/esbuild-esm-lazy.cjs.min.js', 'wrapped-module-bundle', (d) => d.wrappers && d.wrappers.written_by === 'not known' && d.wrappers.shapes[0] === 'esm' && !d.wrappers.shapes.includes('commonJS') && d.looks_minified === true],
  // webpack 5 around that dependency — the usual way such code arrives, inside an application's
  // bundle, its helpers within webpack's module map in the first 8 KB: a webpack bundle, and not
  // a file of wrapped modules (until v1.10.1: the unminified one read "esbuild-bundle" since v1.9.3,
  // the minified one since v1.10.0)
  ['static-toolchain/esbuild/webpack-5.esbuild-dependency.development.js', 'webpack-bundle', (d) => d.webpack && d.webpack.module_count === 1 && d.webpack.bundles_in_file === 1 && d.webpack.confidence === 'certain' && d.wrappers === null],
  ['static-toolchain/esbuild/webpack-5.esbuild-dependency.production.js', 'webpack-bundle', (d) => d.webpack && d.webpack.module_count === 1 && d.webpack.bundles_in_file === 1 && d.webpack.confidence === 'certain' && d.wrappers === null && d.looks_minified === true],
  ['static-toolchain/browserify-17.js', 'browserify-bundle', (d) => d.browserify.module_count === 3],
  ['static-toolchain/packer-62.js', 'eval-packer', (d) => d.eval_packer.base === 62 && d.eval_packer.shells === 1],
  ['static-toolchain/terser-5.minified.js', 'unknown', (d) => d.looks_minified === true],
  ['static-toolchain/src/entry.js', 'unknown', () => true],
  ['recover-string-table/source.js', 'unknown', () => true],
  // a source that merely holds an array of strings is not a string table
  ['decode-string-array-runtime/source.js', 'unknown', () => true],
];

for (const [rel, family, holds] of EXPECTED) {
  test(`${family.padEnd(26)} ${rel}`, OPT, () => {
    const report = inspect(rel);
    assert.strictEqual(report.family, family, report.families.join(','));
    // "unknown" is the one answer that comes with an empty list
    if (family === 'unknown') assert.strictEqual(report.families.length, 0);
    else assert.ok(report.families.includes(family));
    assert.ok(holds(report.details), JSON.stringify(report.details).slice(0, 300));
    assert.ok(report.families.every((f) => ['eval-packer', 'string-table-obfuscation', 'webpack-bundle', 'webpack-chunk', 'webpack-bundle', 'wrapped-module-bundle', 'several-webpack-bundles', 'browserify-bundle', 'control-flow-flattening', 'numeric-ascii-vm-or-table'].includes(f)), report.families.join(','));
  });
}

test('a dependency that esbuild built sits INSIDE a webpack bundle: the file is webpack\'s, and the offer says nothing of wrappers', OPT, () => {
  // how such code usually arrives — built by one bundler, wrapped by another in the application's
  // bundle — in both writings: the dependency's helpers named (development) and renamed
  // (production). Five such builds were made for v1.10.1 with webpack 4.47 and 5.113; the two
  // here are in the collection. Until v1.10.1 the inspector read all five as files of wrapped
  // modules, and offered to cut the bundle "inside esbuild's wrapper"
  for (const rel of ['esbuild/webpack-5.esbuild-dependency.development.js', 'esbuild/webpack-5.esbuild-dependency.production.js']) {
    const report = inspect(`static-toolchain/${rel}`);
    assert.deepStrictEqual(report.families, ['webpack-bundle'], rel);
    assert.match(report.next_tools[0].why, /^webpack module map → one file per module, a runnable tree$/, rel);
  }
});

test('who wrote the wrappers: esbuild by a call of its own, bun by helpers of its own — or not known', OPT, (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'inspect-wrappers-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  // esbuild, not minified: the call inside its wrappers is its own — `(0, cb[…(cb)[0]])(…)` — read
  // in builds made with 0.27.2; two are in the collection, one with the call in __commonJS
  // (dep.plain.cjs.js), one in __esm (esbuild-esm-lazy.cjs.js)
  for (const rel of ['esbuild/dep.plain.cjs.js', 'esbuild/esbuild-esm-lazy.cjs.js', 'esbuild/esbuild-plain.cjs.js']) {
    const wrappers = inspect(`static-toolchain/${rel}`).details.wrappers;
    assert.strictEqual(wrappers.written_by, 'esbuild', rel);
    assert.match(wrappers.written_by_basis, /^the call inside __commonJS or __esm, as esbuild writes it unminified/, rel);
  }
  // esbuild, minified: the writer is not known — since until v1.10.1 nothing said so:
  // `bun build` writes the same short bodies, `() => (mod || cb(…), mod.exports)` and
  // `() => (fn && (res = fn(fn = 0)), res)`. The shape of __esm was in no writing of esbuild at
  // all until v1.10.1 (its pattern was miswritten, and matched nothing real)
  for (const rel of ['esbuild/esbuild-esm-lazy.cjs.min.js', 'esbuild/dep.min.cjs.js', 'esbuild/esbuild-plain.iife.min.js', 'esbuild/esbuild-around-one-bundle.min.js']) {
    const wrappers = inspect(`static-toolchain/${rel}`).details.wrappers;
    assert.strictEqual(wrappers.known_by, 'shape', rel);
    assert.strictEqual(wrappers.written_by, 'not known', rel);
    assert.strictEqual(wrappers.commonjs_wrappers, null, rel);
  }
  assert.deepStrictEqual(inspect('static-toolchain/esbuild/esbuild-esm-lazy.cjs.min.js').details.wrappers.shapes, ['esm', 'copyProps', 'toCommonJS', 'export']);
  assert.strictEqual(inspect('static-toolchain/esbuild/esbuild-esm-lazy.cjs.js').details.wrappers.esm_wrappers, 1);
  // bun: hand-written after the first 40 lines of a bundle built with `bun build` — the package's
  // own script says `bun build … --target=node`; read as installed on 2026-11-30: the helpers
  // under esbuild's names, `__commonJS` with the short body esbuild writes when it minifies, and
  // two helpers bun adds. A stand-in of those shapes, not a capture: no build of bun was made here
  const shared = [
    'var __defProp = Object.defineProperty;',
    'var __getOwnPropNames = Object.getOwnPropertyNames;',
    'const ACCESSOR',
    'var __commonJS = (cb, mod) => () => (mod || cb((mod = { exports: {} }).exports, mod), mod.exports);',
    'const SETTER',
    'var __export = (target, all) => {',
    '  for (var name in all)',
    '    __defProp(target, name, { get: GETTER, enumerable: true, configurable: true, set: SETTER_NAME });',
    '};',
    'var dep_exports = {};',
    '__export(dep_exports, { one: () => one });',
    'var require_dep = __commonJS(((exports, module) => { var one = 1; module.exports = { one }; }));',
    'var require_more = __commonJS({ "more.js"(exports, module) { exports.two = 2; } });',
    'var dep = require_dep(), more = require_more();',
    'console.log(dep.one + more.two);',
    '',
  ];
  const bun = shared.map((line) => line
    .replace('const ACCESSOR', 'var __accessProp = (key) => this[key];')
    .replace('const SETTER', ['var __returnValue = (v) => v;', 'function __exportSetter(name, newValue) {', '  this[name] = __returnValue.bind(null, newValue);', '}'].join('\n'))
    .replace('GETTER', '__accessProp.bind(all, name)')
    .replace('SETTER_NAME', '__exportSetter')).join('\n');
  fs.writeFileSync(path.join(dir, 'bun-style.js'), bun);
  const built = JSON.parse(run(path.join(dir, 'bun-style.js')).stdout);
  assert.strictEqual(built.family, 'wrapped-module-bundle');
  assert.deepStrictEqual(built.details.wrappers.helpers, ['commonJS', 'export', 'getOwnPropNames', 'defProp']);
  assert.strictEqual(built.details.wrappers.written_by, 'bun');
  assert.strictEqual(built.details.wrappers.written_by_basis, 'helpers of bun build by name: accessProp, exportSetter, returnValue');
  assert.strictEqual(built.details.wrappers.known_by, 'name');
  // both writings of a call are counted (until v1.10.1 only the second: this read 1)
  assert.strictEqual(built.details.wrappers.commonjs_wrappers, 2);
  // the same file without bun's two helpers names nobody
  const unnamed = shared.map((line) => line
    .replace('const ACCESSOR', '')
    .replace('const SETTER', '')
    .replace('GETTER', 'all[name]')
    .replace('SETTER_NAME', 'undefined')).join('\n');
  fs.writeFileSync(path.join(dir, 'no-ones-own.js'), unnamed);
  const unknown = JSON.parse(run(path.join(dir, 'no-ones-own.js')).stdout);
  assert.strictEqual(unknown.details.wrappers.written_by, 'not known');
  assert.match(unknown.details.wrappers.written_by_basis, /do not name the tool/);
});

test('the unbundler is offered for every webpack file, and the reason says what to pass with it', OPT, () => {
  const offer = (rel) => inspect(rel).next_tools.find((t) => t.script === 'scripts/unbundle.js');
  // a bundle whose modules are all in the file
  for (const rel of ['webpack-4.production.js', 'webpack-4.development.js', 'webpack-5.production.js', 'webpack-5.development.js', 'webpack-5.esm.js']) {
    assert.match(offer(`static-toolchain/${rel}`).why, /module map → one file per module, a runnable tree/, rel);
  }
  assert.match(offer('static-toolchain/browserify-17.js').why, /^browserify module map/);
  // a bundle that loads chunks: cut together with those files, which it names
  const mains = [
    ['webpack-5.multichunk.js', [245]], ['webpack-4.multichunk.js', [0]],
    ['split-webpack-5/main.js', [543, 340]], ['split-webpack-4/main.js', [0, 1]],
    ['split-shared-webpack-5/main.js', [225, 543, 340]], ['split-shared-webpack-4/main.js', [0, 1, 2]],
    ['dev-webpack-5/main.js', ['lazy-a', 'lazy-b']], ['dev-webpack-4/main.js', ['lazy-a', 'lazy-b']],
    ['dev-shared-webpack-5/main.js', ['srcsplit_shared_mjs', 'lazy-a', 'lazy-b']],
    // the runtime file of a runtimeChunk build: no ask in it — the entry chunk's code asks
    ['runtime-webpack-5/runtime.js', []], ['runtime-webpack-4/runtime.js', []],
  ];
  for (const [rel, asked] of mains) {
    const details = inspect(`static-toolchain/${rel}`).details;
    assert.deepStrictEqual(details.webpack.chunk_calls.slice().sort(), asked.slice().sort(), rel);
    assert.strictEqual(details.webpack.chunk_loading, true, rel);
    if (details.webpack.module_count === 0) {
      assert.match(offer(`static-toolchain/${rel}`).why, /runtime on its own — the bootstrap and no module: pass it with the chunk files/, rel);
    } else {
      assert.match(offer(`static-toolchain/${rel}`).why, new RegExp(`pass the chunk files after the bundle — it asks for ${details.webpack.chunk_calls.join(', ')}`), rel);
    }
  }
  // a chunk file on its own: split to read
  for (const rel of ['webpack-4.multichunk.lazy.js', 'webpack-5.multichunk.lazy.js', 'split-webpack-5/lazy-a.js', 'split-shared-webpack-4/lazy-a~lazy-b.js']) {
    assert.match(offer(`static-toolchain/${rel}`).why, /^a webpack chunk file → one file per module, to read/, rel);
    assert.strictEqual(inspect(`static-toolchain/${rel}`).details.webpack, null, `${rel}: no bootstrap`);
  }
  // for the four split sets, the chunks the bundle asks for are exactly the chunk files of the set
  for (const dir of ['split-webpack-5', 'split-shared-webpack-5']) {
    const base = `static-toolchain/${dir}`;
    const files = fs.readdirSync(path.join(ST, dir)).filter((f) => f !== 'main.js').sort();
    const asked = inspect(`${base}/main.js`).details.webpack.chunk_calls.map(String).sort();
    assert.deepStrictEqual(asked, files.flatMap((f) => inspect(`${base}/${f}`).details.webpack_chunk.chunk_ids.map(String)).sort(), dir);
  }
});

test('the first recommendation is what has to be undone first', OPT, () => {
  assert.match(inspect(`${OB}5.10.1-rc4-hardened.js`).next_tools[0].script, /recover_string_table\.js$/);
  // an rc4 table is not offered to the dependency-free decoder: that tool refuses rc4
  assert.ok(!inspect(`${OB}5.10.1-rc4-hardened.js`).next_tools.some((t) => /decode_string_array_runtime/.test(t.script)));
  assert.ok(inspect(`${DE}2.19.1-base64.js`).next_tools.some((t) => /decode_string_array_runtime/.test(t.script)));
  assert.match(inspect('static-toolchain/packer-62.js').next_tools[0].script, /decode_eval_wrapper\.js$/);
  assert.match(inspect('static-toolchain/webpack-5.production.js').next_tools[0].script, /unbundle\.js$/);
  // the AST pipeline is never the first thing to run while a table is still in the file
  const hardened = inspect(`${OB}5.10.1-rc4-hardened.js`).next_tools.map((t) => t.script);
  assert.ok(hardened.indexOf('scripts/recover_string_table.js') < hardened.indexOf('scripts/run_ast_pipeline.js'));
  // an unknown file offers no tool, and says what it checked
  const unknown = inspect('static-toolchain/src/entry.js');
  assert.deepStrictEqual(unknown.next_tools, []);
  assert.ok(unknown.checked.length >= 4);
});

test('not flattening: methods written `x[key] = function`, a scanner loop with a switch below, a table of numbers — three readings of real bundles that were wrong', OPT, (t) => {
  // esprima's own bundle (a parser: `while (true) { … }` with a switch further down), a 3.2 MB ES
  // module (a dozen `prototype["delete"] = function () {`), a 1.7 MB browser bundle (a numeric table)
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'inspect-plain-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const plain = path.join(dir, 'plain.js');
  fs.writeFileSync(plain, [
    'function Parser() {}',
    'Parser.prototype["delete"] = function () { return 1; };',
    'Parser.prototype["set" + cap(x[i])] = function (p) { return p + TABLE[i]; };',
    'Parser.prototype[key] = function () {};',
    'function directives() { var body = []; while (true) { var t = next(); if (!t) break; body.push(t);',
    '  if (body.length > 40) { switch (t) { case 1: break; default: break; } } } return body; }',
    'var TABLE = [72,101,108,108,111,44,32,119,111,114,108,100,33,10,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17];',
    'var LOOKUP = [65,66,67,68,69,70,71,72,73,74,75,76,77,78,79,80,81,82,83,84,85,86,87,88,89,90,91,92,93,94,95];',
  ].join('\n'));
  const j = inspectPlain(plain);
  assert.deepStrictEqual(j.families, [], j.families.join(','));
  assert.strictEqual(j.family, 'unknown');
  assert.strictEqual(j.details.control_flow, null);
  assert.ok(j.details.numeric_ascii_chunks > 8, 'the numbers are still counted');
  assert.ok(j.checked.some((line) => /numeric ASCII runs/.test(line)));
  // …and what the flattened form is, in javascript-obfuscator's own writing: a piece indexed by a call
  const flat = path.join(dir, 'flat.js');
  fs.writeFileSync(flat, "var o = {}; o[lookup(0x1, 'k')] = function (a, b) { return a + b; };\n");
  assert.deepStrictEqual(inspectPlain(flat).families, ['control-flow-flattening']);
  const labelled = path.join(dir, 'labelled.js');
  fs.writeFileSync(labelled, "while (true) { switch (pick(1)) { case 'a': doA(); continue 'loop'; default: break; } break; }\n");
  assert.deepStrictEqual(inspectPlain(labelled).families, ['control-flow-flattening']);
});

test('the outermost bundler is named first; a tool that is not for the file is listed as not offered', OPT, () => {
  // esbuild around one webpack bundle: esbuild's output first, the bundle inside second
  const aroundOne = inspect('static-toolchain/esbuild/esbuild-around-one-bundle.js');
  assert.deepStrictEqual(aroundOne.families, ['wrapped-module-bundle', 'webpack-bundle']);
  assert.strictEqual(aroundOne.family, 'wrapped-module-bundle');
  assert.deepStrictEqual(aroundOne.details.wrappers.helpers.slice().sort(), ['commonJS', 'getOwnPropNames']);
  assert.match(aroundOne.next_tools.find((t) => t.script === 'scripts/unbundle.js').why, /inside esbuild's module wrappers, which the tree keeps/);
  assert.deepStrictEqual(aroundOne.not_offered, []);
  // around two bundles: one tree is not to be had, and the unbundler is not offered — with the reason
  const aroundTwo = inspect('static-toolchain/esbuild/esbuild-around-two-bundles.js');
  assert.deepStrictEqual(aroundTwo.families, ['wrapped-module-bundle', 'several-webpack-bundles']);
  assert.strictEqual(aroundTwo.details.bundles_in_file, 2);
  assert.deepStrictEqual(aroundTwo.next_tools, []);
  assert.strictEqual(aroundTwo.not_offered.length, 1);
  assert.match(aroundTwo.not_offered[0].why, /2 webpack bundles stand in this one file/);
  // every other file: nothing withheld
  for (const rel of ['webpack-5.production.js', 'split-webpack-5/main.js', 'runtime-webpack-5/runtime.js', 'browserify-17.js', 'src/entry.js']) {
    assert.deepStrictEqual(inspect(`static-toolchain/${rel}`).not_offered, [], rel);
  }
  // a bundle of one bundler only: one bootstrap in the file
  assert.strictEqual(inspect('static-toolchain/webpack-5.production.js').details.bundles_in_file, 1);
});

test('"unknown" says what was checked, and lists nothing that was not matched', OPT, () => {
  const report = inspect('static-toolchain/src/entry.js');
  assert.strictEqual(report.families.length, 0);
  assert.strictEqual(report.details.string_table, null);
  assert.strictEqual(report.details.webpack, null);
  assert.strictEqual(report.details.webpack_chunk, null);
});

test('the counters plan_static_toolchain.js reads are still there, and the planner keeps working', OPT, () => {
  const report = inspect(`${OB}5.10.1-rc4-hardened.js`);
  for (const key of ['hex_var_count', 'hex_dispatch_calls', 'while_switch_dispatchers', 'self_defending_markers', 'string_array_hints', 'numeric_ascii_chunks', 'browserify_bootstrap']) {
    assert.ok(Number.isInteger(report.signals[key]), key);
  }
  assert.ok(report.signals.hex_var_count > 0 && report.signals.hex_dispatch_calls > 0);
  assert.ok(report.signals.self_defending_markers > 0);
  const planner = spawnSync(process.execPath, [path.join(__dirname, '..', '..', 'scripts', 'plan_static_toolchain.js'), path.join(FIX, `${OB}5.10.1-rc4-hardened.js`), '--json'], { encoding: 'utf8', timeout: 50000 });
  assert.strictEqual(planner.status, 0, planner.stderr);
  assert.match(JSON.parse(planner.stdout).inspection.family, /^string-table-obfuscation$/);
});

test('a missing file and an empty invocation are usage errors; an unreadable tree is never "unknown"', OPT, () => {
  const missing = run(path.join(FIX, 'no-such-file.js'));
  assert.strictEqual(missing.status, 2);
  assert.match(missing.stderr, /cannot read/);
  const usage = spawnSync(process.execPath, [TOOL], { encoding: 'utf8' });
  assert.strictEqual(usage.status, 2);
  assert.match(usage.stderr, /^Usage: inspect_obfuscation_family\.js/m);
});

test('a file with no structural marker is decided in a bounded time even when large', OPT, () => {
  // 600 KB of identifiers and calls that match none of the shapes: must not blow up
  const filler = Array.from({ length: 6000 }, (_, i) => `function fn${i}(a){ const o${i} = { v${i}: a }; return o${i}.v${i} + ${i} / 3; }`).join('\n');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'inspect-'));
  const file = path.join(dir, 'large.js');
  fs.writeFileSync(file, filler);
  try {
    const t0 = Date.now();
    const report = JSON.parse(run(file).stdout);
    assert.strictEqual(report.family, 'unknown');
    assert.ok(Date.now() - t0 < 20000, `${Date.now() - t0} ms`);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('stringTableStatus says what the whole report says about its two values, on every sample and fixture', OPT, () => {
  // run_ast_pipeline.js asks whether a string table is still in the file. Until v1.9.10 it took
  // the whole report for those two values; the search for bundles in that report was a third of
  // the time a 3.2 MB file took there, and nothing in the pipeline read it
  const api = require(path.join(__dirname, '..', '..', 'scripts', 'inspect_obfuscation_family.js'));
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (e.name === 'node_modules' ? [] : walk(path.join(dir, e.name))) : (/\.(js|mjs)$/.test(e.name) ? [path.join(dir, e.name)] : [])));
  const files = walk(FIX);
  let tables = 0;
  for (const file of files) {
    const raw = fs.readFileSync(file, 'utf8');
    const whole = api.inspect(raw);
    const part = api.stringTableStatus(raw);
    assert.deepStrictEqual(Object.keys(part), ['table', 'hex_dispatch_calls'], path.relative(FIX, file));
    assert.strictEqual(JSON.stringify(part.table), JSON.stringify(whole.details.string_table), `${path.relative(FIX, file)}: the table`);
    assert.strictEqual(part.hex_dispatch_calls, whole.signals.hex_dispatch_calls, `${path.relative(FIX, file)}: hex-indexed lookups`);
    if (part.table && part.hex_dispatch_calls > 0) tables += 1;
  }
  assert.ok(files.length >= 100, `${files.length} files read`);
  assert.ok(tables >= 15, `files with a table still in them: ${tables} (the answer the pipeline refuses on)`);
});

test('minified esbuild is known by the shape of its helpers — and only where esbuild writes them', OPT, (t) => {
  const minified = inspect('static-toolchain/esbuild/esbuild-around-one-bundle.min.js');
  assert.deepStrictEqual(minified.families, ['wrapped-module-bundle', 'webpack-bundle']);
  assert.strictEqual(minified.details.wrappers.helper_names, 'renamed — the helpers are known by the shape of their bodies');
  assert.match(minified.next_tools.find((x) => x.script === 'scripts/unbundle.js').why, /runnable tree \(inside esbuild-style module wrappers, which the tree keeps\)/);
  // the same shapes deep inside another bundler's bundle are not esbuild's: a webpack bundle may
  // hold, far down, a dependency that esbuild bundled (seen once: a 1.7 MB production bundle of an
  // obfuscator, at 65% of the file — its helpers were webpack's). The first statement of the
  // minified fixture is esbuild's __commonJS, renamed; put behind 10 KB of code it names nobody
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'inspect-esbuild-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const fixture = fs.readFileSync(path.join(ST, 'esbuild/esbuild-around-one-bundle.min.js'), 'utf8');
  const shape = fixture.slice(0, fixture.indexOf('i.exports);') + 'i.exports);'.length);
  assert.match(shape, /^var [\w$]+=\([\w$]+,[\w$]+\)=>\(\)=>\(/);
  const filler = Array.from({ length: 300 }, (_, i) => `function m${i}(a) { return a + ${i}; }`).join('\n');
  assert.ok(filler.length > 8192);
  fs.writeFileSync(path.join(dir, 'deep.js'), `${filler}\n${shape}\nvar used = f(() => ({ a: 1 }));\n`);
  const deep = JSON.parse(run(path.join(dir, 'deep.js')).stdout);
  assert.strictEqual(deep.details.wrappers, null);
  assert.deepStrictEqual(deep.families, []);
  fs.writeFileSync(path.join(dir, 'top.js'), `${shape}\n${filler}\nvar used = f(() => ({ a: 1 }));\n`);
  const top = JSON.parse(run(path.join(dir, 'top.js')).stdout);
  assert.strictEqual(top.family, 'wrapped-module-bundle');
  assert.deepStrictEqual(top.details.wrappers.shapes, ['commonJS']);
});

test('looks_minified goes by the whitespace and the long lines, not by a line count', OPT, () => {
  const api = require(path.join(__dirname, '..', '..', 'scripts', 'inspect_obfuscation_family.js'));
  const says = (text) => api.inspect(text).details.looks_minified;
  // a licence banner over formatted code is not minified, however long its line is
  assert.strictEqual(says('/*! Copyright (c) someone — permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies. */\nfunction add(a, b) {\n  return a + b;\n}\n'), false);
  // a minified file with a template literal's line breaks in it has five lines (until v1.9.10
  // "minified" meant four lines at most, and this read formatted)
  assert.strictEqual(says(fs.readFileSync(path.join(ST, 'esbuild/esbuild-plain.iife.min.js'), 'utf8')), true);
  // a hand-written source written in long lines keeps its spaces: not minified
  assert.strictEqual(says(fs.readFileSync(path.join(ST, 'webpack.commonjs.config.js'), 'utf8')), false);
  for (const rel of ['webpack-4.production.js', 'webpack-5.production.js', 'webpack-4.scanner.js', 'terser-5.minified.js']) assert.strictEqual(inspect(`static-toolchain/${rel}`).details.looks_minified, true, rel);
  for (const rel of ['webpack-4.development.js', 'webpack-5.development.js', 'dev-webpack-5/main.js', 'srcmodern/lib.js']) assert.strictEqual(inspect(`static-toolchain/${rel}`).details.looks_minified, false, rel);
});

test('a file that is one long line after a hashbang is read in time linear in its length', OPT, () => {
  // until v1.9.11 the place of every character was asked of its line's end, from behind: 140 KB
  // on one line after a `#!` line took two minutes (70 KB: 15 s), the same line without it 0.1 s.
  // A minified library repeated to the length, then one bundle line: a file like a minified script
  // with a shebang — one bootstrap, as a real bundle has
  const api = require(path.join(__dirname, '..', '..', 'scripts', 'inspect_obfuscation_family.js'));
  const lib = fs.readFileSync(path.join(ST, 'terser-5.minified.js'), 'utf8').trim();
  const bundle = fs.readFileSync(path.join(ST, 'webpack-5.scanner.js'), 'utf8').split('\n')[0];
  const text = lib.repeat(Math.ceil(140000 / lib.length)).slice(0, 139000) + bundle;
  assert.ok(!text.includes('\n') && text.length > 140000 && text.length < 142000, `${text.length} characters on one line`);
  const plain = api.inspect(text);
  const t0 = Date.now();
  const withHashbang = api.inspect(`#!/usr/bin/env node\n${text}`);
  const ms = Date.now() - t0;
  // the hashbang line is a comment, and changes nothing else
  assert.deepStrictEqual(withHashbang.families, plain.families);
  assert.deepStrictEqual(withHashbang.details.webpack, plain.details.webpack);
  assert.deepStrictEqual(withHashbang.signals, plain.signals);
  assert.ok(ms < 3000, `${ms} ms for 140 KB on one line after a hashbang`);
  // the scanners drop the hashbang line as a comment; its line break stays
  assert.strictEqual(api.stripComments(`#!/usr/bin/env node\n${text}`), `\n${api.stripComments(text)}`);
});
