'use strict';
// A stranger's command lines: every script that takes a path is asked the way its own usage line
// spells its arguments, with each required slot holding a path that does not exist — then a binary
// file, a directory, an empty file. What each has to answer:
//   a path that does not exist, a binary file — its usage or a reason, on stderr, and an exit code
//   that is not 0: never a stack trace, and never a report and exit 0 (a plan for a target that is
//   not there)
//   a directory, an empty file — never a stack trace; what is answered besides that is each
//   script's to say (a script that takes a directory may work with it; an empty program is a
//   program)
// Scripts that act on whatever they are given — a release, an install, a server, the network, the
// catalog — are not started here at all. Until v1.10.1, of 143 scripts asked with a path that did
// not exist (as the one positional): 41 answered with a stack trace and 24 with a report and exit
// 0. scripts/lib/input.js is the one way to read now.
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
const OPT = { timeout: 600000 };
const STACK = /\n\s+at [^\n]+:\d+:\d+\)?\s*(\n|$)|Traceback \(most recent call last\)|^\s+File "[^"]+", line \d+/m;
// not started: what they are given is not a file to look at
const SKIP = new Set([
  'make_release.sh', 'publish_release.sh', 'install_local.sh', 'export_public_skill.js', 'refresh_public_release.js', 'trace_script_evidence.js',
  'run_live_validation.js', 'start_debug_browser.sh', 'start_local_js_reverse_mcp.sh', 'check_debug_browser.sh', 'verify_cf_solve_capability.sh',
  'cdp_minibrowser.js', 'cf_clearance_harvest.py', 'cf_fetch_with_clearance.py', 'serve_form_challenge_fixture.py', 'audit_browser_free.py',
  'verify_recaptcha_capability.py', 'check_js_reverse_ops_deps.py', 'check_local_js_reverse_mcp.py', 'gym_generate_targets.js', 'gym_run.js',
  'gym_generic_solver.js', 'generate_public_router_docs.js', 'run_public_benchmarks.js', 'run_trigger_evals.js', 'generate_scripts_catalog.js',
  // the scorecard is made by running the public benchmark suite; asked with a path it ran the whole
  // suite here, beside the integration test's own run of it (v1.11.0)
  'generate_capability_scorecard.js',
]);
const hasPython = spawnSync('python3', ['-c', 'pass']).status === 0;
// BAD_INPUT_ONLY=<name,name,…>: the sweep over those scripts alone (to look at one)
const onlyNames = (process.env.BAD_INPUT_ONLY || '').split(',').filter(Boolean);
const scripts = () => fs.readdirSync(SCRIPTS)
  .filter((name) => /\.(js|py|sh)$/.test(name) && !name.startsWith('.') && !SKIP.has(name))
  .filter((name) => !name.endsWith('.py') || hasPython)
  .filter((name) => !onlyNames.length || onlyNames.includes(name))
  .sort();
const command = (name) => (name.endsWith('.py') ? 'python3' : name.endsWith('.sh') ? 'bash' : process.execPath);
const noStack = (run) => !STACK.test(run.stderr) && !STACK.test(run.stdout);
const firstLine = (text) => (text.split('\n').find((line) => line.trim()) || '').slice(0, 110);

async function ask(name, args, cwd) {
  try {
    const out = await exec(command(name), [path.join(SCRIPTS, name), ...args], { cwd, timeout: 30000, maxBuffer: 1 << 22, env: { ...process.env, HOME: cwd, JSRO_EVIDENCE_PROBE: 'input' } });
    return { status: 0, stdout: out.stdout, stderr: out.stderr };
  } catch (error) {
    return { status: Number.isInteger(error.code) ? error.code : null, stdout: error.stdout || '', stderr: error.stderr || '' };
  }
}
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

// what a script asks for, from its own usage line: each required slot — a positional `<…>`, and the
// `<…>` value of a required option — holds the input under test. A usage with alternatives
// (`dump|restore`), one that spells no slot, or one this does not read, is not generated: the input
// is given as the one positional then. A slot that is not a file (a url, text) is left a bare
// word, so that nothing is asked of the network
const INPUT = '\u0000input\u0000';
const WORD = '\u0000word\u0000';
const escapeRe = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const notAFile = /url|host|cookie|expr|script|text|name|label|value|regex|pattern|selector|json-pair|seconds|ms|count|id\b|cmd|command|word|query|dir-name/i;
function commandLine(name, usage) {
  const line = usage.split('\n').find((l) => /usage/i.test(l)) || '';
  const at = line.search(new RegExp(`(?:^|\\s)(?:node\\s+)?(?:\\S*[/\\\\])?${escapeRe(name)}\\b`));
  if (at < 0) return null;
  const rest = line.slice(at).trimStart().replace(new RegExp(`^(node\\s+)?(\\S*[/\\\\])?${escapeRe(name)}`), '').replace(/\[[^\]]*\]/g, '').trim();
  if (!rest || /[|…]/.test(rest)) return null;
  const tokens = rest.match(/--?[a-zA-Z][\w-]*|<[^<>]+>|\S+/g) || [];
  const args = [];
  const inputs = [];   // what was given as a slot for the input: the option and its slot, or the positional
  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];
    if (/^--?[a-zA-Z]/.test(token)) {
      const next = tokens[i + 1];
      if (next && /^<.+>$/.test(next)) {
        const file = !notAFile.test(next);
        args.push(token, file ? INPUT : WORD);
        if (file) inputs.push(`${token} ${next}`);
        i += 1;
      } else args.push(token);
    } else if (/^<.+>$/.test(token)) {
      if (notAFile.test(token)) args.push(WORD);
      else { args.push(INPUT); inputs.push(token); }
    } else return null;
  }
  return { args, inputs };
}
// every script's arguments, found once. `jsonOnly`: every slot for the input asks for a JSON file
// (so a JSON of another shape can stand in all of them, and no slot is a path to write to)
let lines = null;
async function commandLines(t) {
  if (lines) return lines;
  const asked = scripts();
  const found = await mapLimit(asked, 8, async (name) => {
    const help = await ask(name, ['--help'], os.tmpdir());
    const line = help.status === 0 ? commandLine(name, help.stdout) : null;
    return line && line.args.length ? line : null;
  });
  // asked are the scripts whose usage names a slot for the input: one that takes no file at all
  // (a scorecard, a self-test — its usage names no slot) is left out. One whose usage this cannot
  // read is asked with the input as the bare positional, `shaped: false`: held to no stack trace,
  // not to a refusal (a positional its usage does not declare is another matter, left as it is)
  lines = asked.map((name, i) => ({ name, args: found[i] ? found[i].args : [INPUT], shaped: Boolean(found[i]), slot: !found[i] || found[i].args.includes(INPUT), jsonOnly: Boolean(found[i] && found[i].inputs.length) && found[i].inputs.every((text) => /json/i.test(text)) }))
    .filter((line) => line.slot);
  t.diagnostic(`${asked.length} scripts: ${lines.filter((l) => l.shaped && l.args.length > 1).length} asked with the slots their usage requires, ${lines.filter((l) => l.shaped && l.args.length === 1).length} with the input as the one positional (their usage's own), ${lines.filter((l) => !l.shaped).length} with it as the one positional (their usage spells no slot this reads), ${asked.length - lines.length} not asked (no slot for a file); ${lines.filter((l) => l.jsonOnly).length} of the asked take a JSON file in every slot${hasPython ? '' : ' — python3 is not here, the .py files are skipped'}`);
  return lines;
}

async function sweep(t, kind, makeInput, holds, only = null) {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), `bad-input-${kind.replace(/\W+/g, '-')}-`));
  try {
    const runsDir = path.join(ROOT, 'runs');
    const runsBefore = fs.existsSync(runsDir) ? fs.readdirSync(runsDir).sort().join('|') : '';
    const all = (await commandLines(t)).filter((line) => !only || only(line));
    // every script in a directory of its own, with an input of its own: a script asked with a
    // path as its output slot writes a file there, and must not make another script's missing
    // input appear (it did, when they shared one)
    const results = await mapLimit(all, 8, async ({ name, args, shaped }, i) => {
      const own = path.join(work, `case-${i}`);
      fs.mkdirSync(own);
      const input = makeInput(own);
      const dirsBefore = fs.readdirSync(own).sort().join('|');
      const run = await ask(name, args.map((a) => (a === INPUT ? input : a === WORD ? 'x' : a)), own);
      return { name, run, shaped };
    });
    const problems = [];
    for (const { name, run, shaped } of results) {
      const verdict = holds(run, shaped);
      if (verdict) problems.push(`${name}: ${verdict} — exit ${run.status}, ${JSON.stringify(firstLine(run.stderr || run.stdout))}`);
    }
    const runsAfter = fs.existsSync(runsDir) ? fs.readdirSync(runsDir).sort().join('|') : '';
    if (runsBefore !== runsAfter) problems.push(`a directory was made under the skill's runs/ for a target that is not there (${runsAfter.replace(runsBefore, '').slice(0, 80)})`);
    t.diagnostic(`${results.length} scripts asked with ${kind}; ${problems.length} do not answer as they must`);
    assert.ok(onlyNames.length || results.length >= (only ? 30 : 110), `${results.length} scripts asked${only ? ' (of the scripts that take a JSON file in every slot)' : ''}`);
    assert.deepStrictEqual(problems, []);
  } finally { fs.rmSync(work, { recursive: true, force: true }); }
}
// its usage or a reason, on stderr, and an exit code that is not 0 — never a stack trace
// (a validator writes its verdict to stdout: then the verdict has to say what is missing)
const REASON = /not a directory|does not exist|no such file|not found|missing|cannot read|not a (?:text|regular)|is a directory|ENOENT|usage/i;
const saidWith = (run) => Number.isInteger(run.status) && run.status !== 0 && noStack(run) && (run.stderr.trim().length > 0 || REASON.test(run.stdout));
const refused = (run, shaped = true) => {
  if (!shaped) return noStack(run) ? null : 'a stack trace';
  if (run.status === 0) return 'exit 0 — an answer for a target that is not there';
  if (!noStack(run)) return 'a stack trace';
  if (!saidWith(run)) return 'neither its usage nor a reason on stderr';
  return null;
};

test('a path that does not exist: the usage or a reason on stderr, an exit that is not 0 — never a stack trace, never a report', OPT, async (t) => {
  await sweep(t, 'a path that does not exist', (work) => path.join(work, 'no-such-file.js'), refused);
});

test('a binary file: the same', OPT, async (t) => {
  await sweep(t, 'a binary file', (work) => {
    const file = path.join(work, 'binary.js');
    fs.writeFileSync(file, Buffer.from([0x00, 0x01, 0x02, 0xff, 0xfe, 0x00, 0x7f, 0x03, 0x00, 0x01]));
    return file;
  }, refused);
});

test('a directory and an empty file: never a stack trace', OPT, async (t) => {
  await sweep(t, 'a directory', (work) => {
    const dir = path.join(work, 'a-dir');
    fs.mkdirSync(dir);
    return dir;
  }, (run) => (noStack(run) ? null : 'a stack trace'));
  await sweep(t, 'an empty file', (work) => {
    const file = path.join(work, 'empty.js');
    fs.writeFileSync(file, '');
    return file;
  }, (run) => (noStack(run) ? null : 'a stack trace'));
});

// a file that is JSON and not what the script meant to read (v1.10.2). On the 1.10.1 code, of 42
// scripts asked for a JSON file that held `null`, 39 read a property of it and ended in a stack
// trace; a number or a string did it to nine, an array to seven, `{}` to six (a graph was asked
// for and an object with no modules given)
test('a JSON file that holds null or a number: refused in a sentence; one that holds an array or an empty object: never a stack trace', OPT, async (t) => {
  const jsonOnly = (line) => line.jsonOnly;
  const shape = (text) => (work) => {
    const file = path.join(work, 'shape.json');
    fs.writeFileSync(file, `${text}\n`);
    return file;
  };
  for (const [what, text] of [['null', 'null'], ['a number', '42'], ['a string', '"text"']]) {
    await sweep(t, `a JSON file that holds ${what}`, shape(text), refused, jsonOnly);
  }
  for (const [what, text] of [['an array', '[]'], ['an empty object', '{}']]) {
    await sweep(t, `a JSON file that holds ${what}`, shape(text), (run) => (noStack(run) ? null : 'a stack trace'), jsonOnly);
  }
  // a graph was asked for and a file of another JSON given: the six tools that take one say which
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bad-input-graph-'));
  try {
    fs.writeFileSync(path.join(dir, 'evidence.json'), '{}\n');
    for (const name of ['decode_eval_wrapper.js', 'extract_module_entry_contract.js', 'extract_packed_eval_payload.js', 'extract_request_neighborhood.js', 'validate_vm_bind_patch.js', 'validate_vm_trampoline_patch.js']) {
      const run = await ask(name, [path.join(dir, 'evidence.json')], dir);
      assert.strictEqual(run.status, 2, `${name}: exit ${run.status}\n${run.stderr}`);
      assert.match(run.stderr.replace(/\n/g, ' '), /cannot read .*evidence\.json — it is JSON, but not a module graph — trace_module_graph\.js --json writes one/, name);
      assert.doesNotMatch(run.stderr + run.stdout, STACK);
    }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

// the helpers themselves
test('scripts/lib/input.js reads what readFileSync read, and refuses each case in one sentence, exit 2', OPT, () => {
  const helper = path.join(SCRIPTS, 'lib', 'input.js');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'input-helper-'));
  const asMain = (script, ...args) => {
    const r = spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', timeout: 20000 });
    return { status: r.status, stdout: r.stdout, stderr: r.stderr };
  };
  try {
    fs.writeFileSync(path.join(dir, 'json.js'), '{"a": 1}\n');
    fs.writeFileSync(path.join(dir, 'half.js'), '{"a": 1');
    fs.writeFileSync(path.join(dir, 'empty.js'), '');
    fs.writeFileSync(path.join(dir, 'utf16.js'), Buffer.from('var a = 1;\n', 'utf16le'));
    fs.writeFileSync(path.join(dir, 'binary.js'), Buffer.from([0x30, 0x00, 0x31, 0x00]));
    fs.mkdirSync(path.join(dir, 'a-dir'));
    const script = path.join(dir, 'asks.js');
    const run = (body, ...args) => {
      fs.writeFileSync(script, `const input = require(${JSON.stringify(helper)});\n${body}\n`);
      return asMain(script, ...args);
    };
    // the same text as readFileSync, on every text file of the fixture collection
    const same = path.join(dir, 'same.js');
    fs.writeFileSync(same, [
      `const input = require(${JSON.stringify(helper)}); const fs = require('fs'); const path = require('path');`,
      'let n = 0; let binary = 0;',
      '(function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (/\\.(js|mjs|json|html|har|txt|map)$/.test(p)) {',
      '  const buffer = fs.readFileSync(p); if (input.looksBinary(buffer)) { binary += 1; continue; }',
      '  if (input.textFile(p) !== buffer.toString("utf8")) throw new Error("differs: " + p); n += 1; } } })(process.argv[2]);',
      'console.log(JSON.stringify({ same: n, binary }));',
      '',
    ].join('\n'));
    const r = asMain(same, path.join(ROOT, 'tests', 'fixtures'));
    const read = JSON.parse(r.stdout);
    assert.ok(read.same > 100, `${read.same} files${r.stderr}`);
    assert.strictEqual(read.binary, 0, 'no fixture carries NUL bytes (one that does is not compared here)');
    let out = run('console.log(JSON.stringify({ text: input.textFile(process.argv[2]), json: input.jsonFile(process.argv[3]), dir: input.inputDir(process.argv[4]) }));', path.join(dir, 'json.js'), path.join(dir, 'json.js'), dir);
    assert.strictEqual(out.status, 0, out.stderr);
    assert.deepStrictEqual(JSON.parse(out.stdout), { text: '{"a": 1}\n', json: { a: 1 }, dir });
    // the reasons: one line each, the script's name and "cannot read" in front
    const cases = [
      [path.join(dir, 'nowhere.js'), 'textFile', /asks\.js: cannot read .*nowhere\.js — it does not exist \(given as the input\)/],
      [dir, 'textFile', /asks\.js: cannot read .* — it is a directory, and the input is a file/],
      [path.join(dir, 'nowhere'), 'inputDir', /asks\.js: cannot read .*nowhere — it does not exist/],
      [dir, 'inputDir', null],
      [path.join(dir, 'json.js'), 'inputDir', /asks\.js: cannot read .*json\.js — it is not a directory/],
      [path.join(dir, 'utf16.js'), 'textFile', /— it is not a text file \(NUL bytes in its first 8 KB: a binary file, or UTF-16\)/],
      [path.join(dir, 'half.js'), 'jsonFile', /— it is not JSON \(/],
      [path.join(dir, 'empty.js'), 'jsonFile', /— it is empty, and JSON was expected/],
    ];
    for (const [file, how, expected] of cases) {
      out = run(`input.${how}(process.argv[2]); console.log('went on');`, file);
      if (expected === null) { assert.strictEqual(out.status, 0, out.stderr); continue; }
      assert.strictEqual(out.status, 2, `${how} ${file}: exit ${out.status}\n${out.stderr}`);
      assert.doesNotMatch(out.stdout, /went on/);
      assert.match(out.stderr.replace(/\n/g, ' '), expected);
      assert.strictEqual(out.stderr.trim().split('\n').length, 1, out.stderr);
    }
    // an output file whose directory is not there, or is a file
    out = run('input.outputFile(process.argv[2]); console.log("went on");', path.join(dir, 'nowhere', 'out.json'));
    assert.strictEqual(out.status, 2, out.stderr);
    assert.match(out.stderr, /asks\.js: cannot write .*out\.json — the directory it would be written to is not there/);
    out = run('input.outputFile(process.argv[2]); console.log("went on");', path.join(dir, 'json.js', 'out.json'));
    assert.strictEqual(out.status, 2, out.stderr);
    assert.match(out.stderr, /is a file, not a directory/);
    // a script that means to answer such a case itself: isFile() and looksBinary() ask, and end nothing
    out = run('console.log(input.isFile(process.argv[2]).toString(), input.looksBinary(require("fs").readFileSync(process.argv[3])).toString(), input.outputFile(process.argv[4]));', path.join(dir, 'json.js'), path.join(dir, 'utf16.js'), path.join(dir, 'out.json'));
    assert.strictEqual(out.status, 0, out.stderr);
    assert.strictEqual(out.stdout.trim(), 'true true ' + path.join(dir, 'out.json'));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

// what the 1.9.7 review did not ask: an output file whose directory is not there (a stack trace
// until v1.10.1, and 119 other writes like it), and a pass named twice in --passes (it ran twice)
test('an output file whose directory is not there, and a pass named twice: said on stderr, exit 2, nothing written', OPT, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bad-output-'));
  const run = (name, args) => {
    // marked for the evidence tracer: these starts say that the tool refuses, not what it does with an input
    const r = spawnSync(process.execPath, [path.join(SCRIPTS, name), ...args], { cwd: ROOT, encoding: 'utf8', timeout: 30000, env: { ...process.env, JSRO_EVIDENCE_PROBE: 'input' } });
    return { status: r.status, stdout: r.stdout, stderr: r.stderr };
  };
  try {
    fs.writeFileSync(path.join(dir, 'in.js'), 'var a = 1;\n');
    const target = path.join(dir, 'no-such-dir', 'out');
    const cases = [
      ['trace_module_graph.js', [path.join(dir, 'in.js'), '--json', `${target}.json`], /cannot write .*out\.json — the directory it would be written to is not there/],
      // (a packed file: with a plain one the tool stops before the write, with "nothing decoded")
      ['decode_eval_wrapper.js', [path.join(ROOT, 'tests', 'fixtures', 'static-toolchain', 'packer-62.js'), '--output', `${target}.js`], /cannot write .*out\.js — the directory/],
      ['extract_request_contract.js', [path.join(dir, 'in.js'), '--output', `${target}.json`], /cannot write .*out\.json — the directory/],
    ];
    for (const [name, args, expected] of cases) {
      const r = run(name, args);
      assert.strictEqual(r.status, 2, `${name}: exit ${r.status}\n${r.stderr}`);
      assert.match(r.stderr, expected);
      assert.doesNotMatch(r.stderr + r.stdout, STACK);
    }
    assert.ok(!fs.existsSync(path.join(dir, 'no-such-dir')), 'the directory was not made');
    const twice = run('run_ast_pipeline.js', [path.join(dir, 'in.js'), path.join(dir, 'out.js'), '--passes', 'proxy-inline,proxy-inline']);
    assert.strictEqual(twice.status, 2, twice.stderr);
    assert.match(twice.stderr, /a pass is named twice in --passes: proxy-inline/);
    assert.ok(!fs.existsSync(path.join(dir, 'out.js')), 'nothing was written');
    // the same pass once, with another: fine
    const once = run('run_ast_pipeline.js', [path.join(dir, 'in.js'), path.join(dir, 'out.js'), '--passes', 'proxy-inline,empty-prune']);
    assert.strictEqual(once.status, 0, once.stderr);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
