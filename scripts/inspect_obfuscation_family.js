#!/usr/bin/env node
// inspect_obfuscation_family — says WHAT stands between a file and its logic, by shape.
// Decided by structures each tool actually emits, not by magnitude thresholds (until v1.9.0 the
// litmus was "more than 500 hex identifiers", so every small obfuscator.io file read "unknown",
// and the self-defending counter looked for the word "debugger", which that option never emits).
//   string-table-obfuscation  javascript-obfuscator: a table function that rewrites itself into
//                              `return <array>`, or a top-level string array that is rotated or read
//                              by a lookup with `index = index - base`. Details: layout, key scheme
//   webpack-bundle             a map of module factories plus its bootstrap — webpack 4
//                              (`map[id].call(module.exports, module, module.exports, require)`, the
//                              map handed to the enclosing function as its argument) or webpack 5
//                              (`map[id](module, exports, require)`, a named map) — minified or not,
//                              written as an ES module or not. details.webpack.entry_layout: in the
//                              map, inlined after the bootstrap (webpack 5.9x+), or not in the file
//                              at all (`runtimeChunk`: the bootstrap on its own, an empty map).
//                              chunk_loading: other modules are in chunk files this one loads at run
//                              time; chunk_calls names every chunk asked for, wherever the ask is
//   webpack-chunk              such a file: `(self.webpackChunk=…).push([[245],{829(e){…}}])` — the
//                              modules of one chunk, no bootstrap, does nothing on its own; an
//                              entry chunk (`entry_chunk: true`) carries start-up code of its own
//   wrapped-module-bundle     every module under a start-once wrapper helper — `__commonJS(…)`,
//                              `__esm(…)` — around whatever stands in the file: first in `families`,
//                              the outermost layout. The helpers are esbuild's, as it writes them
//                              unminified; minified it renames them, and they are known by the
//                              shape of their bodies, in the first 8 KB of the file (v1.10.0; until
//                              then such a file read "unknown"). They wrap the file only when they
//                              are its first code: a webpack bundle has, in its first 8 KB, the
//                              code of a dependency that esbuild bundled (v1.10.1; until then five
//                              such builds read as this family). `details.wrappers` says which
//                              helpers were seen, and `written_by` who wrote them as far as a
//                              marker of the tool goes — esbuild, bun, or "not known": both write
//                              these helpers (v1.10.1; until then the family was "esbuild-bundle"
//                              and a file built with `bun build` read as esbuild's)
//   several-webpack-bundles    more than one bootstrap in a file: bundles that were bundled again.
//                              What is not for the file is listed under `not_offered`
//   browserify-bundle          its bootstrap, or a map of `[function(require, module, exports)…, deps]`
//   eval-packer                the `eval(function(p,a,c,k,e,d){…})` shell (base 36 or 62)
//   control-flow-flattening    javascript-obfuscator's: `obj[lookup(0x1, 'k')] = function (…) {…}` pieces,
//                              labelled continues, the `while (!![])` dispatcher. Ordinary `x[k] =
//                              function () {` and a parser's `while (true) { … switch` are not it
//                              (both read as flattened until v1.9.3, on real bundles)
//   (numeric ASCII runs are counted — `signals.numeric_ascii_chunks` — and are not a family: no
//    sample of such a file is in the collection, and the one real bundle read as one was a table)
//   unknown                    with what was checked, so "unknown" is a finding and not a blank
// Found by shape means found by a scanner, not a parser: where a string, a template (with templates
// of its own in its interpolations), a regex or a comment ends. tests/unit/token-scanner.test.js
// holds that scanner to a real parser on every file of this collection the parser can read.
// Time is linear in the size of the file (v1.10.0): until then a file that was one long line
// after a `#!` line was quadratic in the length of that line — the place of every character was
// asked of the line's end, from behind — 140 KB of one line took two minutes, and takes 0.3 s.
// Verified on real output (tests/unit/inspect-obfuscation-family.test.js holds it to 60 files):
// javascript-obfuscator 0.27.4 / 2.19.1 / 4.1.1 / 5.10.1 — plain, base64, and rc4 + flattening +
// dead code + self-defending —; webpack 4.47 and 5.113 in production, in development, as ES-module
// output, with lazy chunks, with a shared chunk, with runtimeChunk; chunk files, entry chunks;
// esbuild 0.27 alone, around one webpack bundle and around two; the same minified (helpers
// renamed), plain and around one bundle; webpack 5 around a dependency esbuild built, in
// production and in development; browserify 17, terser 5, a rebuilt packer payload, three
// plain sources. Minified esbuild was compared on a parser's distribution bundled as cjs, esm and
// iife, targets es2015 to node18 (24 builds): wrapped where it wrote a helper, and "unknown" where
// the output is ES modules only and no module needed a wrapper.
// The bundler that wrote a wrapped file: read on 2026-11-30 in the packages installed here (1,460
// files of 15 KB and more; 112 carried these helpers) — esbuild, and `bun build` (its package.json
// says so) — and built here: webpack 4 and 5, production and development, each around a dependency
// esbuild built. Of a minified bundle without an `__esm` helper the writer cannot be told.
// NOT verified: parcel, rollup (two builds with rollup 3 and 4 wrote none of these helpers), bun
// (no build made here: read in one installed bundle), rolldown (its runtime file read, no build);
// a chunk file registering several chunk ids or holding `[factory, deps]` pairs; output of
// webpack's `devtool: eval` (factories wrapped in eval). The self-defending marker was seen on
// 5.10.1 only.
// Usage: node scripts/inspect_obfuscation_family.js <input.js>
// Output: JSON — family; families (the outermost bundler first); details (`looks_minified`: at
// least half the characters on lines of 100 or more, and under 8% whitespace — v1.10.0, before it
// was "four lines at most"); signals (the old keys kept: plan_static_toolchain.js reads them);
// samples; next_tools; not_offered; recommendations.
// Exit 0 for any readable text file: "unknown" is an answer, not an error. Exit 2 for a file that is
// not there, a directory, or one that is not text (v1.10.1: a binary file read "unknown").
// The scanning helpers are exported for scripts/unbundle.js; stringTableStatus() — the two values
// above, and no search for bundles — for scripts/run_ast_pipeline.js.
const fs = require('fs');

function unescapeForMatching(code) {
  // so that markers written with \xNN / \uNNNN are seen; string contents themselves are not decoded
  return code.replace(/\\x([0-9a-fA-F]{2})/g, (m, h) => (parseInt(h, 16) === 10 ? '\\n' : String.fromCharCode(parseInt(h, 16))))
    .replace(/\\u([0-9a-fA-F]{4})/g, (m, h) => (parseInt(h, 16) === 10 ? '\\n' : String.fromCharCode(parseInt(h, 16))));
}
const USAGE = 'Usage: inspect_obfuscation_family.js <input.js>';
const { help, usage } = require('./lib/usage');
const { textFile } = require('./lib/input');
// only when run as the program: six scripts load this file as a library, and while it answered
// `--help` as it loaded (v1.9.10 to v1.10.0) each of them printed this usage in place of its own
if (require.main === module) help(USAGE);

const count = (text, re) => (text.match(re) || []).length;
const uniq = (items) => [...new Set(items)];
const unquote = (id) => String(id).replace(/^['"]|['"]$/g, '');
const STR = '(?:"(?:[^"\\\\\\n]|\\\\.)*"|\'(?:[^\'\\\\\\n]|\\\\.)*\')';
// a number as a property name or as a module id, in any of its forms: a minifier writes the id
// 19000 as `19e3` (seen as a key of a real 1.7 MB bundle, where it made the whole map unreadable)
const NUM = '(?:0[xXoObB][0-9a-fA-F_]+|(?:\\d[\\d_]*(?:\\.\\d*)?|\\.\\d[\\d_]*)(?:[eE][+-]?\\d+)?)';
const KEY = `(?:${STR}|[A-Za-z_$][\\w$]*|${NUM})`;
const IDENT = '[A-Za-z_$][\\w$]*';

// A `/` opens a regex literal unless the last significant character before it can end an
// expression (identifier, number, `]`, a `}` that closed an object literal) — or closed a
// control-flow head or a block, after which a regex may.
function regexAllowed(text, i) {
  let j = i - 1;
  while (j >= 0 && /\s/.test(text[j])) j -= 1;
  if (j < 0) return true;
  const ch = text[j];
  if (ch === ']' || ch === ')') {
    // after `)` a regex can start only when the `)` closed the head of an if / while / for / with.
    // Find the `(` this `)` closes, through parentheses nested in the head
    if (ch === ']') return false;
    let depth = 0;
    let k = j;
    for (; k >= 0; k -= 1) {
      if (text[k] === ')') depth += 1;
      else if (text[k] === '(') { depth -= 1; if (depth === 0) break; }
    }
    if (k < 0) return false;
    let h = k - 1;
    while (h >= 0 && /\s/.test(text[h])) h -= 1;
    return /\b(?:if|while|for|with)$/.test(text.slice(Math.max(0, h - 5), h + 1));
  }
  if (ch === '}') return braceClosesBlock(text, j);
  if (/[\w$]/.test(ch)) return /\b(?:return|typeof|case|in|of|instanceof|delete|void|do|else|yield|await|throw|new)\s*$/.test(text.slice(Math.max(0, j - 12), j + 1));
  return true;
}

// whether the `}` at text[close] ends a block of statements (`if (a) {…} /re/.test(x)` is legal,
// and real bundles hold it) or an object literal or a function expression (`({a: 1} / 2)`, a
// division): found from what stands in front of the `{` it closes
function braceClosesBlock(text, close) {
  let depth = 0;
  let open = -1;
  for (let k = close; k >= 0; k -= 1) {
    const c = text[k];
    if (c === '}') depth += 1;
    else if (c === '{') { depth -= 1; if (depth === 0) { open = k; break; } }
  }
  if (open < 0) return false;
  let h = open - 1;
  while (h >= 0 && /\s/.test(text[h])) h -= 1;
  if (h < 0) return true;
  // `function (…) {`, `if (…) {`, `a => {`: a body or a block; `{ … }` after `;`, `{` or `}`: a block
  if (text[h] === ')') {
    if (text[h - 1] === '=' && text[h - 2] === '>') return false;   // `(a, b) => ( {} )` hmm: a parenthesised object
    return true;
  }
  // `{` or `}` before: a block — unless that `{` opened an interpolation (`${ {a: 1} / 2 }`: an
  // object literal inside an expression)
  if (text[h] === '}' || text[h] === ';') return true;
  if (text[h] === '{') return text[h - 1] !== '$';
  if (text[h] === '>' && text[h - 1] === '=') return true;
  return /\b(?:do|else|try|finally)$/.test(text.slice(Math.max(0, h - 6), h + 1));
}

// what starts at text[i]: 'string' (quotes or backtick), 'line-comment', 'block-comment',
// 'regex' — or null when the character is ordinary code
function tokenAt(text, i) {
  const ch = text[i];
  const next = text[i + 1];
  if (ch === '"' || ch === '\'' || ch === '`') return 'string';
  // `#!` on the first line of a file says what to run the file with (hashbang), and the line is not
  // code. Read as code, `/usr/bin/env` in it came out as a regex (found when every file of the
  // collection, not the ones the old parser could read, came to be compared)
  // (the end of that line is the first newline: searched forward from the start, a shebang is
  // short — searched backward from every character, a file that is one long line after a `#!`
  // line took quadratic time: 69 KB of one line 1.6 s, the same line without the hashbang 5 ms)
  if (text[0] === '#' && text[1] === '!') {
    const lineEnd = text.indexOf('\n');
    if (lineEnd === -1 || i < lineEnd) return i === 0 ? 'line-comment' : null;
  }
  if (ch === '/') {
    if (next === '/') return 'line-comment';
    if (next === '*') return 'block-comment';
    if (regexAllowed(text, i)) return 'regex';
  }
  return null;
}

// index just after the quoted string that starts at i
function skipQuoted(text, i) {
  const quote = text[i];
  for (let j = i + 1; j < text.length; j += 1) {
    if (text[j] === '\\') j += 1;
    else if (text[j] === quote) return j + 1;
  }
  return text.length;
}

// index just after the template literal whose backtick is at i. A backtick or a brace inside
// `${…}` belongs to the interpolation, which holds expressions of its own — strings, comments,
// regexes, and templates again, at any depth. (A 1.7 MB real bundle carried thirteen of these
// nested templates; read to the first backtick, they had the scanner count the braces after
// them wrong, and the module map's closing brace of that bundle was missed by 1,139 characters.)
function skipTemplate(text, i) {
  let j = i + 1;
  const open = [];
  while (j < text.length) {
    const ch = text[j];
    if (ch === '\\') { j += 2; continue; }
    if (!open.length && ch === '`') return j + 1;
    // outside an interpolation there are no tokens: a quote, a slash or a comment mark is text.
    // Inside one, everything is code again
    if (open.length && (ch === '`' || ch === '\'' || ch === '"' || (ch === '/' && tokenAt(text, j)))) { j = skipToken(text, j); continue; }
    if (ch === '$' && text[j + 1] === '{') { open.push(0); j += 2; continue; }
    if (open.length) {
      if (ch === '{') open[open.length - 1] += 1;
      else if (ch === '}') { if (open[open.length - 1] === 0) open.pop(); else open[open.length - 1] -= 1; }
    }
    j += 1;
  }
  return text.length;
}

// index just after the token starting at i
function skipToken(text, i) {
  const kind = tokenAt(text, i);
  const ch = text[i];
  if (kind === 'line-comment') { const e = text.indexOf('\n', i); return e === -1 ? text.length : e; }
  if (kind === 'block-comment') { const e = text.indexOf('*/', i + 2); return e === -1 ? text.length : e + 2; }
  if (kind === 'string') return ch === '`' ? skipTemplate(text, i) : skipQuoted(text, i);
  for (let j = i + 1; j < text.length; j += 1) {
    if (text[j] === '\\') { j += 1; continue; }
    if (text[j] === '[') { j = text.indexOf(']', j); if (j === -1) return text.length; continue; }
    if (text[j] === '/') {
      j += 1;
      while (j < text.length && /[a-z]/.test(text[j])) j += 1;
      return j;
    }
  }
  return text.length;
}

// index of the bracket closing the one at `openAt`, or -1
function endOf(text, openAt, open, close) {
  let depth = 0;
  for (let i = openAt; i < text.length; i += 1) {
    if (tokenAt(text, i)) { i = skipToken(text, i) - 1; continue; }
    const ch = text[i];
    if (ch === open) depth += 1;
    else if (ch === close) { depth -= 1; if (depth === 0) return i; }
  }
  return -1;
}

// the members of a literal body (braces already removed), cut at the commas that are not nested;
// comments dropped, nothing blank left
function splitMembers(body) {
  const out = [];
  let depth = 0;
  let current = '';
  for (let i = 0; i < body.length; i += 1) {
    const kind = tokenAt(body, i);
    if (!kind) {
      const ch = body[i];
      if (ch === '(' || ch === '[' || ch === '{') depth += 1;
      else if (ch === ')' || ch === ']' || ch === '}') depth -= 1;
      else if (ch === ',' && depth === 0) { out.push(current); current = ''; continue; }
      current += ch;
      continue;
    }
    const after = skipToken(body, i);
    if (kind === 'string' || kind === 'regex') current += body.slice(i, after);
    i = after - 1;
  }
  out.push(current);
  return out.map((piece) => piece.trim()).filter(Boolean);
}

function stripComments(text) {
  let out = '';
  for (let i = 0; i < text.length; i += 1) {
    const kind = tokenAt(text, i);
    if (!kind) { out += text[i]; continue; }
    const after = skipToken(text, i);
    if (kind === 'string' || kind === 'regex') out += text.slice(i, after);
    i = after - 1;
  }
  return out;
}

// the same text with comments replaced by blanks of equal length: a pattern that has to hold
// across a comment can be run on it, and what it finds is at the same index in the original.
// webpack 4's development output puts a comment line between the bootstrap and its argument
function blankComments(text) {
  let out = '';
  for (let i = 0; i < text.length; i += 1) {
    const kind = tokenAt(text, i);
    if (!kind) { out += text[i]; continue; }
    const after = skipToken(text, i);
    if (kind === 'string' || kind === 'regex') out += text.slice(i, after);
    else out += text.slice(i, after).replace(/[^\n]/g, ' ');
    i = after - 1;
  }
  return out;
}

// [start, end) of every top-level member between the brackets at openAt / close — offsets into
// the ORIGINAL text, so that a member can be cut out and replaced; comments inside a member
// stay, slices that are blank or comment-only are dropped (same criterion as splitMembers)
function memberRanges(text, openAt, close) {
  const out = [];
  const push = (a, b) => {
    while (a < b && /\s/.test(text[a])) a += 1;
    while (b > a && /\s/.test(text[b - 1])) b -= 1;
    if (a < b && stripComments(text.slice(a, b)).trim()) out.push({ start: a, end: b });
  };
  let depth = 0;
  let start = openAt + 1;
  for (let i = openAt + 1; i < close; i += 1) {
    if (tokenAt(text, i)) { i = skipToken(text, i) - 1; continue; }
    const ch = text[i];
    if (ch === '(' || ch === '[' || ch === '{') depth += 1;
    else if (ch === ')' || ch === ']' || ch === '}') depth -= 1;
    else if (ch === ',' && depth === 0) { push(start, i); start = i + 1; }
  }
  push(start, close);
  return out;
}

// what a function looks like at the start of a value
const FUNCTION_START = '(?:(?:async\\s+)?function\\b|\\([^()]*\\)\\s*=>|[A-Za-z_$][\\w$]*\\s*=>)';

// the parameter list of a function value — bare (`function (a, b) {`, arrow), or wrapped in
// parentheses the way webpack 4 writes its factories (`(function (module, exports, require) {…})`)
const FUNCTION_PARAMS = [
  { re: /^\(\s*(?:async\s+)?function\s*\(([^()]*)\)/, single: false },
  { re: /^\(\s*\(([^()]*)\)\s*=>/, single: false },
  { re: /^\s*(?:async\s+)?function\s*\(([^()]*)\)/, single: false },
  { re: /^\s*\(([^()]*)\)\s*=>/, single: false },
  { re: /^\s*([A-Za-z_$][\w$]*)\s*=>/, single: true },
];
function paramsOf(text) {
  for (const { re, single } of FUNCTION_PARAMS) {
    const hit = re.exec(text);
    if (hit) return single ? [hit[1]] : hit[1].split(',').map((s) => s.trim()).filter(Boolean);
  }
  return [];
}

// what a member of a factory map holds
//   object: `id(params){…}` (method) | `id: function (…) {…}` (function; webpack 4 wraps it:
//           `id: (function (…) {…})`) — or something else
//   array:  `function (…) {…}` (function; webpack 4 wraps it: `(function (…) {…})`)
//           | `[function (…) {…}, {…dependencies…}]` (browserify pair)

// `(function (…) {…})` / `((a, b) => {…})`: the function inside the parentheses that wrap the whole
// value — layers of them. webpack writes one layer; a bundle that another bundler wrapped again
// has two (`(\n  ((module, exports) => {…})\n)`). A function's own parameter list is not a
// wrapping: its `(` closes before the end
function unwrapParens(text) {
  let value = text.trim();
  for (;;) {
    if (value[0] !== '(' || value[value.length - 1] !== ')' || endOf(value, 0, '(', ')') !== value.length - 1) break;
    const inner = value.slice(1, -1).trim();
    if (!/^(?:\(|(?:async\s+)?function\b)/.test(inner)) break;
    value = inner;
  }
  return value;
}
function classifyMember(member, literal) {
  const text = stripComments(member).trim();
  if (literal === 'array') {
    if (new RegExp(`^\\[\\s*${FUNCTION_START}`).test(text)) return { type: 'factory-with-map', key: null, params: [] };
    const value = unwrapParens(text);
    if (new RegExp(`^${FUNCTION_START}`).test(value)) return { type: 'function', key: null, params: paramsOf(value) };
    return { type: 'other', key: null };
  }
  const method = new RegExp(`^(${KEY})\\s*\\(([^()]*)\\)\\s*\\{`).exec(text);
  if (method) return { type: 'method', key: method[1], params: method[2].split(',').map((s) => s.trim()).filter(Boolean) };
  const prop = new RegExp(`^(${KEY})\\s*:\\s*`).exec(text);
  if (prop) {
    const rest = text.slice(prop[0].length);
    if (new RegExp(`^\\[\\s*${FUNCTION_START}`).test(rest)) return { type: 'factory-with-map', key: prop[1], params: [] };
    const value = unwrapParens(rest);
    if (new RegExp(`^${FUNCTION_START}`).test(value)) return { type: 'function', key: prop[1], params: paramsOf(value) };
  }
  return { type: 'other', key: (new RegExp(`^${KEY}`).exec(text) || [''])[0] };
}

// module ids are literals — a number (any form) or a quoted string; a bare identifier is a variable
const MODULE_ID = `(?:${STR}|${NUM})`;

// the innermost `{…}` block around `pos`
function enclosingBlock(text, pos) {
  const stack = [];
  for (let i = 0; i <= pos && i < text.length; i += 1) {
    if (tokenAt(text, i)) { i = skipToken(text, i) - 1; continue; }
    const ch = text[i];
    if (ch === '{') stack.push(i);
    else if (ch === '}' && stack.length) stack.pop();
  }
  if (!stack.length) return null;
  return { start: stack[stack.length - 1], end: endOf(text, stack[stack.length - 1], '{', '}') };
}

// when the block ending at `blockEnd` is a function body invoked with a literal — `…}([{…`,
// `…}([…)`, `…}({...})` — that literal's opening bracket. webpack 4 puts comment lines between
// the two (`/******/ })\n/****…/\n/******/ ({`), so blanks and comments are stepped over
function argumentLiteralOf(text, blockEnd) {
  let i = blockEnd + 1;
  const skipBlank = () => {
    for (;;) {
      while (i < text.length && /\s/.test(text[i])) i += 1;
      const kind = tokenAt(text, i);
      if (kind !== 'line-comment' && kind !== 'block-comment') return;
      i = skipToken(text, i);
    }
  };
  skipBlank();
  // `})…(` — the function was wrapped in parentheses, as webpack 4's development output does
  if (text[i] === ')') { i += 1; skipBlank(); }
  const m = /^\(\s*\(?[ \t\r\n]*([\[{])/.exec(text.slice(i, i + 80));
  if (!m) return null;
  return { openAt: i + m[0].length - 1, open: m[1] };
}

// `code` without the literals of its factory maps: what is left is the bundler's own code —
// bootstrap, runtime, start-up — so a name matches there only where the bundler wrote it
function outsideMaps(code, maps) {
  let out = '';
  let cursor = 0;
  for (const map of [...maps].sort((a, b) => a.openAt - b.openAt)) {
    if (map.openAt < cursor) continue;
    out += code.slice(cursor, map.openAt);
    cursor = map.close + 1;
  }
  return out + code.slice(cursor);
}

// a chunk id as the file writes it: a number, or a quoted name (chunkIds: "named")
function chunkId(text) {
  return /^\d+$/.test(text) ? Number(text) : unquote(text);
}

// the code that asks for chunk files at run time. Where it is written depends on the bundler:
//   webpack 5   `req.e(245)` in the start-up code, and the loader `req.f.j = function (chunkId) {…}`
//   webpack 4   a module's own code: `req.e(0)` inside a factory. The loader is `req.e = function (…)`
// `inside` is what the modules ask for — the require being the given name per module
function chunkLoading(outside, req, inside) {
  const name = req.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const calls = uniq([
    ...[...outside.matchAll(new RegExp(`(?<![\\w$.])${name}\\s*\\.\\s*e\\s*\\(\\s*(${MODULE_ID})\\s*\\)`, 'g'))].map((hit) => chunkId(hit[1])),
    ...inside,
  ]);
  const loader = new RegExp(`\\b${name}\\s*\\.\\s*(?:e\\s*=\\s*function\\b|f\\s*\\.\\s*j\\s*=)`).test(outside);
  return { present: calls.length > 0 || loader, calls, loader };
}

// Maps of module factories:
//   webpack    `var NAME = {…}` / `[…]` and the same without a name: every member is a function —
//              `id(params){…}`, `id: function (…) {…}`, `id: (function (…) {…})`, `function (…) {…}`,
//              `(function (…) {…})` — plus, optionally, a `{ c: "" }` slot
//   browserify a literal handed to a call: `…})()({1:[function(require, module, exports){…}, {…deps}], …}, {}, [entry])`
// A literal is a candidate when it follows `name =`, or `(` — a function invoked with it
function factoryMaps(code) {
  const maps = [];
  const blanked = blankComments(code);
  const re = new RegExp(`(?:\\b(?:const|let|var)\\s+(${IDENT})\\s*=\\s*|\\b(${IDENT})\\s*=\\s*|\\)\\s*\\(\\s*|\\}\\s*\\(\\s*)\\(?\\s*([\\[{])`, 'g');
  let m;
  while ((m = re.exec(blanked))) {
    const open = m[3];
    const openAt = m.index + m[0].length - 1;
    const close = endOf(code, openAt, open, open === '{' ? '}' : ']');
    if (close === -1) continue;
    const literal = open === '{' ? 'object' : 'array';
    const members = splitMembers(code.slice(openAt + 1, close));
    if (!members.length) { re.lastIndex = close + 1; continue; }
    const kinds = members.map((member) => classifyMember(member, literal));
    const factories = kinds.filter((k) => k.type === 'method' || k.type === 'function').length;
    const publicPathSlots = kinds.filter((k) => k.type === 'other' && k.key === 'c').length;
    const kind = kinds.every((k) => k.type === 'factory-with-map') ? 'browserify'
      : factories >= 1 && kinds.length - factories === publicPathSlots ? 'functions' : null;
    if (kind) maps.push({ kind, literal, name: m[1] || m[2] || null, openAt, close, members, kinds, count: factories || kinds.length });
    re.lastIndex = close + 1;   // literals nested inside one factory are not module maps
  }
  return maps;
}

// `function REQ(id){ … MAP[id](module, module.exports, REQ); … }` — webpack 5's bootstrap — or
// `… MAP[id].call(module.exports, module, module.exports, REQ); …`, webpack 4's. MAP is a map found
// above, or the identifier the bootstrap indexes. Two ways to tie them:
//   the map has that name (`var t = {…}` — webpack 5)
//   the map is the literal the enclosing function was invoked with (`!function (e) {…}([…])`:
//   the bootstrap indexes the parameter `e`, the factories are the argument — webpack 4)
// The first bootstrap of the file, with `in_file`: how many stand in it. One, for a bundle; more
// when bundles were bundled again — an esbuild or rollup wrapper around webpack output — and the
// file is not a bundle to split but several
function webpackBootstrap(code, maps) {
  const found = findBootstraps(code, maps);
  if (!found.length) return null;
  found[0].in_file = found.length;
  return found[0];
}

function findBootstraps(code, maps) {
  const found = [];
  const re = new RegExp(`\\bfunction\\s+(${IDENT})\\s*\\(\\s*(${IDENT})\\s*\\)\\s*\\{`, 'g');
  let m;
  while ((m = re.exec(code))) {
    const open = m.index + m[0].length - 1;
    const close = endOf(code, open, '{', '}');
    if (close === -1) continue;
    const body = code.slice(open + 1, close);
    const direct = new RegExp(`\\b(${IDENT})\\s*\\[\\s*${m[2]}\\s*\\]\\s*\\(\\s*${IDENT}\\s*,\\s*${IDENT}\\s*\\.\\s*exports\\s*,\\s*${m[1]}\\s*\\)`).exec(body);
    const called = new RegExp(`\\b(${IDENT})\\s*\\[\\s*${m[2]}\\s*\\]\\s*\\.\\s*call\\s*\\(\\s*${IDENT}\\s*(?:\\.\\s*exports)?\\s*,\\s*${IDENT}\\s*,\\s*${IDENT}\\s*\\.\\s*exports\\s*,\\s*${m[1]}\\s*\\)`).exec(body);
    const call = direct || called;
    if (!call) continue;
    let map = maps.find((candidate) => candidate.kind === 'functions' && candidate.name === call[1] && candidate.close < m.index) || null;
    let mapLayout = map ? 'named' : null;
    if (!map) {
      const block = enclosingBlock(code, m.index);
      const argument = block && block.end !== -1 ? argumentLiteralOf(code, block.end) : null;
      if (argument) {
        map = maps.find((candidate) => candidate.kind === 'functions' && candidate.openAt === argument.openAt) || null;
        if (map) mapLayout = 'iife-argument';
      }
    }
    if (!map) {
      // a bootstrap with no module of its own: webpack's runtime chunk (`runtimeChunk`). webpack 5
      // names an empty map before the bootstrap, webpack 4 hands the bootstrap's function an empty
      // array. factoryMaps passes empty literals by, so one is recognised here — and only when it
      // is empty: a map that was not recognised as a whole stays unrecognised
      const empty = (openAt, open) => {
        const close = endOf(code, openAt, open, open === '{' ? '}' : ']');
        return close !== -1 && !stripComments(code.slice(openAt + 1, close)).trim() ? { openAt, open, close } : null;
      };
      const block = enclosingBlock(code, m.index);
      const argument = block && block.end !== -1 ? argumentLiteralOf(code, block.end) : null;
      const bare = argument ? empty(argument.openAt, argument.open) : null;
      if (bare) {
        map = { kind: 'functions', literal: bare.open === '{' ? 'object' : 'array', name: null, openAt: bare.openAt, close: bare.close, members: [], kinds: [], count: 0 };
        mapLayout = 'iife-argument';
      } else {
        const decls = [...code.slice(0, m.index).matchAll(new RegExp(`\\b(?:var|let|const)\\s+${call[1]}\\s*=\\s*\\{`, 'g'))];
        const decl = decls[decls.length - 1];
        const got = decl && empty(decl.index + decl[0].length - 1, '{');
        if (got) {
          map = { kind: 'functions', literal: 'object', name: call[1], openAt: got.openAt, close: got.close, members: [], kinds: [], count: 0 };
          mapLayout = 'named';
        }
      }
    }
    // the code that runs after the bootstrap. webpack 4 hands the enclosing function its map as
    // the argument, and what the factories require is not start-up; so the map's literal is left
    // out. `req.s = id` names a mapped entry (webpack 4, older webpack 5); calls with a literal id
    // there are what an inlined entry requires (webpack 5.9x+ start-up code)
    const after = stripComments(map && map.openAt > close
      ? code.slice(close + 1, map.openAt) + code.slice(map.close + 1)
      : code.slice(close + 1));
    const marker = new RegExp(`\\b${m[1]}\\s*\\(\\s*${m[1]}\\s*\\.\\s*s\\s*=\\s*(${MODULE_ID})\\s*\\)`).exec(after);
    const startup = uniq([...after.matchAll(new RegExp(`\\b${m[1]}\\s*\\(\\s*(${MODULE_ID})\\s*\\)`, 'g'))].map((hit) => unquote(hit[1])));
    // a minifier with a single call of the require function turns that call into the function's
    // own invocation: `const t = {}, n = function n(id){…}(970), r = {…start-up…}` — the id the
    // function is invoked with is what the entry requires first
    const invokedWith = new RegExp(`^\\s*\\(\\s*(${MODULE_ID})\\s*\\)`).exec(code.slice(close + 1, close + 60));
    if (invokedWith) startup.unshift(unquote(invokedWith[1]));
    const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    // a harmony (ES module) factory registers its exports: `require.r(exports)` first, then
    // `require.d(exports, "name", …)`. webpack 4 defines those helpers in every bundle, CommonJS
    // sources or not, so only their calls inside a factory say the module is one
    let harmony = false;
    const askedInside = [];
    (map ? map.members : []).forEach((member, i) => {
      const req = esc(map.kinds[i].params[2] || m[1]);
      const text = stripComments(member);
      if (new RegExp(`(?<![\\w$.])${req}\\s*\\.\\s*[rd]\\s*\\(`).test(text)) harmony = true;
      askedInside.push(...[...text.matchAll(new RegExp(`(?<![\\w$.])${req}\\s*\\.\\s*e\\s*\\(\\s*(${MODULE_ID})\\s*\\)`, 'g'))].map((hit) => chunkId(hit[1])));
    });
    // unminified output writes the ask as `req.e(/* import() */ "lazy-a")`: comments go first
    const chunks = chunkLoading(stripComments(outsideMaps(code, maps)), m[1], askedInside);
    found.push({
      require_function: m[1],
      parameter: m[2],
      // the name the bootstrap indexes: the map's own, or the parameter the IIFE receives it as
      module_map: (map && map.name) || call[1],
      map_layout: mapLayout,
      map,
      invocation: called && !direct ? 'call' : 'direct',
      module_count: map ? map.count : null,
      entry_marker: marker ? unquote(marker[1]) : null,
      startup_requires: startup.filter((id) => id !== (marker ? unquote(marker[1]) : null)),
      // other modules are in chunk files this bundle loads at run time —
      // details.webpack.chunk_calls and chunk_loader say how it asks for them
      chunk_loading: chunks.present,
      chunk_calls: chunks.calls,
      chunk_loader: chunks.loader,
      esm_modules: harmony,
      start: m.index,
      end: close + 1,
    });
  }
  return found;
}

// a webpack chunk file — the modules a bundle loads at run time, registered on a global array:
//   webpack 5   `(self.webpackChunk=self.webpackChunk||[]).push([[245],{829(e){…}, …}])`, newer
//               builds `(Array.isArray(self.webpackChunk)?self.webpackChunk:self.webpackChunk=[]).push(…)`
//   webpack 4   `(window.webpackJsonp=window.webpackJsonp||[]).push([[0],{3:function(n,o){…}}])`
// No bootstrap: it does nothing on its own. The map is an object of methods, or an array
function webpackChunkFile(code) {
  const push = new RegExp(`\\.push\\s*\\(\\s*\\[\\s*\\[\\s*((?:${MODULE_ID}\\s*,\\s*)*${MODULE_ID})\\s*\\]\\s*,\\s*([\\[{])`).exec(code);
  if (!push) return null;
  // the array `.push` is called on is the global: its name ends shortly before, and only the
  // fallback to `[]` and the closing parenthesis follow it
  const before = code.slice(Math.max(0, push.index - 240), push.index);
  const globalName = /webpack(?:Chunk|Jsonp)[\w$]*/.exec(before);
  if (!globalName || !/[^({]{0,40}\)\s*$/.test(before.slice(globalName.index + globalName[0].length))) return null;
  const open = push[2];
  const openAt = push.index + push[0].length - 1;
  const close = endOf(code, openAt, open, open === '{' ? '}' : ']');
  if (close === -1) return null;
  const literal = open === '{' ? 'object' : 'array';
  const members = splitMembers(code.slice(openAt + 1, close));
  const kinds = members.map((member) => classifyMember(member, literal));
  const factories = kinds.filter((k) => k.type === 'method' || k.type === 'function' || k.type === 'factory-with-map').length;
  if (!factories || factories !== kinds.length) return null;
  // what follows the map inside the push: nothing, or a third element — start-up code of the
  // chunk's own (webpack 5: a function; webpack 4: a list of deferred modules). That makes the
  // file an entry chunk: the page runs it for its own sake, not because code asks for it
  let after = close + 1;
  while (after < code.length && /\s/.test(code[after])) after += 1;
  return {
    start_up: code[after] === ',',
    global: globalName[0].startsWith('webpackChunk') ? 'webpackChunk' : 'webpackJsonp',
    chunk_ids: push[1].split(',').map(chunkId),
    literal, name: null, openAt, close, members, kinds, count: factories,
  };
}

// esbuild's runtime helpers by the shape of their bodies — what a minifier leaves once it has
// renamed them (v1.10.0; until then a minified esbuild bundle read "unknown"). Each is what esbuild
// 0.27.2 writes MINIFIED, with any names, read on the head of the file as it stands. (v1.10.0
// listed the unminified bodies here, matched the minified `__commonJS`, and its `__esm` matched
// no writing of esbuild at all — found when the list was rebuilt from fresh builds for v1.10.1:
// cjs, esm and iife; targets es2015, 2017, 2018 and node18; with a lazily started ES module and
// without). Two of the collection's files hold the first and the second:
// esbuild-plain.iife.min.js, esbuild-esm-lazy.cjs.min.js
//   commonJS   __commonJS: (cb, mod) => () => (mod || cb((mod = { exports: {} }).exports, mod), mod.exports)
//   esm        __esm:      (fn, res) => () => (fn && (res = fn(fn = 0)), res)
//   copyProps  __copyProps: enumerable: !(desc = __getOwnPropertyDescriptor(from, key)) || desc.enumerable
//   toCommonJS __toCommonJS: ({}, "__esModule", { value: true })
//   export     __export: { get: all[name], enumerable: true }
// Minified, `bun build` writes these bodies too (read in a bundle its package.json builds with
// `bun build --target=node`): they say "wrapped modules", not "esbuild"
const ESBUILD_SHAPES = {
  commonJS: new RegExp(String.raw`\(\s*[\w$]+\s*,\s*[\w$]+\s*\)\s*=>\s*\(\s*\)\s*=>\s*\(\s*[\w$]+\s*\|\|\s*[\w$]+\s*\(\s*\(\s*[\w$]+\s*=\s*\{\s*exports\s*:\s*\{\s*\}\s*\}\s*\)\s*\.exports\s*,\s*[\w$]+\s*\)\s*,\s*[\w$]+\s*\.\s*exports\s*\)`),
  esm: new RegExp(String.raw`\(\s*[\w$]+\s*,\s*[\w$]+\s*\)\s*=>\s*\(\s*\)\s*=>\s*\(\s*[\w$]+\s*&&\s*\(\s*[\w$]+\s*=\s*[\w$]+\s*\(\s*[\w$]+\s*=\s*0\s*\)\s*\)\s*,\s*[\w$]+\s*\)`),
  copyProps: new RegExp(String.raw`enumerable\s*:\s*!\s*\(\s*[\w$]+\s*=\s*[\w$]+\s*\(\s*[\w$]+\s*,\s*[\w$]+\s*\)\s*\)\s*\|\|\s*[\w$]+\s*\.\s*enumerable`),
  toCommonJS: new RegExp(String.raw`\(\s*\{\s*\}\s*,\s*["']__esModule["']\s*,\s*\{\s*value\s*:\s*(?:true|!0)\s*\}\s*\)`),
  export: new RegExp(String.raw`\{\s*get\s*:\s*[\w$]+\s*\[\s*[\w$]+\s*\]\s*,\s*enumerable\s*:\s*(?:true|!0)\s*\}`),
};
// where esbuild's helpers stand: first in the file, after its comments (within the first 1.1 KB
// of code in every sample: three minified builds, two unminified, a 3.2 MB bundle)
const ESBUILD_PROLOGUE = 8192;
// the shapes that name a file of wrapped modules on their own: the two wrapper functions, and the
// property copyer; toCommonJS and export, which other tools echo, name it together
const esbuildByShape = (shapes) => shapes.includes('commonJS') || shapes.includes('esm') || shapes.includes('copyProps') || (shapes.includes('toCommonJS') && shapes.includes('export'));

// which tool wrote the wrappers. Minified, the bodies above are esbuild's and bun's alike, and
// the writer is not known. Not minified, each has bodies of its own: esbuild's read in builds
// made here (0.27.2), bun's in a bundle its package.json builds with `bun build --target=node`
// (3.2 MB; no build of bun was made here):
//   esbuild   `(0, cb[__getOwnPropNames(cb)[0]])(…)` — the call inside __commonJS and inside
//             __esm; its writing since the `cb[mod = {…}].exports` form it had until 0.17
//   bun       __accessProp, __exportSetter, __returnValue, __toESMCache_node — helpers of its own
const ESBUILD_UNMINIFIED_CALL = new RegExp(String.raw`\(0\s*,\s*[\w$]+\s*\[\s*[\w$]+\s*\(\s*[\w$]+\s*\)\s*\[\s*0\s*\]\s*\]\s*\)\s*\(`);
const BUN_HELPERS = ['accessProp', 'exportSetter', 'returnValue', 'toESMCache_node', 'toESMCache_esm'];
function wrapperWriter(head) {
  const bun = BUN_HELPERS.filter((name) => new RegExp(`\\b__${name}\\b`).test(head));
  if (bun.length) return { written_by: 'bun', written_by_basis: `helpers of bun build by name: ${bun.join(', ')}` };
  if (ESBUILD_UNMINIFIED_CALL.test(head)) return { written_by: 'esbuild', written_by_basis: 'the call inside __commonJS or __esm, as esbuild writes it unminified: (0, cb[__getOwnPropNames(cb)[0]])(…)' };
  return { written_by: 'not known', written_by_basis: 'the helpers alone do not name the tool: minified, esbuild and bun write the same bodies' };
}
// "esbuild's", "bun's" — or "esbuild-style" where the writer is not known: for the sentences that
// say what stands around a bundle
const wrapperOwner = (wrappers) => (wrappers && (wrappers.written_by === 'esbuild' || wrappers.written_by === 'bun') ? `${wrappers.written_by}'s` : 'esbuild-style');

// the share of a text's characters that stand on lines of 100 characters or more, and the share
// that is whitespace. A minified file keeps almost all of its characters on long lines and has
// almost none of its whitespace left; a formatted one has a tenth or more of spaces and new lines
// however long its lines are (measured: formatted and dense hand-written sources 10% to 34%,
// minified bundles 0% to 4.3%). Until v1.9.10 "minified" meant four lines at most and 120
// characters a line on average: a minified file with a template literal's line breaks in it
// failed it (five lines), and it asked nothing about the whitespace
function longLineShare(text) {
  let long = 0;
  for (const line of text.split('\n')) if (line.length >= 100) long += line.length;
  return text.length ? long / text.length : 0;
}
function whitespaceShare(text) {
  let ws = 0;
  for (let i = 0; i < text.length; i += 1) { const ch = text.charCodeAt(i); if (ch === 32 || ch === 9 || ch === 10 || ch === 13) ws += 1; }
  return text.length ? ws / text.length : 0;
}

function detectBundles(code) {
  const maps = factoryMaps(code);
  const bootstrap = webpackBootstrap(code, maps);
  const chunkFile = bootstrap ? null : webpackChunkFile(code);
  const browserifyMaps = maps.filter((map) => map.kind === 'browserify');
  const browserifyBootstraps = [...code.matchAll(new RegExp(`\\(function\\(\\)\\{function ${IDENT}\\(\\s*${IDENT}\\s*,\\s*${IDENT}\\s*,\\s*${IDENT}\\s*\\)\\{function ${IDENT}\\(\\s*${IDENT}\\s*,\\s*${IDENT}\\s*\\)\\{`, 'g'))];
  const browserifyBootstrap = browserifyBootstraps.length;
  const out = { factory_maps: maps.map((map) => ({ kind: map.kind, name: map.name, count: map.count })) };
  // module wrappers of esbuild's making around whatever stands in the file: its runtime helpers
  // as it writes them unminified — `__commonJS` (or `__commonJSMin`) and one more, defined at the
  // top of the file — or, minified and renamed, by the shape of their bodies. They are esbuild's
  // helpers, and the file need not be esbuild's: `bun build` writes them too (read in a 3.2 MB
  // bundle whose package.json builds it with `bun build --target=node`) — so the family is named
  // for the layout, and the tool only where its own marker is seen (wrapperWriter below)
  const ESBUILD_HELPERS = ['commonJS', 'commonJSMin', 'esm', 'export', 'toESM', 'getOwnPropNames', 'getPropNames', 'defProp', 'defNormalProp', 'objRestSpread'];
  const helpersFound = ESBUILD_HELPERS.filter((name) => new RegExp(`__${name}\\s*=`).test(code));
  // minified, esbuild renames its helpers: then they are known by the shape of their bodies
  // (ESBUILD_SHAPES above). Only in the prologue — the first ESBUILD_PROLOGUE characters after the
  // comments: esbuild writes its helpers first, and a bundle may hold, deep inside it, a dependency
  // that was itself bundled by esbuild (a 1.7 MB production bundle of an obfuscator carries the
  // three helper shapes at 65% of the file; its helpers are webpack's, at the top).
  // One cheap look first, then the five shapes only where the look finds something
  // (the comments of the head of the file are taken out for the look: a banner is short; the
  // shapes themselves run on the head as it stands, so that each hit has its place in the file)
  const head = code.slice(0, ESBUILD_PROLOGUE * 4);
  const prologue = stripComments(head).slice(0, ESBUILD_PROLOGUE);
  const STRONGEST = /exports\s*:\s*\{\s*\}|\(\s*0\s*,|\.enumerable|__esModule|enumerable\s*:\s*(?:true|!0)/;
  const shapeHits = !STRONGEST.test(prologue) ? [] : Object.entries(ESBUILD_SHAPES).map(([helper, re]) => [helper, re.exec(head)]).filter(([, hit]) => hit);
  const shapesFound = shapeHits.map(([helper]) => helper);
  // where the helpers stand against the first structure of another bundler — a module map, a
  // bootstrap, a chunk file's map. They wrap the file only when they come first: a webpack or a
  // browserify bundle has, in its first 8 KB, the code of a dependency that esbuild bundled, with
  // the helpers after the bundler's own map or bootstrap (built for v1.10.1: webpack 4 and 5,
  // production and development, each around such a dependency — the five read "esbuild-bundle"
  // until then, three of them since v1.9.3 by the name of the helpers, two since v1.10.0 by shape)
  const bundleAt = Math.min(Infinity, ...maps.map((map) => map.openAt), ...(bootstrap ? [bootstrap.start] : []), ...(chunkFile ? [chunkFile.openAt] : []), ...(browserifyBootstraps.length ? [browserifyBootstraps[0].index] : []));
  const namedAt = helpersFound.length ? Math.min(...helpersFound.map((name) => code.search(new RegExp(`__${name}\\s*=`)))) : Infinity;
  const shapeAt = shapeHits.length ? Math.min(...shapeHits.map(([, hit]) => hit.index)) : Infinity;
  // by name when a named helper is what stands first; a file whose wrappers are minified may
  // still name a helper deep inside it (a dependency of its own that was not minified)
  const byName = namedAt <= shapeAt && helpersFound.some((name) => name === 'commonJS' || name === 'commonJSMin' || name === 'esm') && helpersFound.length >= 2;
  if ((byName || esbuildByShape(shapesFound)) && Math.min(namedAt, shapeAt) < bundleAt) {
    out.wrappers = {
      ...wrapperWriter(head),
      known_by: byName ? 'name' : 'shape',
      helpers: byName ? helpersFound : shapesFound,
      helper_names: byName ? 'as esbuild writes them'
        // esbuild output from ES-module sources alone has no __commonJS to be known by; its other
        // helpers may keep their names all the same
        : helpersFound.length && namedAt < ESBUILD_PROLOGUE ? 'as esbuild writes them, with no __commonJS among them — the file is known by the shape of their bodies'
          : 'renamed — the helpers are known by the shape of their bodies',
      shapes: shapesFound,
      // the calls, counted by the helpers' names — as esbuild makes them,
      // `__commonJS({ "file.js"(exports, module) {…} })`, `__esm({ … })` — and as bun does,
      // `__commonJS(((exports, module) => {…}))`, `__esm(() => {…})` (until v1.10.1 only the first
      // form was counted: 0 wrappers in a bun build that has 51). Null where the helpers are
      // known by their shape: their names are gone, and so is the count
      commonjs_wrappers: byName ? count(code, /\b__commonJS(?:Min)?\s*\(\s*[{(]/g) : null,
      esm_wrappers: byName ? count(code, /\b__esm(?:Min)?\s*\(\s*[{(]/g) : null,
    };
  }
  if (bootstrap) {
    const req = bootstrap.require_function;
    out.webpack = {
      // one bootstrap makes a bundle; several make a file of bundles (see webpackBootstrap)
      bundles_in_file: bootstrap.in_file,
      require_function: req,
      module_map: bootstrap.module_map,
      map_layout: bootstrap.map_layout,
      bootstrap: bootstrap.invocation === 'call' ? 'webpack-4 (map[id].call(…))' : 'map[id](…)',
      module_count: bootstrap.module_count,
      entry_layout: bootstrap.module_count === 0 ? 'not-in-file'
        : bootstrap.entry_marker ? 'in-map' : bootstrap.startup_requires.length ? 'inlined-startup' : 'unknown',
      entry_marker: bootstrap.entry_marker,
      startup_requires: bootstrap.startup_requires,
      // more modules are in chunk files, loaded at run time: `req.e(<id>)` asks for one
      chunk_loading: bootstrap.chunk_loading,
      chunk_calls: bootstrap.chunk_calls,
      chunk_loader: bootstrap.chunk_loader,
      esm_modules: bootstrap.esm_modules,
      webpack_jsonp: /webpackJsonp|webpackChunk\w*/.test(code),
      confidence: bootstrap.map ? 'certain' : 'probable',
    };
  }
  if (chunkFile) {
    out.webpack_chunk = { global: chunkFile.global, chunk_ids: chunkFile.chunk_ids, module_count: chunkFile.count, entry_chunk: chunkFile.start_up };
  }
  if (browserifyMaps.length || browserifyBootstrap > 0) {
    const first = browserifyMaps[0];
    out.browserify = {
      bootstrap: browserifyBootstrap,
      module_map: first ? first.name : null,
      module_count: first ? first.count : null,
    };
  }
  return { bundles: out, maps, bootstrap, chunkFile };
}

// The javascript-obfuscator table, by layout:
//   table function (every 2.x+ build) rewrites itself into `return <array>`
//   top-level array (0.x) — only a table when something rotates it or a lookup reads it by name
// plus a lookup whose body assigns `index = index - base`, and the rotation IIFE.
// The key scheme: rc4 schedules its key as `key[i % key.length]` — not "0xff appears somewhere".
function detectStringTable(raw, code) {
  const tableFunction = code.match(/function\s+([\w$]+)\s*\(\s*\)\s*\{[^{}]{0,120}?\b[\w$]+\s*=\s*\[\s*['"`][\s\S]{0,400000}?\b\1\s*=\s*function\s*\(\s*\)\s*\{[^{}]{0,80}?return\s+[\w$]+\s*;?\s*\}\s*;?\s*return\s+\1\s*\(\s*\)/);
  const topArray = raw.match(new RegExp(`(?:const|var|let)\\s+(${IDENT})\\s*=\\s*\\[\\s*(?:${STR}\\s*,\\s*){5,}`));
  const lookups = uniq([...code.matchAll(new RegExp(`\\bfunction\\s+(${IDENT})\\s*\\(\\s*${IDENT}\\s*,\\s*${IDENT}\\s*\\)\\s*\\{[\\s\\S]{0,400}?\\b(${IDENT})\\s*=\\s*\\2\\s*-\\s*`, 'g'))].map((hit) => hit[1]));
  let rotation = false;
  // the rotation count is a plain hex (`0x8d853`) or, with numbersToExpressions, arithmetic
  // (`0x60583*0x1+0xb92*0x26+-0x1*0x46a3e`): nothing nested, so no parentheses inside it
  for (const m of code.matchAll(/\(\s*function\s*\(\s*[\w$]+\s*,\s*[\w$]+\s*\)\s*\{[\s\S]{0,20000}?\}\s*\(\s*[\w$]+(?:\(\))?\s*,\s*[^()]{1,160}\)\s*\)/g)) {
    if (/[\[.]\s*['"]?(?:push)['"]?\s*\]?\s*\(/.test(m[0]) && /[\[.]\s*['"]?(?:shift)['"]?\s*\]?\s*\(/.test(m[0])) { rotation = true; break; }
  }
  const topArrayIsTable = Boolean(topArray) && (rotation || (lookups.length > 0 && new RegExp(`\\b${topArray[1]}\\s*\\[`).test(code)));
  const present = Boolean(tableFunction || topArrayIsTable);
  const rc4 = new RegExp(`(?:\\[\\s*['"]charCodeAt['"]\\s*\\]|\\.charCodeAt)\\s*\\(\\s*${IDENT}\\s*%\\s*${IDENT}\\s*(?:\\[\\s*['"]length['"]\\s*\\]|\\.length)\\s*\\)`).test(code);
  const base64 = /abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789\+\/=/.test(code);
  return {
    present,
    tool: present ? 'javascript-obfuscator' : null,
    layout: tableFunction ? 'table-function' : topArrayIsTable ? 'top-level-array' : null,
    table_function: tableFunction ? tableFunction[1] : null,
    top_level_array: topArrayIsTable ? topArray[1] : null,
    lookups,
    index_bases: count(code, new RegExp(`\\b(${IDENT})\\s*=\\s*\\1\\s*-\\s*`, 'g')),
    rotation_iife: rotation,
    key_scheme: rc4 ? 'rc4' : base64 ? 'base64' : present ? 'plain' : null,
    global_prefix: /\ba0_0x[0-9a-f]{4,}\b/.test(code) ? 'a0_0x' : /\b_0x[0-9a-f]{4,}\b/.test(code) ? '_0x' : null,
  };
}

// The classic shell, as every copy of that packer writes it:
//   eval(function(p,a,c,k,e,d){…}('<payload>', BASE, COUNT, '<words>'.split('|'),0,{}))
const PACKER_STRING = "('(?:[^'\\\\\\n]|\\\\.)*')";
function classicShell(code) {
  const head = /(?:^|[^\w$])eval\s*\(\s*function\s*\(\s*p\s*,\s*a\s*,\s*c\s*,\s*k\s*,\s*e\s*,\s*d\s*\)\s*\{/.exec(code);
  if (!head) return null;
  const offset = head.index + head[0].indexOf('eval');
  const pattern = new RegExp(`\\}\\s*\\(\\s*${PACKER_STRING}\\s*,\\s*(\\d+)\\s*,\\s*(\\d+)\\s*,\\s*${PACKER_STRING}\\s*\\.\\s*split\\s*\\(\\s*'\\|'\\s*\\)`);
  const call = pattern.exec(code.slice(offset));
  if (!call) return { offset, base: null, dictionary_size: null };
  return { offset, base: Number(call[2]), dictionary_size: Number(call[3]), payload_literal: call[1], words_literal: call[4] };
}

// Its unpacker is one fixed algorithm: every word goes back where its base-N token stands, from
// the last token to the first. That is arithmetic — the payload is read without running anything
// from the sample (decode_eval_wrapper.js needs its vm route only for other packers).
function classicUnpack(code) {
  const shell = classicShell(code);
  if (!shell || !shell.payload_literal) return null;
  // both operands are single-quoted string literals and nothing else (they were matched as
  // such), so reading their values cannot execute anything
  const value = (literal) => Function(`"use strict"; return (${literal});`)();
  const payload = value(shell.payload_literal);
  const words = String(value(shell.words_literal)).split('|');
  const tokenOf = (n) => (n < shell.base ? '' : tokenOf(Math.floor(n / shell.base))) + (((n %= shell.base) > 35) ? String.fromCharCode(n + 29) : n.toString(36));
  let decoded = payload;
  for (let c = shell.dictionary_size - 1; c >= 0; c -= 1) {
    if (words[c]) decoded = decoded.replace(new RegExp(`\\b${tokenOf(c)}\\b`, 'g'), words[c]);
  }
  return { ...shell, decoded };
}

// `name_0x1a2b(0x1, 'key')`: a call to a hex-named function with a numeric first argument — the
// lookups that feed on a string table
const HEX_INDEXED_CALL = /\b(?:[_$A-Za-z][\w$]*)?_0x[0-9a-f]{4,8}\s*\(\s*(?:['"](?:0x[0-9a-f]+|\d+)['"]|0x[0-9a-f]+|\d+)\s*[,)]/g;
function hexIndexedCalls(code) {
  return count(code, HEX_INDEXED_CALL);
}

// What another tool asks before it starts: is a string table still in this file, and how many
// hex-indexed lookups read it — `details.string_table` and `signals.hex_dispatch_calls` of
// inspect(), and nothing else. (run_ast_pipeline.js asked inspect() for these two and discarded
// the rest; on a 3.2 MB file that rest, the search for bundles above all, was 0.9 s of its 2.8 s.)
function stringTableStatus(rawCode) {
  const code = unescapeForMatching(rawCode);
  const table = detectStringTable(rawCode, code);
  return { table: table.present ? table : null, hex_dispatch_calls: hexIndexedCalls(code) };
}

function inspect(rawCode) {
  const code = unescapeForMatching(rawCode);
  const table = detectStringTable(rawCode, code);
  const { bundles } = detectBundles(code);
  const packer = count(rawCode, /(?:^|[^\w$])eval\s*\(\s*function\s*\(\s*p\s*,\s*a\s*,\s*c\s*,\s*k\s*,\s*e\s*,\s*d\s*\)\s*\{/g);
  const packerShell = packer > 0 ? classicShell(rawCode) : null;
  const packerBase = packerShell ? [null, String(packerShell.base)] : null;
  // the old dispatcher form, `while (true) { try { … switch (…) { case …: continue 'label'`:
  // `!![]` for `true` is the obfuscator's writing, and counted on its own; a plain `while (true)`
  // is counted only with the labelled continues — a parser's or a scanner's `while (true) { … }`
  // followed by a `switch` somewhere below is ordinary code (esprima's own bundle read as flattened)
  const continueLabels = count(code, /\bcontinue\s+['"][A-Za-z]{1,12}['"]\s*;/g);
  const legacySwitch = count(code, /while\s*\(\s*!!\[\]\s*\)\s*\{[\s\S]{0,1200}?switch\s*\(/g)
    || (continueLabels > 0 ? count(code, /while\s*\(\s*true\s*\)\s*\{[\s\S]{0,400}?switch\s*\(/g) : 0);
  // javascript-obfuscator's flattening cuts the body into `obj[lookup(0x1, 'k')] = function (…) {…}`
  // pieces: the index is a call. `prototype["delete"] = function () {` is how ordinary code writes
  // a method, and real bundles hold it by the dozen (read as flattened until v1.9.3)
  const flattenedPieces = count(code, new RegExp(`\\b${IDENT}\\s*\\[\\s*${IDENT}\\s*\\([^\\]]*\\]\\s*=\\s*function\\s*\\(`, 'g'));
  const dispatchers = count(code, new RegExp(`\\{\\s*${STR}\\s*:\\s*function\\s*\\(\\s*\\)\\s*\\{`));
  const controlFlow = flattenedPieces >= 1 || legacySwitch > 0 || continueLabels > 0 || dispatchers >= 2;
  // a function reads its own source text and looks for a newline: the anti-beautify check
  const selfDefending = count(code, /\(\s*['"]{2}\s*\+\s*function\s*\(\s*\)\s*\{[^{}]{0,400}\}\s*\)\s*(?:\[\s*['"]indexOf['"]\s*\]|\.indexOf)\s*\(\s*['"]\\n['"]\s*\)/g);
  // runs of four comma-separated numbers: the shape of a numeric-ASCII payload. Counted, and no
  // more than that — it is not made a family. No sample of such a file is in the collection (every
  // positive would be a guess), and the one real 1.7 MB bundle read with it was a plain table
  const numericAscii = count(code, /\d{1,3},\d{1,3},\d{1,3},\d{1,3}/g);
  const lines = rawCode.split('\n').length;

  const families = [];
  if (packer > 0) families.push('eval-packer');
  if (table.present) families.push('string-table-obfuscation');
  if (bundles.browserify) families.push('browserify-bundle');
  // the outermost bundler first: a bundle inside module wrappers is a file of wrapped modules
  // that holds a bundle. (Until v1.10.1 the family was "esbuild-bundle", and the file was called
  // esbuild's whatever wrote it — bun builds read as esbuild's, and so did a webpack bundle with
  // an esbuild-made dependency among its first 8 KB)
  if (bundles.wrappers) families.push('wrapped-module-bundle');
  if (bundles.webpack && bundles.webpack.bundles_in_file === 1) families.push('webpack-bundle');
  else if (bundles.webpack) families.push('several-webpack-bundles');
  if (bundles.webpack_chunk) families.push('webpack-chunk');
  if (controlFlow) families.push('control-flow-flattening');
  const family = families[0] || 'unknown';

  const hexIndexed = hexIndexedCalls(code);
  const callers = table.lookups.length
    ? uniq([...code.matchAll(new RegExp(`\\bfunction\\s+(${IDENT})\\s*\\([^)]*\\)\\s*\\{[\\s\\S]{0,400}?\\b(?:${table.lookups.join('|')})\\s*\\(`, 'g'))].map((hit) => hit[1])).slice(0, 12)
    : [];

  const nextTools = [];
  if (packer > 0) nextTools.push({ script: 'scripts/decode_eval_wrapper.js', why: 'unpack the eval shell first — nothing inside is visible until then' });
  if (table.present) {
    nextTools.push({ script: 'scripts/recover_string_table.js', why: 'string tables through webcrack (Node 22 or 24); exit 1 means the table is still there' });
    if (table.key_scheme === 'plain' || table.key_scheme === 'base64') nextTools.push({ script: 'scripts/decode_string_array_runtime.js', why: `a ${table.key_scheme} table, on any Node, with no install` });
  }
  // unbundle.js makes one tree that runs like its inputs: a bundle whose modules are all in the
  // file; a bundle together with the chunk files it loads (they have to be passed with it); a
  // chunk file on its own, to read. Not several bundles in one file: bundles that were bundled
  // again, inside another bundler's wrappers, are not one tree's worth
  // a tool that would be the next one, and why it is not for this file
  const notOffered = [];
  const several = bundles.webpack && bundles.webpack.bundles_in_file > 1;
  // the tool that wrote the wrappers is named where a marker of it was seen, and otherwise the
  // wrappers are "esbuild-style": esbuild's helpers, which bun and rolldown write as well
  const wrapperOf = wrapperOwner(bundles.wrappers);
  if (several) {
    notOffered.push({ script: 'scripts/unbundle.js', why: `${bundles.webpack.bundles_in_file} webpack bundles stand in this one file — bundles that were bundled again (${bundles.wrappers ? `inside ${wrapperOf} module wrappers` : 'by another bundler'}). unbundle.js cuts a file with one bundle; these are cut one at a time nowhere yet` });
  }
  if (bundles.browserify) nextTools.push({ script: 'scripts/unbundle.js', why: 'browserify module map → one file per module, a runnable tree' });
  // (the space before the parenthesis was missing until v1.10.0: "a runnable treeinside esbuild's…")
  const wrapped = bundles.wrappers ? ` (inside ${wrapperOf} module wrappers, which the tree keeps)` : '';
  if (!several && bundles.webpack && !bundles.webpack.chunk_loading) {
    nextTools.push({ script: 'scripts/unbundle.js', why: `webpack module map → one file per module, a runnable tree${wrapped}` });
  } else if (!several && bundles.webpack) {
    if (bundles.webpack.module_count === 0) {
      // the bootstrap on its own: every module, the entry's included, is in a chunk file
      nextTools.push({ script: 'scripts/unbundle.js', why: 'webpack\'s runtime on its own — the bootstrap and no module: pass it with the chunk files, the entry chunk and the lazy ones, all into one tree' });
    } else {
      const asked = bundles.webpack.chunk_calls.length ? ` — it asks for ${bundles.webpack.chunk_calls.join(', ')}` : '';
      nextTools.push({ script: 'scripts/unbundle.js', why: `webpack bundle + its chunk files → one tree, runnable: pass the chunk files after the bundle${asked}` });
    }
  }
  if (bundles.webpack_chunk) {
    nextTools.push({ script: 'scripts/unbundle.js', why: 'a webpack chunk file → one file per module, to read; it has no bootstrap and does nothing on its own' });
  }
  if (families.length && families.every((f) => f === 'string-table-obfuscation' || f === 'control-flow-flattening')) {
    nextTools.push({ script: 'scripts/run_ast_pipeline.js', why: 'once no lookup is left: recover_string_table.js exited 0' });
  }

  return {
    family,
    families,
    details: {
      eval_packer: packer > 0 ? { shells: packer, base: packerShell ? packerShell.base : null, dictionary_size: packerShell ? packerShell.dictionary_size : null, offset: packerShell ? packerShell.offset : null } : null,
      string_table: table.present ? table : null,
      webpack: bundles.webpack || null,
      // several webpack bundles in one file: bundles that were bundled again
      bundles_in_file: bundles.webpack ? bundles.webpack.bundles_in_file : 0,
      // the module wrappers around everything, when they are the first code of the file: who
      // wrote them as far as a marker says (`written_by`, `written_by_basis`)
      wrappers: bundles.wrappers || null,
      webpack_chunk: bundles.webpack_chunk || null,
      browserify: bundles.browserify || null,
      control_flow: controlFlow ? { flattened_pieces: flattenedPieces, while_switch_dispatchers: legacySwitch, continue_labels: continueLabels, dispatch_objects: dispatchers } : null,
      self_defending: selfDefending > 0 ? { markers: selfDefending, marker_verified_on: 'javascript-obfuscator 5.10.1' } : false,
      hex_literals_in_expressions: count(code, /0x[0-9a-f]+\s*[*+-]/g),
      // runs of four comma-separated numbers: the shape of a numeric-ASCII payload — a count, not a family
      numeric_ascii_chunks: numericAscii,
      // minified when at least half the characters stand on lines of 100 or more (until v1.9.10:
      // four lines at most, 120 characters a line on average — which a minified file with a
      // template literal's line breaks in it failed)
      looks_minified: whitespaceShare(rawCode) < 0.08 && longLineShare(rawCode) >= 0.5,
      long_line_share: Math.round(longLineShare(rawCode) * 100) / 100,
      whitespace_share: Math.round(whitespaceShare(rawCode) * 1000) / 1000,
      line_length_average: Math.round(rawCode.length / Math.max(1, lines)),
    },
    // the old counters, same keys: plan_static_toolchain.js reads them
    signals: {
      hex_var_count: count(code, /\b(?:a0)?_0x[0-9a-f]+\b/g),
      hex_dispatch_calls: hexIndexed,
      while_switch_dispatchers: legacySwitch,
      self_defending_markers: selfDefending,
      string_array_hints: count(code, /\[[^\]]*['"][^'"]{2,}['"][^\]]*\]/g),
      numeric_ascii_chunks: numericAscii,
      browserify_bootstrap: bundles.browserify ? bundles.browserify.bootstrap : 0,
    },
    samples: {
      hex_vars: uniq([...code.matchAll(/\b((?:a0)?_0x[0-9a-f]{4,})\b/g)].map((hit) => hit[1])).slice(0, 30),
      string_table: table.present ? { table_function: table.table_function, top_level_array: table.top_level_array, lookups: table.lookups, callers } : null,
      factory_maps: bundles.factory_maps,
    },
    next_tools: nextTools,
    not_offered: notOffered,
    recommendations: nextTools.map((tool) => `${tool.script} — ${tool.why}`),
    checked: family === 'unknown'
      ? ['string table: table function, top-level array, lookup with a base, rotation IIFE', 'bundle: webpack / browserify module maps and bootstraps', 'eval packer shell', 'control flow: flattened pieces, dispatch objects, while+switch, labelled continue', 'numeric ASCII runs — counted in signals, never a family: this collection has no sample of such a file']
      : undefined,
  };
}

module.exports = {
  inspect, unescapeForMatching, tokenAt, skipToken, skipTemplate, skipQuoted, regexAllowed, endOf, splitMembers, stripComments, blankComments, unwrapParens,
  classifyMember, paramsOf, factoryMaps, webpackBootstrap, webpackChunkFile, detectBundles, detectStringTable, stringTableStatus,
  memberRanges, KEY, IDENT, STR, MODULE_ID, unquote, chunkId, enclosingBlock, argumentLiteralOf, outsideMaps,
  classicShell, classicUnpack, wrapperOwner,
};

if (require.main === module) {
  const file = process.argv[2];
  if (!file || process.argv.length !== 3) {
    usage(USAGE, 2)
  }
  let raw;
  try {
    // a file that is not text is not a program: refused like one that is not there (until v1.10.1 it was "unknown")
    raw = textFile(file, 'the input');
  } catch (err) {
    console.error(`inspect_obfuscation_family: cannot read ${file} — ${err.message}`);
    process.exit(2);
  }
  console.log(JSON.stringify({ file, ...inspect(raw) }, null, 2));
}
