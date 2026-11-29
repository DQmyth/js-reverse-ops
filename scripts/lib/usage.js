'use strict';
// The usage line, printed the same way by every script of this collection (v1.9.10).
//   help(text)        `--help` (or `-h`) anywhere on the line: the usage on stdout, exit 0, and nothing else
//                     of the script runs — call it first, before an argument is taken for anything
//                     (until v1.9.10, 39 scripts read `--help` as a file name and ended in a stack
//                     trace, and 9 did their default work)
//   usage(text, code) a missing or a wrong argument: the usage on stderr, exit `code` — 2 unless
//                     the script says otherwise (held to what each script exited before)
// A script holds its usage in one string, `USAGE`, and gives it to both:
//   const USAGE = 'Usage: foo.js <input.js> [--out dir]';
//   const { help, usage } = require('./lib/usage');
//   help(USAGE);
//   …
//   if (!input) usage(USAGE);
const write = (stream, text) => stream.write(`${String(text).trimEnd()}\n`);

function help(text) {
  if (!process.argv.includes('--help') && !process.argv.includes('-h')) return false;
  write(process.stdout, text);
  process.exit(0);
}

function usage(text, code = 2) {
  write(process.stderr, text);
  process.exit(code);
}

// the last output of a script, then its exit code — once the output is out. `console.log(…)`
// followed by `process.exit(…)` cut a report of more than 8 KB to its first 8 KB on Node 18 and 20,
// when stdout was a pipe and timers were still pending (the gym solver's JSON report, read by its
// test: v1.10.0). The callback runs when the write is done
function finish(text, code = 0) {
  process.stdout.write(`${String(text).trimEnd()}\n`, () => process.exit(code));
}

module.exports = { help, usage, finish };
