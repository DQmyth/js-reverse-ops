'use strict';
// Every script of this collection parses: node --check for the JavaScript (as the Node the tests
// run on reads it), py_compile for the Python, bash -n for the shell — tests/helpers as well.
// Until v1.9.10 the public check script named about 45 of the scripts by hand, and the Python and
// shell scripts were compiled by no test at all. (All passed when this was written: it keeps
// it so.) The recorder of script evidence leaves these runs out — a syntax check starts nothing.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile, spawnSync } = require('child_process');
const { promisify } = require('util');

const exec = promisify(execFile);
const ROOT = path.join(__dirname, '..', '..');
const OPT = { timeout: 120000 };
const isScript = (name) => /\.(js|mjs|py|sh)$/.test(name) && !name.startsWith('.');
const list = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir).filter(isScript).sort().map((name) => path.join(dir, name)) : []);
const ALL = [...list(path.join(ROOT, 'scripts')), ...list(path.join(ROOT, 'scripts', 'lib')), ...list(path.join(ROOT, 'public', 'scripts')), ...list(path.join(ROOT, 'tests', 'helpers'))]
  .filter((file) => fs.statSync(file).isFile());
const hasPython = spawnSync('python3', ['-c', 'pass']).status === 0;

// what a check says when the file does not parse: the last lines of stderr; '' when it does
async function check(command, args) {
  try {
    await exec(command, args, { timeout: 20000 });
    return '';
  } catch (error) {
    return `${(error.stderr || String(error.error || error.message || '')).trim().split('\n').filter(Boolean).slice(-2).join(' ').slice(0, 160)}`;
  }
}
const nodeCheck = (file) => check(process.execPath, ['--check', file]);
const bashCheck = (file) => check('bash', ['-n', file]);
const pythonCheck = async (files) => {
  // compiled into a directory of their own: nothing is left beside the scripts
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pyc-'));
  try {
    return await check('python3', ['-I', '-c', 'import os, py_compile, sys\nfor i, f in enumerate(sys.argv[2:]):\n    py_compile.compile(f, doraise=True, cfile=os.path.join(sys.argv[1], str(i) + ".pyc"))\n', dir, ...files]);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
};

async function mapLimit(items, limit, work) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    for (;;) {
      const i = next;
      next += 1;
      if (i >= items.length) return;
      out[i] = await work(items[i], i);
    }
  }));
  return out;
}

test('every script parses: node --check, py_compile, bash -n', OPT, async (t) => {
  const byExt = (ext) => ALL.filter((file) => file.endsWith(ext));
  const problems = [];
  const javascript = [...byExt('.js'), ...byExt('.mjs')];
  const said = await mapLimit(javascript, 8, (file) => nodeCheck(file));
  javascript.forEach((file, i) => { if (said[i]) problems.push(`${path.relative(ROOT, file)}: node --check — ${said[i]}`); });
  for (const file of byExt('.sh')) {
    const note = await bashCheck(file);
    if (note) problems.push(`${path.relative(ROOT, file)}: bash -n — ${note}`);
  }
  const python = byExt('.py');
  if (python.length && hasPython) {
    const note = await pythonCheck(python);
    if (note) problems.push(`py_compile — ${note}`);
  }
  t.diagnostic(`${javascript.length} js with node ${process.version}, ${python.length} py${hasPython ? ' with py_compile' : ' — python3 is not here, skipped'}, ${byExt('.sh').length} sh with bash -n`);
  assert.ok(ALL.length >= 150, `${ALL.length} files found`);
  assert.deepStrictEqual(problems, []);
});

test('a file that does not parse is reported by each check', OPT, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'syntax-'));
  try {
    fs.writeFileSync(path.join(dir, 'broken.js'), 'function f( {\n');
    fs.writeFileSync(path.join(dir, 'broken.sh'), 'if [ test ]; then echo x\n');
    assert.notStrictEqual(await nodeCheck(path.join(dir, 'broken.js')), '');
    assert.notStrictEqual(await bashCheck(path.join(dir, 'broken.sh')), '');
    if (hasPython) {
      fs.writeFileSync(path.join(dir, 'broken.py'), 'def f(:\n    pass\n');
      assert.notStrictEqual(await pythonCheck([path.join(dir, 'broken.py')]), '');
    }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
