"""engine_pyv8c — pyv8c (github.com/ConlinH/pyv8c, MIT) for scripts/verify_execution_engine.py and tests/helpers/second-engine-runner.py: a V8 with the browser interfaces in the same process, asked by Page.evaluate.

A backend is one module, and these are its names — the verifier and the runner ask for nothing else:
  NAME          the engine's word — the verifier's one positional argument, the runner's --engine
  JsError       what evaluate() raises for an exception the page threw (`.name`, `.message`)
  version()     the package's version, or None
  available()   (True, None), or (False, one line saying why this Python cannot import it)
  open_page(timeout_s)     a page with a document, its calls bound by timeout_s
  evaluate(page, code)     code run as a script; its last value in Python (the card returns a JSON text)
  error_of(err)            a JsError as "Name: message"
  runaway(page, seconds)   {'ok', 'detail', 'seconds', 'usable'}: whether a script that never returns
                           gives control back. It may not return at all, and it may end the process:
                           the verifier starts it in a child of its own and counts what became of it
  values(page, expressions)  {label: what came back}: values a bridge can lose, as text
  close(page)

Where a backend lives follows the licence of its engine. pyv8c is MIT, and the public export carries
this file. An engine under a licence that is not MIT's — AGPL, or a proprietary one — has its backend
in the workspace that exports, and the export manifest skips it: the public bundle is MIT and
carries no code that imports such an engine. Neither the verifier nor the runner imports an engine:
they load a backend by the word they were given. license: this file is part of the bundle (MIT); the
engine is pyv8c's own under its MIT licence.
"""
import re
import sys
import time

NAME = 'pyv8c'


class JsError(Exception):
    """an exception the page threw: its name (TypeError) and its message"""

    def __init__(self, name, message):
        super().__init__(name + ': ' + message)
        self.name, self.message = name, message


def version():
    try:
        import importlib.metadata as metadata
        return metadata.version(NAME)
    except Exception:  # noqa: BLE001 - a package without a version is the least of it
        return None


def available():
    try:
        import importlib
        importlib.import_module('pyv8c.sync_api')
        return True, None
    except ImportError as err:
        return False, 'pyv8c is not importable by this Python (%s; pip install pyv8c — CPython 3.12 or newer)' % err


class _Page:
    def __init__(self, browser, page, timeout):
        self.browser, self.page, self.timeout = browser, page, timeout


def open_page(timeout):
    try:
        from loguru import logger     # pyv8c writes a line to stderr for every event it dispatches
        logger.remove()
    except Exception:  # noqa: BLE001 - a pyv8c that does not log logs nothing
        pass
    from pyv8c.sync_api import Browser
    browser = Browser()
    browser.__enter__()
    try:
        page = browser.new_profile().new_page()      # its errors derive from BaseException, not Exception
    except BaseException:
        browser.close()
        raise
    return _Page(browser, page, max(float(timeout), 0.05))


# "TypeError: boom ( <card-or-program>.js @ 1 : 16 )  -> throw new TypeError(\"boom\")" → the name and
# the message. Only the location block goes — a message may hold a parenthesis of its own
# ("Cannot read properties of null (reading 'x')")
LOCATION = re.compile(r'\s*\(\s*[^()\n]*?@\s*\d+\s*:\s*\d+\s*\)(?=\s*(?:->|\Z))')


def _split(text):
    head = str(text).split('\n', 1)[0]
    at = head.find(': ')
    name, rest = (head[:at], head[at + 2:]) if at > 0 else ('Error', head)
    rest = LOCATION.split(rest, 1)[0]
    return name.strip(), rest.strip() or '(no message)'


def evaluate(page, code):
    from pyv8c.pyv8 import JSException, JavaScriptTerminated
    try:
        return page.page.evaluate(code, '<card-or-program>.js', timeout=page.timeout)
    except JavaScriptTerminated:      # not an Exception in pyv8c: ended here, as one the caller can catch
        raise RuntimeError('the evaluation did not finish within %g s and was cut off' % page.timeout) from None
    except JSException as err:
        name, message = _split(err.args[0] if err.args else err)
        raise JsError(name, message) from None


def error_of(err):
    return '%s: %s' % (err.name, err.message)


def runaway(page, seconds):
    from pyv8c.pyv8 import JavaScriptTerminated
    started = time.perf_counter()
    try:
        page.page.evaluate('(() => { for (;;) {} })()', '<runaway>.js', timeout=seconds)
    except JavaScriptTerminated:
        took = time.perf_counter() - started
        try:
            usable = page.page.evaluate('6 * 7', timeout=5) == 42
        except BaseException:  # noqa: BLE001 - a page that no longer answers is the answer
            usable = False
        return {'ok': True, 'seconds': round(took, 2), 'detail': 'cut off by the page\'s own evaluate(timeout=%s)' % seconds, 'usable': usable}
    return {'ok': False, 'seconds': round(time.perf_counter() - started, 2), 'detail': 'a script that never returns returned', 'usable': True}


def values(page, expressions):
    out = {}
    for label, expression in expressions:
        try:
            out[label] = repr(evaluate(page, expression))[:48]
        except JsError as err:
            out[label] = 'raises ' + error_of(err)[:40]
    return out


def close(page):
    try:
        page.browser.close()
    except BaseException:  # noqa: BLE001 - closing is best effort; what it could not close is gone
        pass


# a library: `--help` is answered only when it is the program, as scripts/lib/usage.js has the
# JavaScript libraries do
if __name__ == '__main__':
    if '--help' in sys.argv[1:] or '-h' in sys.argv[1:]:
        print('Usage: (a library) engine_pyv8c.py is not run on its own: tests/helpers/second-engine-runner.py --engine pyv8c loads it, and so does scripts/verify_execution_engine.py pyv8c')
        sys.exit(0)
    print('engine_pyv8c: a library — give it to tests/helpers/second-engine-runner.py as --engine pyv8c, and to scripts/verify_execution_engine.py as its one argument, pyv8c', file=sys.stderr)
    sys.exit(2)
