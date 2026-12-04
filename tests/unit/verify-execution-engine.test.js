'use strict';
// scripts/verify_execution_engine.py and tests/helpers/second-engine-runner.py say what an execution
// engine for page script is held to. Here neither is given an installed engine — the public CI has
// none — but a stand-in: a backend whose engine is Node, written to a directory of its own by this
// file and handed over with --backends / SECOND_ENGINE_BACKENDS. What is held (v1.11.0):
//   the report: every field of the card with the engine's answer and a verdict — exit 0 when they
//   all hold, 1 when one does not, and the failing line says what a browser answers;
//   an engine that hangs on a script that never returns, or loses its process on it: one failed
//   line either way, and the rest of the report is still there (the probes run in children);
//   an engine that is not importable, a backend that is not in this copy: one line, exit 1;
//   the arguments: one line and exit 2, never a traceback, and nothing is started;
//   the runner: a program's answer is what it printed and the error it threw;
//   the property test over the runner: the programs answer under the stand-in what they answer
//   under Node — and a stand-in that answers another way is reported.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.join(__dirname, '..', '..');
const SCRIPT = path.join(ROOT, 'scripts', 'verify_execution_engine.py');
const RUNNER = path.join(ROOT, 'tests', 'helpers', 'second-engine-runner.py');
const PROPERTY = path.join(ROOT, 'tests', 'property', 'pipeline-behaviour.test.js');
const CHROME = fs.readFileSync(path.join(ROOT, 'tests', 'fixtures', 'engine-cards', 'chromium-158-macos.json'), 'utf8');
const OPT = { timeout: 180000 };
const STACK = /\n\s+at [^\n]+:\d+:\d+\)?\s*(\n|$)|Traceback \(most recent call last\)|^\s+File "[^"]+", line \d+/m;
const hasPython = spawnSync('python3', ['-c', 'pass']).status === 0;
const SKIP = { skip: !hasPython && 'python3 is not here' };
const firstLine = (text) => (text.split('\n').find((line) => line.trim()) || '').slice(0, 160);

// a backend whose engine is Node: the contract of scripts/lib/engine_pyv8c.py, with what it is asked
// for read from files beside it —
//   card.txt        the card, answered as Chrome did (a JSON text) — or [object Object], the string "__raise__"
//   runaway.txt     ok | hang | signal | exit
//   answers.txt     what every program is to answer (the stand-in then does not run it)
//   unavailable.txt a reason, and the "engine" is not importable
const STAND_IN = String.raw`import json, os, re, signal, subprocess, sys, time
from pathlib import Path

HERE = Path(__file__).resolve().parent
NAME = 'stand_in'


class JsError(Exception):
    def __init__(self, name, message):
        super().__init__(name + ': ' + message)
        self.name, self.message = name, message


def version():
    return '0 (Node behind a stand-in)'


def available():
    note = HERE / 'unavailable.txt'
    return (False, note.read_text(encoding='utf-8').strip()) if note.is_file() else (True, None)


def open_page(timeout):
    return {'code': []}


def _node(source):
    run = subprocess.run(['node', '-e', source], capture_output=True, text=True, timeout=60)
    return run.returncode, run.stdout, run.stderr


def _error(text):
    found = re.search(r'^([A-Z][A-Za-z]*Error): (.*)$', text, re.M)
    return JsError(found.group(1), found.group(2).strip()) if found else RuntimeError(text[-200:] or 'node ended')


def _unmarked(out):
    return json.loads(out[out.rindex('<<R>>') + 5:].strip()) if '<<R>>' in out else out.strip()


def _run(page, tail=None):
    # each part in a try of its own: an earlier part that threw runs as far again, and is not raised twice
    blocks = ['var __last = null; var __v;']
    for i, block in enumerate(page['code']):
        blocks.append('try {\n' + block + '\n} catch (e) { ' + ('__last = e;' if i == len(page['code']) - 1 else '') + ' }')
    value = '(function () { try { return ' + tail + "; } catch (e2) { return ''; } })()" if tail else "''"
    status, out, err = _node('\n'.join(blocks) + "\nprocess.stdout.write('<<R>>' + JSON.stringify({ out: " + value + ", err: __last ? __last.name + ': ' + __last.message : null }) + '\\n');")
    if status != 0:
        raise _error(err)
    return _unmarked(out)


def evaluate(page, code):
    if code.startswith('// engine-calibration-card'):
        note = HERE / 'card.txt'
        if note.is_file():
            text = note.read_text(encoding='utf-8')
            if text.strip() == '__raise__':
                raise JsError('SyntaxError', 'the stand-in raises on the card')
            if text.lstrip().startswith('{'):
                return text
        status, out, err = _node("try { process.stdout.write('<<R>>' + String(" + code + ") + '\\n'); } catch (e) { console.error(e.name + ': ' + e.message); process.exit(1); }")
        if status != 0:
            raise _error(err)
        return out[out.index('<<R>>') + 5:].strip()
    if code == 'throw new TypeError("boom")':
        raise JsError('TypeError', 'boom')
    if len(code) < 200 and not page['code']:
        # one expression on its own: asked for its value
        status, out, err = _node("try { process.stdout.write('<<R>>' + JSON.stringify((" + code + ") === undefined ? 'undefined' : (" + code + ")) + '\\n'); } catch (e) { console.error(e.name + ': ' + e.message); process.exit(1); }")
        if status != 0:
            raise _error(err)
        return _unmarked(out)
    page['code'].append(code)
    # this stand-in has no page of its own: everything asked of it so far is run again by Node each time
    if not code.startswith('__secondEngineLog__.join'):
        result = _run(page)
        if result['err']:
            name, message = result['err'].split(':', 1)
            raise JsError(name, message.strip())
        return 0
    other = HERE / 'answers.txt'
    if other.is_file():
        page['code'] = []
        return other.read_text(encoding='utf-8').strip()
    result = _run(page, page['code'][-1])
    page['code'] = []
    return result['out']


def error_of(err):
    return '%s: %s' % (err.name, err.message)


def runaway(page, seconds):
    note = HERE / 'runaway.txt'
    mode = note.read_text(encoding='utf-8').strip() if note.is_file() else 'ok'
    if mode == 'hang':
        while True:
            time.sleep(0.1)
    if mode == 'signal':
        # SIGTERM, not SIGSEGV (v1.11.2). A death by SIGSEGV writes a core dump on Linux, and a
        # process is not reaped while its core is written: the Node 24 line of the CI of v1.11.1
        # (run 47353307097) read "did not come back within 5.2 s" for a stand-in that had sent
        # itself SIGSEGV, where the same code passed on the other line and on both lines of the
        # run before. SIGTERM ends a process at once on every system. What is held is the same:
        # a probe that ends by a signal is one failed line
        os.kill(os.getpid(), signal.SIGTERM)
    if mode == 'exit':
        raise RuntimeError('the stand-in gives up')
    time.sleep(0.2)
    return {'ok': True, 'seconds': 0.2, 'detail': 'the stand-in gives control back', 'usable': True}


def values(page, expressions):
    out = {}
    for label, expression in expressions:
        try:
            out[label] = repr(evaluate(page, expression))[:48]
        except JsError as err:
            out[label] = 'raises ' + error_of(err)
    return out


def close(page):
    pass
`;

function standIn() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-stand-in-'));
  fs.writeFileSync(path.join(dir, 'engine_stand_in.py'), STAND_IN);
  return {
    dir,
    note(name, text) {
      if (text === undefined) fs.rmSync(path.join(dir, name), { force: true });
      else fs.writeFileSync(path.join(dir, name), text);
    },
    rm: () => fs.rmSync(dir, { recursive: true, force: true }),
  };
}

function run(file, args, options = {}) {
  const r = spawnSync('python3', [file, ...args], { encoding: 'utf8', timeout: 90000, maxBuffer: 1 << 24, ...options });
  return { status: r.signal ? 'signal' : r.status, stdout: r.stdout, stderr: r.stderr };
}

test('verify_execution_engine: with a stand-in answering Chrome\'s card — every check passes, exit 0, and the JSON report says the same', SKIP, (t) => {
  const s = standIn();
  t.after(s.rm);
  s.note('card.txt', CHROME);
  const report = path.join(s.dir, 'report.json');
  const r = run(SCRIPT, ['stand_in', '--backends', s.dir, '--json', report, '--timeout', '1']);
  assert.strictEqual(r.status, 0, firstLine(r.stderr));
  assert.match(r.stdout, /^engine stand_in 0 \(Node behind a stand-in\) — backend engine_stand_in\.py, Python [\d.]+ on \w+ \w+$/m);
  assert.match(r.stdout, /^verdict: 31 passed, 0 failed, 4 reported — stand_in 0 \(Node behind a stand-in\), Python [\d.]+, \d{4}-\d{2}-\d{2}$/m);
  assert.ok(!STACK.test(r.stdout) && !STACK.test(r.stderr), 'no traceback on either stream');
  assert.strictEqual((r.stdout.match(/^  pass   /gm) || []).length, 31);
  assert.strictEqual((r.stdout.match(/^  report /gm) || []).length, 4);
  const record = JSON.parse(fs.readFileSync(report, 'utf8'));
  assert.deepStrictEqual([record.engine, record.backend, record.verdict, record.counts, record.checks.length], ['stand_in', 'engine_stand_in.py', 'pass', { pass: 31, fail: 0, report: 4 }, 35]);
  assert.deepStrictEqual(record.card, JSON.parse(CHROME), 'the report carries the answers as the object they are');
  assert.deepStrictEqual([...new Set(record.checks.map((check) => check.group))].sort(), ['card', 'host']);
});

test('verify_execution_engine: a field off, or the card raising — exit 1, and the line says the field and what a browser answers', SKIP, (t) => {
  const s = standIn();
  t.after(s.rm);
  const off = JSON.parse(CHROME);
  off['toString userAgent getter'] = 'function userAgent() { [native code] }';
  s.note('card.txt', JSON.stringify(off));
  let r = run(SCRIPT, ['stand_in', '--backends', s.dir, '--timeout', '1']);
  assert.strictEqual(r.status, 1, firstLine(r.stderr));
  assert.match(r.stdout, /^  fail   toString userAgent getter: function userAgent\(\) \{ \[native code\] \} — a browser answers: native text of a getter: function get userAgent\(\) \{ \[native code\] \}$/m);
  assert.match(r.stdout, /^verdict: 30 passed, 1 failed, 4 reported/m);
  // the card with nothing but Node under it (it has a navigator and a fetch of its own, and more of a
  // browser with every version): most fails — which is the verdict too
  s.note('card.txt');
  r = run(SCRIPT, ['stand_in', '--backends', s.dir, '--timeout', '1']);
  assert.strictEqual(r.status, 1);
  assert.match(r.stdout, /^  fail   window: .* — a browser answers: window, self, top, document, navigator, location are objects/m);
  const pass = Number((r.stdout.match(/^verdict: (\d+) passed, (\d+) failed/m) || [])[1]);
  assert.ok(pass <= 14 && pass >= 3, `under Node alone: ${pass} passed`);
  s.note('card.txt', '__raise__');
  r = run(SCRIPT, ['stand_in', '--backends', s.dir, '--timeout', '1']);
  assert.strictEqual(r.status, 1);
  assert.match(r.stdout, /^  fail   the card: the engine raised: SyntaxError: the stand-in raises on the card — a browser answers:/m);
});

test('verify_execution_engine: a probe that does not come back, one that ends by a signal, one that gives up — one failed line each, and the report stands', SKIP, (t) => {
  const s = standIn();
  t.after(s.rm);
  s.note('card.txt', CHROME);
  const ask = () => run(SCRIPT, ['stand_in', '--backends', s.dir, '--timeout', '0.2']);
  s.note('runaway.txt', 'hang');
  let r = ask();
  assert.strictEqual(r.status, 1);
  assert.match(r.stdout, /^  fail   a script that never returns: it did not come back within 5\.2 s — a browser answers: control back within --timeout seconds$/m);
  assert.match(r.stdout, /^verdict: 30 passed, 1 failed, 4 reported/m);
  s.note('runaway.txt', 'signal');
  r = ask();
  assert.strictEqual(r.status, 1);
  assert.match(r.stdout, /^  fail   a script that never returns: the probe ended by signal 15 — a browser answers/m);
  assert.match(r.stdout, /^verdict: 30 passed, 1 failed, 4 reported/m);
  s.note('runaway.txt', 'exit');
  r = ask();
  assert.match(r.stdout, /^  fail   a script that never returns: the probe ended with exit code 1 — RuntimeError: the stand-in gives up — a browser answers/m);
  assert.ok(!STACK.test(r.stdout) && !STACK.test(r.stderr), "the child's traceback stays in the child");
  s.note('runaway.txt');
  assert.strictEqual(ask().status, 0);
});

test('verify_execution_engine: an engine that is not importable, a backend that is not in this copy — one line, exit 1, nothing started', SKIP, (t) => {
  const s = standIn();
  t.after(s.rm);
  s.note('unavailable.txt', 'stand_in is not importable by this Python (a reason of its own)');
  let r = run(SCRIPT, ['stand_in', '--backends', s.dir]);
  assert.strictEqual(r.status, 1);
  assert.deepStrictEqual(r.stderr.trim().split('\n'), ['verify_execution_engine.py: stand_in is not importable by this Python (a reason of its own)']);
  assert.strictEqual(r.stdout, '');
  s.note('unavailable.txt');
  r = run(SCRIPT, ['no_such_engine', '--backends', s.dir]);
  assert.strictEqual(r.status, 1);
  assert.match(r.stderr, /^verify_execution_engine\.py: no backend for engine 'no_such_engine' in this copy — this copy has [^\n]*\bstand_in\b/m);
  assert.strictEqual(r.stderr.trim().split('\n').length, 1);
  assert.strictEqual(r.stdout, '');
});

test('verify_execution_engine: the arguments are refused with one line and exit 2, never a traceback, and nothing is started', SKIP, (t) => {
  const s = standIn();
  t.after(s.rm);
  const file = path.join(s.dir, 'card.txt');
  s.note('card.txt', CHROME);
  const cases = [
    [[], /^Usage: python3 scripts\/verify_execution_engine\.py <engine>/],
    [['stand_in', 'twice'], /^Usage: python3 scripts\/verify_execution_engine\.py <engine>/],
    [['Bad-Name', '--backends', s.dir], /: unknown engine 'Bad-Name' — the word of a backend is wanted/],
    [['stand_in', '--backends', s.dir, '--nonsense', 'x'], /: unknown option --nonsense$/m],
    [['stand_in', '--backends', s.dir, '--timeout', 'x'], /: --timeout wants a number of seconds \(given 'x'\)$/m],
    [['stand_in', '--backends', s.dir, '--timeout', '0'], /: --timeout wants more than 0 and at most 120 seconds \(given 0\)$/m],
    [['stand_in', '--backends', s.dir, '--timeout'], /: --timeout wants a number of seconds$/m],
    [['stand_in', '--backends', file], /: cannot read .*card\.txt as --backends — it is not a directory$/m],
    [['stand_in', '--backends', s.dir, '--json', path.join(s.dir, 'no-such-dir', 'r.json')], /: cannot write .*r\.json — the directory it would be written to is not there/m],
    [['stand_in', '--backends', s.dir, '--json', s.dir], /: cannot write .* — it is a directory$/m],
    [['stand_in', '--backends', s.dir, '--probe', 'nonsense'], /: --probe wants card or runaway$/m],
    [[path.join(s.dir, 'card.txt'), '--backends', s.dir], /: unknown engine '.*card\.txt' — the word of a backend is wanted/],
  ];
  for (const [args, pattern] of cases) {
    const r = run(SCRIPT, args);
    assert.strictEqual(r.status, 2, `${JSON.stringify(args.slice(0, 2))}: ${firstLine(r.stderr)}`);
    assert.match(r.stderr, pattern, JSON.stringify(args.slice(0, 2)));
    assert.doesNotMatch(r.stderr, STACK, JSON.stringify(args.slice(0, 2)));
    // no engine word or two: the usage, whole; the rest: one line
    if (args.length && args[0] !== 'stand_in' && !args[0].startsWith('/')) assert.strictEqual(r.stderr.trim().split('\n').length, 1, `one line: ${JSON.stringify(r.stderr)}`);
    assert.strictEqual(r.stdout, '', JSON.stringify(args.slice(0, 2)));
  }
  const help = run(SCRIPT, ['--help']);
  assert.strictEqual(help.status, 0);
  assert.match(help.stdout, /^Usage: python3 scripts\/verify_execution_engine\.py <engine>/);
  assert.strictEqual(help.stderr, '');
});

test('second-engine-runner: a program\'s answer is what it printed and the error it threw; what it cannot do is one line', SKIP, (t) => {
  const s = standIn();
  t.after(s.rm);
  const requests = [
    { id: 'a', code: 'var out = [1, 2]; console.log(out.join("|"));' },
    { id: 'b', code: 'console.log("before"); null.x;' },
    { id: 'e', code: 'console.log({ a: 1 }, 2);' },
    { id: 'f', code: 'console.log((function () { return 7; })())' },
  ];
  const input = requests.map((request) => JSON.stringify(request) + '\n').join('') + 'not json\n' + JSON.stringify({ id: 'd' }) + '\n';
  let r = run(RUNNER, ['--engine', 'stand_in', '--backends', s.dir], { input });
  assert.strictEqual(r.status, 0, firstLine(r.stderr));
  const answers = r.stdout.trim().split('\n').map((line) => JSON.parse(line));
  assert.deepStrictEqual(answers[0], { id: 'a', ok: true, out: '1|2' });
  assert.deepStrictEqual([answers[1].id, answers[1].ok, answers[1].out, answers[1].err.split(':')[0]], ['b', false, 'before', 'TypeError']);
  assert.deepStrictEqual(answers[2], { id: 'e', ok: true, out: '{"a":1} 2' });
  assert.deepStrictEqual(answers[3], { id: 'f', ok: true, out: '7' });
  assert.strictEqual(answers[4].id, null);
  assert.match(answers[4].failed, /^the request is not JSON/);
  assert.deepStrictEqual(answers[5], { id: 'd', failed: 'the request has no code text' });
  assert.strictEqual(answers.length, 6);
  s.note('answers.txt', 'another answer');
  r = run(RUNNER, ['--engine', 'stand_in', '--backends', s.dir], { input: JSON.stringify(requests[0]) + '\n' });
  assert.deepStrictEqual(JSON.parse(r.stdout.trim()), { id: 'a', ok: true, out: 'another answer' });
  s.note('answers.txt');
  r = run(RUNNER, ['--engine', 'no_such_engine', '--backends', s.dir], { input: '{}' });
  assert.strictEqual(r.status, 1);
  assert.match(r.stderr, /^second-engine-runner\.py: no backend for engine 'no_such_engine' in this copy/m);
  r = run(RUNNER, [], { input: '{}' });
  assert.strictEqual(r.status, 2);
  assert.match(r.stderr, /^Usage: python3 tests\/helpers\/second-engine-runner\.py --engine <name>/);
  r = run(RUNNER, ['unexpected'], { input: '{}' });
  assert.strictEqual(r.status, 2);
  assert.match(r.stderr, /^second-engine-runner\.py: unexpected argument 'unexpected' — programs come in on stdin$/m);
  r = run(RUNNER, ['--help']);
  assert.strictEqual(r.status, 0);
  assert.match(r.stdout, /^Usage: python3 tests\/helpers\/second-engine-runner\.py --engine <name>/);
});

test('the property test over the runner: the programs answer under the stand-in what they answer under Node — and another answer is reported', SKIP, OPT, (t) => {
  const s = standIn();
  t.after(s.rm);
  const env = { ...process.env, FUZZ_COUNT: '6', FUZZ_FIRST_SEED: '41000', SECOND_ENGINE_PYTHON: 'python3', SECOND_ENGINE: 'stand_in', SECOND_ENGINE_BACKENDS: s.dir };
  const ask = () => { const r = spawnSync(process.execPath, ['--test', PROPERTY], { encoding: 'utf8', timeout: 120000, env }); return { status: r.status, stdout: r.stdout }; };
  let r = ask();
  assert.strictEqual(r.status, 0, r.stdout.slice(-800));
  assert.match(r.stdout, /programs also under a second engine \(stand_in\): the same outcome, stdout and error name as Node, cleaned and as they were/);
  s.note('answers.txt', 'another answer');
  r = ask();
  assert.strictEqual(r.status, 1);
  assert.match(r.stdout, /answers another way than Node/s);
  s.note('answers.txt');
  s.note('unavailable.txt', 'stand_in is away');
  r = ask();
  assert.strictEqual(r.status, 1);
  assert.match(r.stdout, /second engine: the runner ended with 1/s);
});

// the backend of pyv8c where pyv8c is not installed (the CI has none): it still loads — an engine is
// imported when a page is opened, not when the file is — available() says why this Python cannot,
// and the text of an error is cut at its location and nowhere else: a message may hold a parenthesis
// of its own. The three texts are what pyv8c 0.2.0 raised for these programs (2026-12-04)
const READ_BACKEND = String.raw`import importlib.util, json, sys
spec = importlib.util.spec_from_file_location('engine_pyv8c', sys.argv[1])
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
print(json.dumps({'available': module.available(), 'cut': [list(module._split(text)) for text in json.load(sys.stdin)]}))`;

test('engine_pyv8c: loads without the engine, says why the engine is missing, and cuts an error text at its location only', SKIP, () => {
  const raised = [
    ['throw new TypeError("boom")', 'TypeError: boom ( <card-or-program>.js @ 1 : 0 )  -> throw new TypeError("boom")\n\tat <card-or-program>.js:1:7\n', ['TypeError', 'boom']],
    ['null.x', "TypeError: Cannot read properties of null (reading 'x') ( <card-or-program>.js @ 1 : 5 )  -> null.x\n\tat <card-or-program>.js:1:6\n", ['TypeError', "Cannot read properties of null (reading 'x')"]],
    ['throw new RangeError("index (5) is out")', 'RangeError: index (5) is out ( <card-or-program>.js @ 1 : 0 )  -> throw new RangeError("index (5) is out")\n\tat <card-or-program>.js:1:7\n', ['RangeError', 'index (5) is out']],
  ];
  const r = spawnSync('python3', ['-I', '-c', READ_BACKEND, path.join(ROOT, 'scripts', 'lib', 'engine_pyv8c.py')], { encoding: 'utf8', input: JSON.stringify(raised.map(([, text]) => text)), timeout: 60000 });
  assert.strictEqual(r.status, 0, r.stderr.slice(0, 400));
  const answer = JSON.parse(r.stdout);
  assert.deepStrictEqual(answer.cut, raised.map(([, , cut]) => cut), 'the name and the whole message, without the location and the source');
  assert.ok(answer.available[0] === true || /pyv8c is not importable by this Python \(.+pip install pyv8c — CPython 3\.12 or newer\)/.test(answer.available[1]), `available(): ${JSON.stringify(answer.available)}`);
});
