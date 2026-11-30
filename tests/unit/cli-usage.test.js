'use strict';
// Every script of this collection answers `--help`: its own usage on stdout, exit 0, and nothing
// else of it runs — and never a stack trace. Until v1.9.10, of 134 scripts that could be asked, 39
// read `--help` as a file name and ended in a stack trace, 9 did their default work, and the rest
// printed their usage with three different exit codes on two streams. scripts/lib/usage.js gives
// the JavaScript ones one way; the Python and shell scripts answer the same.
// "Its own": from v1.9.10 to v1.10.0 six scripts printed the usage of a library they load — it
// answered `--help` as it loaded, before the script's own first statement — and this test took
// any usage for the right one. A library answers only when it is the program now.
// A script that needs arguments and is given none is not started here: some scripts do real work
// with no arguments (export, generate, start a server) — tests/unit/scripts-syntax.test.js does
// not start them either.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile, spawnSync } = require('child_process');
const { promisify } = require('util');

const exec = promisify(execFile);
const ROOT = path.join(__dirname, '..', '..');
const SCRIPTS = path.join(ROOT, 'scripts');
const OPT = { timeout: 120000 };
const STACK = /\n\s+at .+:\d+:\d+\)/;

// what `--help` gets from a script: null when it is the usage — the script's own — and nothing else
async function askHelp(file) {
  const ext = path.extname(file);
  const command = ext === '.py' ? 'python3' : ext === '.sh' ? 'bash' : process.execPath;
  let r;
  try {
    const out = await exec(command, [file, '--help'], { cwd: ROOT, timeout: 20000, maxBuffer: 1 << 22 });
    r = { status: 0, stdout: out.stdout, stderr: out.stderr };
  } catch (error) {
    r = { status: Number.isInteger(error.code) ? error.code : null, stdout: error.stdout || '', stderr: error.stderr || '' };
  }
  if (r.status !== 0) return `exit ${r.status}: ${(r.stderr.split('\n')[0] || r.stdout.split('\n')[0] || '').slice(0, 120)}`;
  if (STACK.test(r.stderr)) return 'a stack trace on stderr';
  if (!/\busage\b/i.test(r.stdout)) return `no usage on stdout: ${JSON.stringify(r.stdout.slice(0, 80))}`;
  // its own usage: what is printed names the script asked (with or without its extension — jsro.js
  // is "jsro"). Until v1.10.1 this was not asked, and six scripts that load a library which
  // answered `--help` as it loaded printed that library's usage in place of their own
  const name = path.basename(file);
  if (!r.stdout.includes(name) && !r.stdout.includes(name.replace(/\.(js|py|sh)$/, ''))) return `not its own usage: ${JSON.stringify(r.stdout.slice(0, 80))}`;
  return null;
}
const hasPython = spawnSync('python3', ['-c', 'pass']).status === 0;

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

test('every script answers --help: the usage on stdout, exit 0, no stack trace', OPT, async (t) => {
  // scripts/, and public/scripts/ where the workspace has it (in the exported bundle its file is in scripts/)
  const list = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir).filter((name) => /\.(js|py|sh)$/.test(name) && !name.startsWith('.')).sort().map((name) => path.join(dir, name)) : []);
  const all = [...list(SCRIPTS), ...list(path.join(ROOT, 'public', 'scripts'))];
  const problems = [];
  const asked = all.filter((file) => !file.endsWith('.py') || hasPython);
  await mapLimit(asked, 8, async (file) => {
    const problem = await askHelp(file);
    if (problem) problems.push(`${path.relative(ROOT, file)}: ${problem}`);
  });
  const count = (ext) => asked.filter((file) => file.endsWith(ext)).length;
  t.diagnostic(`${asked.length} scripts asked (${count('.js')} js, ${count('.py')} py, ${count('.sh')} sh)${hasPython ? '' : ' — python3 is not here, the .py files are skipped'}`);
  assert.ok(all.length >= 160, `${all.length} scripts found`);
  assert.deepStrictEqual(problems, []);
});

test('-h is the same request', OPT, async () => {
  for (const name of ['inspect_obfuscation_family.js', 'trace_module_graph.js']) {
    const file = path.join(SCRIPTS, name);
    const a = await execFileAsync(file, '--help');
    const b = await execFileAsync(file, '-h');
    assert.strictEqual(a.status, 0);
    assert.deepStrictEqual(b, a, name);
  }
});

// the way a script that reads `--help` as a file is told from one that answers — held by a script
// written to do the first
async function execFileAsync(file, arg) {
  try {
    const out = await exec(process.execPath, [file, arg], { cwd: ROOT, timeout: 20000 });
    return { status: 0, stdout: out.stdout };
  } catch (error) {
    return { status: error.code, stdout: error.stdout || '' };
  }
}

test('a script that does not answer --help is reported, as this test says it is', OPT, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'no-help-'));
  try {
    fs.writeFileSync(path.join(dir, 'reads-it-as-a-file.js'), "console.log(require('fs').readFileSync(process.argv[2], 'utf8').length);\n");
    fs.writeFileSync(path.join(dir, 'works-anyway.js'), "console.log('did some work');\n");
    fs.writeFileSync(path.join(dir, 'answers.js'), "if (process.argv.includes('--help')) { console.log('Usage: answers.js <file>'); process.exit(0); }\n");
    assert.match(await askHelp(path.join(dir, 'reads-it-as-a-file.js')), /^exit 1: /);
    assert.match(await askHelp(path.join(dir, 'works-anyway.js')), /^no usage on stdout/);
    // a script given a file to read answers --help before it reads anything — the point of the
    // helper: the usage is what scripts/lib/usage.js prints, from the first statement that runs
    const helper = path.join(dir, 'with-helper.js');
    fs.writeFileSync(helper, "const USAGE = 'Usage: with-helper.js <file>';\nconst { help } = require(" + JSON.stringify(path.join(SCRIPTS, 'lib', 'usage.js')) + ");\nhelp(USAGE);\nconsole.log(require('fs').readFileSync(process.argv[2], 'utf8').length);\n");
    assert.strictEqual(await askHelp(helper), null);
    // a library that answers as it loads, and a script that loads it before its own first statement:
    // what comes out is the library's usage — reported, not taken for the script's
    const library = path.join(dir, 'lib-with-help.js');
    fs.writeFileSync(library, "const { help } = require(" + JSON.stringify(path.join(SCRIPTS, 'lib', 'usage.js')) + ");\nhelp('Usage: lib-with-help.js <file>');\nmodule.exports = {};\n");
    const script = path.join(dir, 'loads-a-library.js');
    fs.writeFileSync(script, `require(${JSON.stringify(library)});\nconst { help } = require(${JSON.stringify(path.join(SCRIPTS, 'lib', 'usage.js'))});\nhelp('Usage: loads-a-library.js <file>');\n`);
    assert.match(await askHelp(script), /^not its own usage/);
    // with the library answering only as the program, the script's own usage is what comes out
    fs.writeFileSync(library, "const { help } = require(" + JSON.stringify(path.join(SCRIPTS, 'lib', 'usage.js')) + ");\nif (require.main === module) help('Usage: lib-with-help.js <file>');\nmodule.exports = {};\n");
    assert.strictEqual(await askHelp(script), null);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('usage() on a wrong argument: the usage on stderr, the exit code the script gives', OPT, () => {
  // run_ast_pipeline.js exits 2 on a wrong option, har_to_bundle.js 2 without a file,
  // function_diff.js 1 — each kept the code it had before v1.9.10, and says its usage
  for (const [name, args, code] of [['run_ast_pipeline.js', ['--nonsense'], 2], ['har_to_bundle.js', [], 2], ['function_diff.js', [], 1]]) {
    const run = spawnSync(process.execPath, [path.join(SCRIPTS, name), ...args], { cwd: ROOT, encoding: 'utf8', timeout: 20000 });
    assert.strictEqual(run.status, code, `${name}: exit ${run.status}`);
    assert.match(run.stderr, /\busage\b/i, name);
    assert.doesNotMatch(run.stderr, STACK, name);
  }
});

test('finish(): the whole report arrives before the exit code, with timers still pending', OPT, () => {
  // `console.log(…)` followed by `process.exit(…)` cut the gym solver's JSON report to its first
  // 8 KB on Node 18 and 20, when stdout was a pipe and the realms' timers were still pending —
  // until v1.10.0. (On Node 22 and 24 the same two lines lost nothing, so the old way is not
  // asserted to fail here: what is asserted is that the helper's report arrives whole, everywhere)
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'finish-'));
  try {
    const script = path.join(dir, 'reports.js');
    const helper = path.join(SCRIPTS, 'lib', 'usage.js');
    const report = 'x'.repeat(300000);
    fs.writeFileSync(script, [
      `const { finish } = require(${JSON.stringify(helper)});`,
      `const report = ${JSON.stringify(report)};`,
      'setInterval(() => {}, 20);   // pending for good, as the gym realms are',
      'finish(JSON.stringify({ report }), 3);',
      '',
    ].join('\n'));
    const r = spawnSync(process.execPath, [script], { encoding: 'utf8', timeout: 20000, maxBuffer: 1 << 22 });
    assert.strictEqual(r.status, 3, r.stderr);
    assert.strictEqual(r.stdout, `${JSON.stringify({ report })}\n`, `${r.stdout.length} bytes arrived`);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
