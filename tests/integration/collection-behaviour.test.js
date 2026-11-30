'use strict';
// Every file of the fixture collection, cleaned by run_ast_pipeline.js, answers what the original
// answers — compared by tests/helpers/collection-behaviour.js, which cleans the whole collection
// into a mirror of itself and hears each file the way it can be heard (print, export, what it puts
// on a page, loaded by the bundle that asks for it). Until v1.9.10 the tests ran about 25 of the 94
// files through the pipeline.
// MUTATOR_TOOL=<path> swaps the tool under test.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { compareCollection, KINDS } = require('../helpers/collection-behaviour');

const ROOT = path.join(__dirname, '..', '..');
const HERE = path.join(ROOT, 'tests', 'helpers');
const TOOL = process.env.MUTATOR_TOOL || path.join(ROOT, 'scripts', 'run_ast_pipeline.js');
const FIXTURES = path.join(ROOT, 'tests', 'fixtures', 'static-toolchain');
const OPT = { timeout: 600000 };
const run = (only) => compareCollection({
  collectionDir: FIXTURES,
  tool: TOOL,
  shim: path.join(HERE, 'page-shim.js'),
  probe: path.join(HERE, 'module-probe.js'),
  pageProbe: path.join(HERE, 'page-probe.js'),
  only,
});

test('every file of the fixture collection, cleaned, answers what the original answers', OPT, async (t) => {
  const r = await run();
  const count = (kind) => (r.compared[kind] || []).length;
  t.diagnostic(`${r.files} files in ${r.directories} directories, ${r.seconds} s: `
    + `${count(KINDS.LOADED_BY)} loaded by the bundle that asks for them, ${count(KINDS.ALONE_PRINTS)} print alone, `
    + `${count(KINDS.EXPORTS)} compared by what they export, ${count(KINDS.PAGE_PRINTS)} print on a page, `
    + `${count(KINDS.PAGE_ORDER)} in page order (a set counts once), ${count(KINDS.PAGE_PUTS)} put something on a page, `
    + `${count(KINDS.ALONE_FAILS) + count(KINDS.PAGE_FAILS) + count(KINDS.NOT_LOADED)} fail alike (weak); `
    + `${r.notCompared.length} not compared, ${r.differs.length} differ`);
  for (const why of new Set(r.notCompared.map((n) => n.why))) t.diagnostic(`  not compared — ${why}: ${r.notCompared.filter((n) => n.why === why).map((n) => n.file).join(', ')}`);

  assert.deepStrictEqual(r.notWritten, [], 'every file is written by the pipeline');
  assert.deepStrictEqual(r.differs, [], 'a cleaned file answers otherwise than the file it came from');
  // what is not compared is exactly what cannot be: the scripts that build the collection and the
  // bundlers' configuration files — anything else here is coverage that fell away
  assert.deepStrictEqual(r.notCompared.map((n) => n.file).filter((f) => !/(?:^|\/)(?:build(?:-[a-z]+)?|[^/]*\.config)\.js$/.test(f)), []);
  assert.ok(r.notCompared.every((n) => n.why === 'builds the collection, or configures its bundler'), r.notCompared.map((n) => `${n.file}: ${n.why}`).join('; '));
  // the floors: each way of hearing must still hold what it held when this was written
  assert.ok(r.files >= 83, `${r.files} files`);
  assert.ok(count(KINDS.ALONE_PRINTS) >= 24, `print alone: ${count(KINDS.ALONE_PRINTS)}`);
  assert.ok(count(KINDS.EXPORTS) >= 20, `by what they export: ${count(KINDS.EXPORTS)}`);
  assert.ok(count(KINDS.PAGE_PRINTS) >= 7, `print on a page: ${count(KINDS.PAGE_PRINTS)}`);
  assert.ok(count(KINDS.PAGE_ORDER) >= 2, `in page order: ${count(KINDS.PAGE_ORDER)}`);
  assert.ok(count(KINDS.LOADED_BY) >= 23, `loaded by the bundle that asks for them: ${count(KINDS.LOADED_BY)}`);
  // every file that is not a build script or a config is under one of the kinds above; one of
  // them answers only by failing alike (an ES module named .js, which Node does not load here)
  const weak = count(KINDS.ALONE_FAILS) + count(KINDS.PAGE_FAILS) + count(KINDS.NOT_LOADED);
  assert.ok(weak <= 1, `files compared only by failing alike: ${weak}`);
  assert.ok(r.files - weak >= 82, `compared by more than a failure: ${r.files - weak}`);
});

test("the comparison hears a change: a stand-in for the pipeline that alters the code is reported, file by file", OPT, async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'collection-standin-'));
  try {
    // every 1 that stands alone becomes 2: a wrong sum somewhere in every file that computes one
    const standIn = path.join(dir, 'changes-behaviour.js');
    fs.writeFileSync(standIn, "require('fs').writeFileSync(process.argv[3], require('fs').readFileSync(process.argv[2], 'utf8').replace(/\\b1\\b/g, '2'));\n");
    const r = await compareCollection({
      collectionDir: FIXTURES,
      tool: standIn,
      shim: path.join(HERE, 'page-shim.js'),
      probe: path.join(HERE, 'module-probe.js'),
      pageProbe: path.join(HERE, 'page-probe.js'),
      // one file for each way a change is heard — each has a 1 in it
      only: (file) => /\/(?:srct\/entry\.js|srct\/lib\.js|split-webpack-5\/main\.js|srcmodern\/lib\.js)$/.test(file),
    });
    t.diagnostic(r.differs.map((d) => `${d.file} (${d.how})`).join('; '));
    assert.deepStrictEqual(r.notWritten, []);
    assert.deepStrictEqual([...new Set(r.differs.map((d) => d.file))].sort(), ['split-webpack-5/main.js', 'srcmodern/lib.js', 'srct/entry.js', 'srct/lib.js'].sort(), 'each of the four is reported, by the way it is heard');
    assert.match(r.differs.find((d) => d.file === 'split-webpack-5/main.js').how, /^on the page/);
    assert.match(r.differs.find((d) => d.file === 'srct/lib.js').how, /^loaded as a module/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
