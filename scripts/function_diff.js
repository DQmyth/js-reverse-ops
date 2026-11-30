#!/usr/bin/env node
// function_diff — rank what moved between two builds of a script by their functions: for every
// function of both files (declarations, expressions, arrows), where it was and what it called;
// changed, added and removed are listed by a reverse-engineering score (security-word density in
// the function, calls made, size), so that drift analysis starts from the helpers that matter.
// Read by acorn (v1.9.4; esprima 4.0 before, which read syntax up to ES2019 and — tolerant — half
// of what it could not): a script, or an ES module when the text has import / export; a file that
// is not JavaScript as written is refused with the position. Options that are not what they should
// be are said (a word where --top wants a number, --output without a file, an option nobody knows).
// Usage: node scripts/function_diff.js <old.js> <new.js> [--top N] [--output result.json]
// Exit 0 with the report on stdout or in --output; 1 unreadable input, an output that cannot be
// written, or usage (a note on what was wrong precedes the usage line).
const fs = require('fs');
const crypto = require('crypto');
const acorn = require('acorn');
const estraverse = require('estraverse');
const astring = require('astring');

// estraverse 5.3 walks the tree of its own day: it has no word for a class's static block or a
// decorated class's accessor property, and would not enter what is inside them
estraverse.VisitorKeys.StaticBlock = ['body'];
estraverse.VisitorKeys.AccessorProperty = ['key', 'value'];

const USAGE = 'Usage: function_diff.js <old.js> <new.js> [--top N] [--output result.json]';
const { help } = require('./lib/usage');


function usage(note) {
  if (note) console.error(`function_diff: ${note}`);
  console.error(USAGE);
  process.exit(1);
}
help(USAGE);

function fail(file, note) {
  console.error(`function_diff: ${file} — ${note}`);
  process.exit(1);
}

if (process.argv.length < 4) usage();

const oldPath = process.argv[2];
const newPath = process.argv[3];

// the options, one by one. Until v1.9.7 `--top` took anything (a word, a negative or a fractional
// number: an empty list came out of it, and exit 0), `--output` without a value wrote nothing and
// said nothing, an option nobody knows was passed over
let topN = 10;
let outPath = null;
for (let i = 4; i < process.argv.length; i += 1) {
  const arg = process.argv[i];
  const value = process.argv[i + 1];
  if (arg === '--top' || arg === '--output') {
    if (!value || value.startsWith('--')) usage(`${arg} needs ${arg === '--top' ? 'a whole number of 1 or more' : 'a file'}`);
    i += 1;
    if (arg === '--top') {
      if (!/^\d+$/.test(value) || Number(value) < 1) usage(`--top needs a whole number of 1 or more, not ${value}`);
      topN = Number(value);
    } else outPath = value;
    continue;
  }
  usage(`unknown option ${arg}`);
}

const KEYWORD_RE = /sign|signature|token|nonce|encrypt|decrypt|cookie|timestamp|md5|sha|hmac|aes|rsa|crypto|digest|payload|headers|authorization/i;

function read(file) {
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (err) {
    fail(file, `cannot read — ${err.message}`);
  }
  return text;
}

function hash(text) {
  return crypto.createHash('sha256').update(text).digest('hex');
}

// a script, or an ES module when the text has import / export. Where both fail, the place the
// script reading stopped — unless that was the first import, and the real error is further down
function parse(text, file) {
  try {
    return acorn.parse(text, { ecmaVersion: 'latest', sourceType: 'script', ranges: true });
  } catch (errScript) {
    try {
      return acorn.parse(text, { ecmaVersion: 'latest', sourceType: 'module', ranges: true });
    } catch (errModule) {
      const err = /import|export|keyword 'await'/.test(String(errScript.message)) ? errModule : errScript;
      const at = err.loc ? ` (line ${err.loc.line}, column ${err.loc.column + 1})` : '';
      fail(file, `not JavaScript as written — ${err.message.replace(/\s*\(.*\)\s*$/, '')}${at}`);
    }
  }
  return null;
}

function functionNameFromParent(parent) {
  if (!parent) return null;
  if (parent.type === 'VariableDeclarator' && parent.id.type === 'Identifier') return parent.id.name;
  if (parent.type === 'AssignmentExpression') {
    const left = parent.left;
    if (left.type === 'Identifier') return left.name;
    if (left.type === 'MemberExpression') return astring.generate(left);
  }
  if (parent.type === 'Property' || parent.type === 'MethodDefinition' || parent.type === 'PropertyDefinition') {
    if (parent.key.type === 'Identifier') return parent.key.name;
    if (parent.key.type === 'Literal') return String(parent.key.value);
    if (parent.key.type === 'PrivateIdentifier') return `#${parent.key.name}`;
  }
  return null;
}

// every function of a file with the calls made inside it, nested functions' calls included. One
// walk: a function on the stack takes each call the walk meets below it (the tool used to walk
// every function again inside its parents)
function collectFunctions(file) {
  const code = read(file);
  const ast = parse(code, file);
  if (!ast) return [];
  const list = [];
  const stack = [];
  const anonCount = { value: 0 };
  const calleeText = new Map();
  estraverse.traverse(ast, {
    enter(node, parent) {
      if (node.type === 'CallExpression') {
        let text = calleeText.get(node.callee);
        if (text === undefined) {
          text = astring.generate(node.callee);
          calleeText.set(node.callee, text);
        }
        for (const fn of stack) fn.calls.add(text);
        return;
      }
      if (!['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression'].includes(node.type)) return;
      let name = node.id && node.id.name;
      if (!name) name = functionNameFromParent(parent);
      if (!name) {
        anonCount.value += 1;
        name = `<anonymous:${anonCount.value}>`;
      }
      // the first of the function's own calls, and of those below it: the name is what the
      // declaration gives it (a method, a property); the parent is known when the node is entered
      const source = code.slice(node.range[0], node.range[1]);
      const entry = { name, node, source, calls: new Set() };
      list.push(entry);
      stack.push(entry);
    },
    leave(node) {
      if (stack.length && stack[stack.length - 1].node === node) stack.pop();
    },
    fallback: 'iteration',
  });
  return list.map((fn) => {
    const calls = [...fn.calls].slice(0, 20);
    const keywordHits = (fn.source.match(new RegExp(KEYWORD_RE.source, 'gi')) || []).length;
    const length = fn.node.range[1] - fn.node.range[0];
    return {
      name: fn.name,
      file,
      start: fn.node.range[0],
      end: fn.node.range[1],
      length,
      source: fn.source,
      hash: hash(fn.source),
      calls,
      keyword_hits: keywordHits,
      score: keywordHits * 5 + Math.min(calls.length, 10) + Math.min(Math.floor(length / 80), 10),
    };
  });
}

function mapByName(funcs) {
  const map = new Map();
  for (const fn of funcs) {
    if (!map.has(fn.name)) map.set(fn.name, []);
    map.get(fn.name).push(fn);
  }
  return map;
}

function summarizeChange(oldFn, newFn) {
  return {
    name: newFn ? newFn.name : oldFn.name,
    old_hash: oldFn ? oldFn.hash : null,
    new_hash: newFn ? newFn.hash : null,
    old_length: oldFn ? oldFn.length : null,
    new_length: newFn ? newFn.length : null,
    old_score: oldFn ? oldFn.score : null,
    new_score: newFn ? newFn.score : null,
    keyword_shift: (newFn?.keyword_hits || 0) - (oldFn?.keyword_hits || 0),
    calls_added: newFn ? newFn.calls.filter((x) => !((oldFn?.calls || []).includes(x))) : [],
    calls_removed: oldFn ? oldFn.calls.filter((x) => !((newFn?.calls || []).includes(x))) : [],
    preview_old: oldFn ? oldFn.source.slice(0, 220) : null,
    preview_new: newFn ? newFn.source.slice(0, 220) : null,
  };
}

const oldFns = collectFunctions(oldPath);
const newFns = collectFunctions(newPath);
const oldMap = mapByName(oldFns);
const newMap = mapByName(newFns);
const names = [...new Set([...oldMap.keys(), ...newMap.keys()])].sort();

const changed = [];
const added = [];
const removed = [];
for (const name of names) {
  const oldGroup = oldMap.get(name) || [];
  const newGroup = newMap.get(name) || [];
  if (!oldGroup.length) {
    for (const fn of newGroup) added.push(summarizeChange(null, fn));
    continue;
  }
  if (!newGroup.length) {
    for (const fn of oldGroup) removed.push(summarizeChange(fn, null));
    continue;
  }
  const pairs = Math.max(oldGroup.length, newGroup.length);
  for (let i = 0; i < pairs; i += 1) {
    const oldFn = oldGroup[i] || null;
    const newFn = newGroup[i] || null;
    if (!oldFn || !newFn || oldFn.hash !== newFn.hash) changed.push(summarizeChange(oldFn, newFn));
  }
}

changed.sort((a, b) => ((b.new_score || 0) + Math.abs(b.keyword_shift)) - ((a.new_score || 0) + Math.abs(a.keyword_shift)));
added.sort((a, b) => (b.new_score || 0) - (a.new_score || 0));
removed.sort((a, b) => (b.old_score || 0) - (a.old_score || 0));

const result = {
  old_file: oldPath,
  new_file: newPath,
  totals: {
    old_functions: oldFns.length,
    new_functions: newFns.length,
    changed: changed.length,
    added: added.length,
    removed: removed.length,
  },
  top_changed: changed.slice(0, topN),
  top_added: added.slice(0, topN),
  top_removed: removed.slice(0, topN),
  hints: [],
};

if (result.top_changed.some((x) => (x.keyword_shift || 0) !== 0)) {
  result.hints.push('Keyword density changed inside candidate functions; inspect signature and header helpers first.');
}
if (result.top_changed.some((x) => x.calls_added.length || x.calls_removed.length)) {
  result.hints.push('Call graph edges moved in changed functions; inspect helper neighborhoods around the listed callees.');
}
if (result.top_added.some((x) => (x.new_score || 0) >= 8)) {
  result.hints.push('A new high-signal function appeared; verify whether the algorithm was split into a fresh helper.');
}

const json = JSON.stringify(result, null, 2);
if (outPath) {
  try {
    fs.writeFileSync(outPath, json + '\n', 'utf8');
  } catch (err) {
    console.error(`function_diff: cannot write ${outPath} — ${err.message}`);
    process.exit(1);
  }
} else console.log(json);
