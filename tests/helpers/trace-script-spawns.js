'use strict';
// Preloaded with `--require` by scripts/trace_script_evidence.js — and a no-op everywhere else.
// Writes one JSON line per child process that starts and per scripts/ file that is require()d
// in-process, so that evidence about a script is "a test started it, with these arguments", not
// "some test file mentions its name". Nested processes inherit NODE_OPTIONS, so a script that
// starts another script is traced as well.
const fs = require('fs');
const path = require('path');
const cp = require('child_process');
const Module = require('module');

const LOG = process.env.JSRO_EVIDENCE_LOG;
const TEST = process.env.JSRO_EVIDENCE_TEST || '';

if (LOG) {
  const write = (entry) => {
    try { fs.appendFileSync(LOG, `${JSON.stringify({ test: TEST, pid: process.pid, ...entry })}\n`); } catch (_err) { /* never break the test */ }
  };
  const stringify = (args) => {
    const list = Array.isArray(args) ? args : typeof args === 'string' ? [args] : [];
    return list.map((a) => { try { return String(a); } catch (_err) { return ''; } });
  };
  const { promisify } = require('util');
  // A probe with input that is not there (tests/unit/scripts-bad-input.test.js asks every script
  // with a missing path, a binary file, a directory, an empty file). What such a start says is that
  // the script refuses and how — not what it does with an input: the test marks the start with
  // JSRO_EVIDENCE_PROBE in the child's environment, and the tracer counts it with the usages
  const PROBE = process.env.JSRO_EVIDENCE_PROBE || '';
  const probeOf = (options) => (options && typeof options === 'object' && options.env && typeof options.env === 'object' && options.env.JSRO_EVIDENCE_PROBE) || PROBE || null;
  for (const name of ['spawn', 'spawnSync', 'execFile', 'execFileSync']) {
    const original = cp[name];
    const traced = function traced(file, args) {
      write({ kind: 'spawn', file: String(file), args: stringify(args), probe: probeOf(typeof args !== 'function' ? arguments[2] : null) });
      return original.apply(this, arguments);
    };
    // promisify(child_process.execFile) answers a promise through a mark on the real function: the
    // wrapper carries it too, or a test that awaits it breaks under the trace and nowhere else
    // (v1.9.10: two test files passed alone and failed in the recorder)
    if (original && original[promisify.custom]) {
      traced[promisify.custom] = (file, args, options) => {
        write({ kind: 'spawn', file: String(file), args: stringify(args), probe: probeOf(options) });
        return original[promisify.custom](file, args, options);
      };
    }
    cp[name] = traced;
  }
  const SCRIPT_FILE = /[/\\]scripts[/\\][^/\\]+\.(js|py|sh)$/;
  let scriptIsMain = false;   // this process was started as a script of scripts/
  const askedForUsage = () => scriptIsMain && process.argv.length > 2 && process.argv.slice(2).every((arg) => arg === '--help' || arg === '-h');
  const originalLoad = Module._load;
  Module._load = function tracedLoad(request, parent, isMain) {
    let resolved = '';
    try { resolved = Module._resolveFilename(request, parent, isMain); } catch (_err) { /* the real load reports it */ }
    if (resolved && SCRIPT_FILE.test(resolved)) {
      // a script started as a process is loaded through here too, as the main module: that load
      // carries the arguments it was started with — without them a `--help` read as a run (v1.9.10)
      if (isMain) scriptIsMain = true;
      write(isMain ? { kind: 'main', file: resolved, args: process.argv.slice(2), probe: PROBE || null } : { kind: 'require', file: resolved, args: [], usage: askedForUsage() });
    }
    return originalLoad.apply(this, arguments);
  };
  const mainFile = require.main && require.main.filename;
  if (mainFile && SCRIPT_FILE.test(mainFile)) write({ kind: 'main', file: mainFile, args: process.argv.slice(2), probe: PROBE || null });
}
