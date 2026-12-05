#!/usr/bin/env python3
"""verify_execution_engine — hold an execution engine for page script (pyv8c here; iv8 and ruyijs where a workspace carries their backends: each a Python package the user installs) to what a browser answers, and print every check with the engine's answer.

What a browser answers is the card tests/helpers/engine-calibration-card.js with its rules in
tests/helpers/engine-calibration.js (taken from Chrome 158; a browser passes all of it). The engine
is reached through a backend — an engine_<name>.py in scripts/lib, or a file of that name in the
directory --backends gives. The public bundle carries the backend of pyv8c (MIT). An engine under
another licence has its backend in the workspace that exports, and in the bundle
`python3 scripts/verify_execution_engine.py ruyijs` (or `iv8`) says that this copy has none: the
bundle is MIT and carries no code that imports such an engine.

What is asked:
  the card — 29 fields a browser answers, and 3 it only reports
  an exception the page throws comes back as an error, and the page answers after it
  a script that never returns gives control back (--timeout seconds) — asked in a child of its own,
      because an engine may hang on that question or end the process
  (reported) what comes back for undefined, NaN, -0, a BigInt, a Uint8Array, a Date, a Map
Usage:
    python3 scripts/verify_execution_engine.py <engine> [--json <report.json>] [--timeout <seconds>] [--backends <dir>]
    <engine>      the word of a backend: pyv8c here
    --json        also write the report as JSON
    --timeout     how long a script that never returns may hold its probe (default 8 seconds)
    --backends    a directory of engine_<name>.py files (default: this bundle's scripts/lib)
    --probe       internal, for this script as a parent: <card|runaway> runs one probe in this
                  process and prints one JSON line
Exit: 0 — every field a browser answers holds for this engine; 1 — one did not, the engine is not
importable by this Python, or this copy has no backend for it; 2 — the arguments are refused.
Node.js judges the card (the bundle runs on it).
"""
import json
import platform
import re
import shutil
import subprocess
import sys
import time
from pathlib import Path

SCRIPT = Path(__file__).resolve().name
HERE = Path(__file__).resolve().parent
CARD = HERE.parent / 'tests' / 'helpers' / 'engine-calibration-card.js'
JUDGE = HERE.parent / 'tests' / 'helpers' / 'engine-calibration.js'
BACKENDS = HERE / 'lib'
ENGINE_WORD = re.compile(r'^[a-z][a-z0-9_]*$')
# values a bridge between an engine and Python can lose: what comes back is reported, not judged
VALUE_EXPRESSIONS = [
    ('undefined', 'undefined'), ('NaN', 'NaN'), ('-0', '-0'), ('Infinity', 'Infinity'), ('bigint', '10n ** 20n'),
    ('Uint8Array', 'new Uint8Array([1, 2, 3])'), ('Date', 'new Date(0)'), ('Map', 'new Map([[1, 2]])'),
]
TAKES = {'--json': 'file to write', '--timeout': 'number of seconds', '--backends': 'directory', '--probe': 'card or runaway'}
USAGE = '\n'.join([
    'Usage: python3 scripts/verify_execution_engine.py <engine> [--json <report.json>] [--timeout <seconds>] [--backends <dir>]',
    '    <engine>      the word of a backend: pyv8c here',
    '    --json        also write the report as JSON',
    '    --timeout     how long a script that never returns may hold its probe (default 8 seconds)',
    '    --backends    a directory of engine_<name>.py files (default: this bundle\'s scripts/lib)',
    '    --probe       internal, for this script as a parent: <card|runaway> runs one probe in this process and prints one JSON line',
    'Exit: 0 every field a browser answers holds; 1 one did not, the engine is not importable, or this copy has no backend for it; 2 the arguments are refused.',
])

# `--help` anywhere on the line: the usage on stdout, exit 0, and nothing else runs — as every
# script of this collection answers (scripts/lib/usage.js for the JavaScript ones)
if '--help' in sys.argv[1:] or '-h' in sys.argv[1:]:
    print(USAGE)
    sys.exit(0)


def refuse(reason, code=2):
    sys.stderr.write('%s: %s\n' % (SCRIPT, reason))
    sys.exit(code)


def usage():
    sys.stderr.write(USAGE + '\n')
    sys.exit(2)


def one_line(text, width=118):
    return re.sub(r'\s*\n\s*', ' ⏎ ', str(text))[:width]


def parse(argv):
    options = {'json': None, 'timeout': '8', 'backends': None, 'probe': None}
    positional = []
    i = 0
    while i < len(argv):
        arg = argv[i]
        if arg in TAKES:
            if i + 1 >= len(argv) or argv[i + 1].startswith('--'):
                refuse('%s wants a %s' % (arg, TAKES[arg]))
            options[arg[2:]] = argv[i + 1]
            i += 2
        elif arg.startswith('--'):
            refuse('unknown option %s' % arg)
        else:
            positional.append(arg)
            i += 1
    if len(positional) != 1:
        usage()
    engine = positional[0]
    if not ENGINE_WORD.match(engine):
        refuse('unknown engine %r — the word of a backend is wanted (pyv8c, or what --backends holds)' % engine)
    if options['probe'] is not None and options['probe'] not in ('card', 'runaway'):
        refuse('--probe wants card or runaway')
    try:
        options['timeout'] = float(options['timeout'])
    except ValueError:
        refuse('--timeout wants a number of seconds (given %r)' % options['timeout'])
    if not 0 < options['timeout'] <= 120:
        refuse('--timeout wants more than 0 and at most 120 seconds (given %g)' % options['timeout'])
    if options['backends'] is not None and not Path(options['backends']).is_dir():
        refuse('cannot read %s as --backends — it is not a directory' % options['backends'])
    if options['json'] is not None:
        # a file a script writes: its directory has to exist, and it is not a directory itself
        # (scripts/lib/input.js for the JavaScript)
        target = Path(options['json'])
        if target.exists() and target.is_dir():
            refuse('cannot write %s — it is a directory' % options['json'])
        directory = target.resolve().parent
        if not directory.exists():
            refuse('cannot write %s — the directory it would be written to is not there (%s)' % (options['json'], directory))
        if not directory.is_dir():
            refuse('cannot write %s — %s is a file, not a directory' % (options['json'], directory))
    return engine, options


def directories(options):
    return ([Path(options['backends'])] if options['backends'] else []) + [BACKENDS]


def backends_in(dirs):
    found = {}
    for directory in dirs:
        if directory.is_dir():
            for file in sorted(directory.glob('engine_*.py')):
                found.setdefault(file.stem[len('engine_'):], file)   # the first directory that has it wins
    return found


def load(name, dirs):
    import importlib.util
    files = backends_in(dirs)
    if name not in files:
        return None, sorted(files)
    spec = importlib.util.spec_from_file_location('jsro_engine_' + name, files[name])
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module, sorted(files)


# one probe in a child of its own: an engine that hangs or crashes on a question costs one line,
# not the report
def child(which, engine, options, cap):
    command = [sys.executable, str(Path(__file__).resolve()), engine, '--probe', which, '--timeout', str(options['timeout'])]
    if options['backends']:
        command += ['--backends', options['backends']]
    started = time.perf_counter()
    try:
        run = subprocess.run(command, capture_output=True, text=True, timeout=cap)
    except subprocess.TimeoutExpired as err:
        tail = err.stderr if isinstance(err.stderr, str) else (err.stderr or b'').decode('utf-8', 'replace')
        return {'lost': 'it did not come back within %g s' % cap, 'seconds': round(time.perf_counter() - started, 1), 'tail': tail.strip().splitlines()[-1:]}
    if run.returncode < 0:
        # a signal has no last line to show: the process is gone
        return {'lost': 'the probe ended by signal %s' % -run.returncode, 'seconds': round(time.perf_counter() - started, 1), 'tail': []}
    if run.returncode != 0:
        return {'lost': 'the probe ended with exit code %s' % run.returncode, 'seconds': round(time.perf_counter() - started, 1), 'tail': run.stderr.strip().splitlines()[-1:]}
    try:
        return {'answer': json.loads(run.stdout.strip().splitlines()[-1])}
    except (ValueError, IndexError):
        return {'lost': 'the probe did not answer in JSON', 'seconds': round(time.perf_counter() - started, 1), 'tail': run.stderr.strip().splitlines()[-1:]}


def probe(engine, options):
    backend, _ = load(engine, directories(options))
    if backend is None:
        refuse('no backend for engine %r in this copy' % engine, 1)
    ok, reason = backend.available()
    if not ok:
        print(json.dumps({'unavailable': reason}))
        return 0
    if not CARD.is_file():
        print(json.dumps({'unavailable': 'the card is not in this copy (%s)' % CARD}))
        return 0
    page = None
    try:
        page = backend.open_page(30)
        if options['probe'] == 'runaway':
            print(json.dumps({'runaway': backend.runaway(page, options['timeout'])}))
            return 0
        out = {'engine': engine, 'version': backend.version(), 'python': platform.python_version(), 'on': '%s %s' % (platform.system(), platform.machine())}
        try:
            card = backend.evaluate(page, CARD.read_text(encoding='utf-8'))
            out['card'] = card if isinstance(card, str) else json.dumps(card)
        except backend.JsError as err:
            out['cardError'] = backend.error_of(err)
        try:
            backend.evaluate(page, 'throw new TypeError("boom")')
            out['exception'] = {'raised': False}
        except backend.JsError as err:
            out['exception'] = {'raised': True, 'error': backend.error_of(err)}
        try:
            out.setdefault('exception', {})['after'] = backend.evaluate(page, '6 * 7') == 42
        except Exception:  # noqa: BLE001 - a page that answers nothing after an exception is that answer
            out['exception']['after'] = False
        try:
            out['values'] = backend.values(page, VALUE_EXPRESSIONS)
        except Exception as err:  # noqa: BLE001 - reported, whatever went wrong
            out['values'] = {'(not asked)': type(err).__name__}
    finally:
        if page is not None:
            backend.close(page)
    print(json.dumps(out, ensure_ascii=True))
    return 0


# Node.js holds the card's rules: the text an engine answered → the rows (key, verdict, answer, expect)
def judged(card_text):
    program = ("const fs = require('fs');\nconst { judge } = require(process.argv[1]);\n"
               "try { process.stdout.write(JSON.stringify({ rows: judge(fs.readFileSync(0, 'utf8')) })); }\n"
               "catch (error) { process.stdout.write(JSON.stringify({ error: error.message })); }\n")
    try:
        run = subprocess.run(['node', '-e', program, str(JUDGE)], input=card_text, capture_output=True, text=True, timeout=60)
    except subprocess.TimeoutExpired:
        return None, 'Node.js did not judge the card within 60 s'
    if run.returncode != 0:
        return None, 'Node.js could not judge the card: ' + one_line(run.stderr.strip().splitlines()[-1:] or ['exit %s' % run.returncode], 160)
    answer = json.loads(run.stdout)
    if 'error' in answer:
        return None, 'what the engine answered is not a card: ' + answer['error']
    return answer['rows'], None


def card_answers(first):
    # the engine's answers, as the object they are; the text itself when it was not a card
    card = first.get('answer', {}).get('card') if first.get('answer') else None
    if isinstance(card, str):
        try:
            return json.loads(card)
        except ValueError:
            return {'not a card': card[:400]}
    return card


def report(engine, options):
    if not shutil.which('node'):
        sys.stderr.write('%s: Node.js is not on PATH — it judges the card, and this bundle runs on it\n' % SCRIPT)
        return 1
    names = backends_in(directories(options))
    if engine not in names:
        sys.stderr.write('%s: no backend for engine %r in this copy — this copy has %s. A backend for an engine under a licence other than MIT\'s is kept out of the public bundle: %s is named there, and what was measured of it is in references/toolchain-bootstrap.md\n'
                         % (SCRIPT, engine, ', '.join(sorted(names)) or 'none', engine))
        return 1
    checks = []      # {group, key, verdict: pass | fail | report, answer, expect}
    first = child('card', engine, options, 120)
    head = {'engine': engine, 'version': None, 'python': '-', 'on': '-'}
    exception = None
    values = None
    if 'answer' in first and 'unavailable' in first['answer']:
        sys.stderr.write('%s: %s\n' % (SCRIPT, first['answer']['unavailable']))
        return 1
    if 'lost' in first:
        checks.append({'group': 'host', 'key': 'the card probe', 'verdict': 'fail', 'answer': first['lost'] + (' — ' + first['tail'][0] if first['tail'] else ''), 'expect': 'the card answered in %g s' % 120})
    else:
        answer = first['answer']
        for key in ('version', 'python', 'on'):
            head[key] = answer.get(key)
        exception = answer.get('exception') or {}
        values = answer.get('values')
        if 'cardError' in answer:
            checks.append({'group': 'card', 'key': 'the card', 'verdict': 'fail', 'answer': 'the engine raised: ' + answer['cardError'], 'expect': 'the card runs and returns a JSON text'})
        else:
            rows, problem = judged(answer['card'])
            if problem:
                checks.append({'group': 'card', 'key': 'the card', 'verdict': 'fail', 'answer': problem, 'expect': 'a browser answers it as tests/helpers/engine-calibration.js says'})
            else:
                checks += [dict(group='card', key=row['key'], verdict=row['verdict'], answer=row['answer'], expect=row['expect']) for row in rows]
    checks.append({'group': 'host', 'key': 'an exception the page throws', 'verdict': 'pass' if exception and exception.get('raised') and exception.get('after') else 'fail',
                   'answer': 'not asked' if exception is None else ('came back as %s; the page %s afterwards' % (exception.get('error', 'nothing'), 'answers' if exception.get('after') else 'does not answer')),
                   'expect': 'comes back as an error (TypeError: boom); the page answers afterwards'})
    second = child('runaway', engine, options, options['timeout'] + 5)      # five seconds to start and stop
    if 'answer' in second and second.get('answer', {}).get('runaway', {}).get('ok'):
        run = second['answer']['runaway']
        answer_text = 'control back after %s s — %s' % (run.get('seconds'), run.get('detail'))
        if run.get('usable') is not None:
            answer_text += ' (the page answers afterwards: %s)' % ('yes' if run.get('usable') else 'no')
        checks.append({'group': 'host', 'key': 'a script that never returns', 'verdict': 'pass', 'answer': answer_text, 'expect': 'control back within --timeout seconds'})
    elif 'answer' in second:
        run = second.get('answer', {}).get('runaway') or {}
        checks.append({'group': 'host', 'key': 'a script that never returns', 'verdict': 'fail', 'answer': run.get('detail') or one_line(second['answer']), 'expect': 'control back within --timeout seconds'})
    else:
        checks.append({'group': 'host', 'key': 'a script that never returns', 'verdict': 'fail', 'answer': second['lost'] + (' — ' + second['tail'][0] if second['tail'] else ''), 'expect': 'control back within --timeout seconds'})
    checks.append({'group': 'host', 'key': 'values through the bridge', 'verdict': 'report', 'answer': '  '.join('%s=%s' % pair for pair in (values or {}).items()) or 'not asked', 'expect': 'what Python gets for values a bridge can lose (reported, not judged)'})
    counts = {verdict: [c for c in checks if c['verdict'] == verdict] for verdict in ('pass', 'fail', 'report')}
    print('engine %s %s — backend engine_%s.py, Python %s on %s' % (engine, head.get('version') or '(version unknown)', engine, head.get('python'), head.get('on')))
    for group in ('card', 'host'):
        print('%s:' % ('the card' if group == 'card' else 'the host'))
        for check in [c for c in checks if c['group'] == group]:
            line = '  %-6s %s: %s' % (check['verdict'], check['key'], one_line(check['answer']) if check['verdict'] != 'report' else check['answer'])
            print(line + ('' if check['verdict'] != 'fail' else ' — a browser answers: ' + one_line(check['expect'], 150)))
    verdict = 'pass' if not counts['fail'] else 'fail'
    print('verdict: %d passed, %d failed, %d reported — %s %s, Python %s, %s' % (len(counts['pass']), len(counts['fail']), len(counts['report']), engine, head.get('version') or '(version unknown)', head.get('python'), time.strftime('%Y-%m-%d')))
    if options['json']:
        record = dict(head, backend='engine_%s.py' % engine, date=time.strftime('%Y-%m-%d'), checks=checks, counts={k: len(v) for k, v in counts.items()}, verdict=verdict,
                      card=card_answers(first))
        Path(options['json']).write_text(json.dumps(record, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
    return 0 if verdict == 'pass' else 1


def main():
    engine, options = parse(sys.argv[1:])
    if options['probe'] is not None:
        return probe(engine, options)
    return report(engine, options)


if __name__ == '__main__':
    sys.exit(main())
