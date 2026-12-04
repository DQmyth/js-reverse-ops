#!/usr/bin/env python3
"""second-engine-runner — run programs under a second engine of a different family (a backend's engine: ruyijs is SpiderMonkey, pyv8c and iv8 are V8), one JSON request a line in, one JSON answer a line out.

A test that runs code under Node (V8) hands the same programs to this runner, and what they
print under the second engine has to be what they print under Node: a result that depends on the
engine family is found that way, and nowhere else in the bundle (tests/property/
pipeline-behaviour.test.js, SECOND_ENGINE_PYTHON=<python>). The engine is reached through a
backend — an engine_<name>.py beside this bundle's scripts/verify_execution_engine.py or in --backends
— which says what it is and under what licence its file is carried.

The request: {"id": any, "code": a program}. Each program gets a page of its own.
The answer: {"id", "ok": true, "out": what console.log printed} or {"id", "ok": false, "out": what
was printed first, "err": "Name: message"}; {"id", "failed": one line} when the engine could not
run it at all. What console.log printed: each call one line, the arguments as text (anything but a
string as JSON) — Node's own formatting of objects is not reproduced.
Usage:
    python3 tests/helpers/second-engine-runner.py --engine <name> [--timeout <seconds>] [--backends <dir>]
    --engine       the word of a backend (ruyijs, iv8, pyv8c — where their backends are)
    --timeout      how long one program may take before the page is abandoned (default 30 seconds)
    --backends     a directory of engine_<name>.py files (default: this bundle's scripts/lib)
Exit: 0 — every request answered; 1 — the engine is not importable by this Python, or this copy has
no backend for it; 2 — the arguments are refused. A program that never returns holds the runner:
the caller ends it.
"""
import json
import re
import sys
from pathlib import Path

SCRIPT = Path(__file__).resolve().name
BACKENDS = Path(__file__).resolve().parents[2] / 'scripts' / 'lib'
ENGINE_WORD = re.compile(r'^[a-z][a-z0-9_]*$')
PROLOGUE = ('var __secondEngineLog__ = []; console.log = console.warn = console.error = function () {'
            '__secondEngineLog__.push(Array.prototype.map.call(arguments, function (a) {'
            'return typeof a === "string" ? a : (function () { try { return JSON.stringify(a); } catch (e) { return String(a); } })();'
            '}).join(" ")); }; 0')
EPILOGUE = '__secondEngineLog__.join("\\n")'
TAKES = {'--timeout': 'number of seconds', '--backends': 'directory'}
USAGE = '\n'.join([
    'Usage: python3 tests/helpers/second-engine-runner.py --engine <name> [--timeout <seconds>] [--backends <dir>]',
    '    --engine       the word of a backend (ruyijs, iv8, pyv8c — where their backends are)',
    '    --timeout      how long one program may take before the page is abandoned (default 30 seconds)',
    '    --backends     a directory of engine_<name>.py files (default: this bundle\'s scripts/lib)',
    'Exit: 0 every request answered; 1 the engine is not importable by this Python, or this copy has no backend for it; 2 the arguments are refused.',
])

# `--help` anywhere on the line: the usage on stdout, exit 0, and nothing else runs — as every
# script of this collection answers (scripts/lib/usage.js for the JavaScript ones)
if '--help' in sys.argv[1:] or '-h' in sys.argv[1:]:
    print(USAGE)
    sys.exit(0)


def refuse(reason, code=2):
    sys.stderr.write('%s: %s\n' % (SCRIPT, reason))
    sys.exit(code)


def parse(argv):
    options = {'engine': None, 'timeout': '30', 'backends': None}
    i = 0
    while i < len(argv):
        arg = argv[i]
        key = arg[2:] if arg in TAKES or arg == '--engine' else None
        if key is None:
            if arg.startswith('--'):
                refuse('unknown option %s' % arg)
            refuse('unexpected argument %r — programs come in on stdin' % arg)
        if i + 1 >= len(argv) or argv[i + 1].startswith('--'):
            refuse('%s wants a %s' % (arg, 'the word of a backend' if key == 'engine' else TAKES[arg]))
        options[key] = argv[i + 1]
        i += 2
    if not options['engine']:
        sys.stderr.write(USAGE + '\n')
        sys.exit(2)
    if not ENGINE_WORD.match(options['engine']):
        refuse('unknown engine %r — the word of a backend is wanted (ruyijs, iv8, pyv8c, or what --backends holds)' % options['engine'])
    try:
        options['timeout'] = float(options['timeout'])
    except ValueError:
        refuse('--timeout wants a number of seconds (given %r)' % options['timeout'])
    if options['backends'] is not None and not Path(options['backends']).is_dir():
        refuse('cannot read %s as --backends — it is not a directory' % options['backends'])
    return options


def load(name, options):
    import importlib.util
    directories = ([Path(options['backends'])] if options['backends'] else []) + [BACKENDS]
    found = {}
    for directory in directories:
        if directory.is_dir():
            for file in sorted(directory.glob('engine_*.py')):
                found.setdefault(file.stem[len('engine_'):], file)
    if name not in found:
        sys.stderr.write('%s: no backend for engine %r in this copy — this copy has %s\n' % (SCRIPT, name, ', '.join(sorted(found)) or 'none'))
        sys.exit(1)
    spec = importlib.util.spec_from_file_location('jsro_engine_' + name, found[name])
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    ok, reason = module.available()
    if not ok:
        sys.stderr.write('%s: %s\n' % (SCRIPT, reason))
        sys.exit(1)
    return module


def one(backend, request, timeout):
    # a page of its own for every program: what one declares is not there for the next
    page = backend.open_page(timeout)
    try:
        if not isinstance(request.get('code'), str):
            return {'id': request.get('id'), 'failed': 'the request has no code text'}
        backend.evaluate(page, PROLOGUE)
        try:
            backend.evaluate(page, request['code'])
            answer = {'ok': True}
        except backend.JsError as err:
            answer = {'ok': False, 'err': backend.error_of(err)}
        answer['out'] = str(backend.evaluate(page, EPILOGUE))
        answer['id'] = request.get('id')
        return answer
    except Exception as err:  # noqa: BLE001 - a request the engine could not run is answered, not raised
        return {'id': request.get('id'), 'failed': '%s: %s' % (type(err).__name__, str(err)[:160])}
    finally:
        backend.close(page)


def main():
    options = parse(sys.argv[1:])
    backend = load(options['engine'], options)
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            request = json.loads(line)
        except ValueError as err:
            answer = {'id': None, 'failed': 'the request is not JSON (%s)' % str(err)[:80]}
        else:
            answer = one(backend, request, options['timeout']) if isinstance(request, dict) else {'id': None, 'failed': 'the request is not an object'}
        sys.stdout.write(json.dumps(answer, ensure_ascii=True) + '\n')
        sys.stdout.flush()
    return 0


if __name__ == '__main__':
    sys.exit(main())
