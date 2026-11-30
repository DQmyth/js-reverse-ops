#!/usr/bin/env node
// AST 清洗管线 — clean up an ALREADY DECODED script: fold constants, prune dead branches, split
// sequences, inline string arrays / object maps / proxies, unroll switch loops, turn computed
// members static, and label VM opcodes (--labels). For reading code; every pass keeps behaviour —
// the test runs each cleaned file next to its input (tests/unit/run-ast-pipeline.test.js), and
// tests/integration/collection-behaviour.test.js cleans the whole fixture collection into a mirror of
// itself and holds every bundle, source and chunk file to what the original answers (v1.9.10; until
// then about 25 of the 94 files were compared). v1.9.10 also: the inspector is asked only for the
// two values that decide the string-table refusal below, comments are placed in one pass, and the
// tree carries no line and column of its own — a 3.2 MB file takes 1.6 s where it took 2.9, and
// 420 MB where it took 660, with the output the same byte for byte on all 94 files and nine
// bundles from installed packages.
// It is the step AFTER the string table: with lookups still in the input it refuses and names
// recover_string_table.js (--force runs anyway). v1.8.7 found it crashing on raw obfuscator.io
// output instead (the printer of that day rejects a negative numeric literal, which constant
// folding made).
// Read by acorn, printed by astring — syntax as it is written today: `?.`, `??`, class fields and
// private names, static blocks, BigInt, `for await` (v1.9.4; until then esprima 4.0 + escodegen,
// which read up to ES2019 and refused every webpack 5 chunk runtime). A script first, an ES module
// when the text has import / export; a file that is not JavaScript as written is refused with the
// position — never half-read. Before anything is written the printed text is parsed again and must
// be the tree that was printed: a printer that dropped or mangled a node refuses instead.
// Comments are kept as written, each once — before the statement, case, block or object entry they
// stand before (a bundle's banner between a key and its function: at the top of that function); the
// comments of what a pass removes travel to what takes its place; one that stands inside an
// expression waits for the next statement. A string literal that was no directive does not become
// one by a pass moving or removing what stood before it.
// What the passes remove or put in place of something keeps what the language counts on (v1.9.7):
// a removed branch's `var`, and its functions where the code is not strict, stay declared; a table
// counts as a constant only when it is declared before anything runs; a one-line function is
// inlined only where the order of evaluation — the arguments at the call, a body that skips a
// side — cannot be noticed; `undefined` is written as the name only where the name is nobody's.
// The inliners take a top-level name for what it was declared as: any write to it stops them — one
// made by a method call such as push is not seen (a known miss).
// Each pass runs once, in the order of the list, but for two that run again while they changed
// something in the round before: proxy-inline and fold-constants — and the fold runs once more at
// the end, after the passes that put literals in place. So what the pipeline writes, it leaves
// alone: the cleaned file, cleaned again, gives the same bytes (held on every file of the
// collection since v1.10.2; until then a table's string was left beside the string it was joined
// with, and a one-line function whose body held a call of another was inlined only on a second run).
// Usage: node scripts/run_ast_pipeline.js <input.js> <output.js> [--passes p1,p2,…] [--labels <semantics.json>] [--force]
// Exit 0 written; 1 refused (string table still present), unreadable input, a pass that could not
// print its result, a printed file that does not read back as its tree, an output that cannot be
// written, a labels file that is not there or not JSON — nothing is written then; 2 usage: the
// output naming the input, an option without its value or one nobody knows, a label that is no
// name.

const fs = require('fs');
const path = require('path');
const acorn = require('acorn');
const estraverse = require('estraverse');
const astring = require('astring');

// estraverse 5.3 walks the tree of its own day: it has no word for a class's static block or a
// decorated class's accessor property, and would never enter what is inside them
estraverse.VisitorKeys.StaticBlock = ['body'];
estraverse.VisitorKeys.AccessorProperty = ['key', 'value'];

// a name JavaScript can write where a member expression stood: letters, digits, `_` and `$`, not
// starting with a digit, and none of the words the language keeps
const RESERVED_WORDS = new Set('break case catch class const continue debugger default delete do else enum export extends false finally for function if import in instanceof new null return super switch this throw true try typeof var void while with as implements interface let package private protected public static yield await'.split(' '));
function isWritableName(label) {
  return /^[$A-Z_a-z][$\w]*$/.test(label) && !RESERVED_WORDS.has(label);
}


const USAGE = 'Usage: run_ast_pipeline.js <input.js> <output.js> [--passes pass1,pass2,...] [--labels <labeled-semantics.json>] [--force]';
const { help } = require('./lib/usage');


function usage(note) {
  if (note) console.error(`run_ast_pipeline: ${note}`);
  console.error(USAGE);
  process.exit(2);
}
help(USAGE);

if (process.argv.length < 4) {
  usage();
}

const inputPath = process.argv[2];
const outputPath = process.argv[3];

// the options, one by one: each known one takes what it takes, anything else is said (until
// v1.9.7 `--passes` or `--labels` without a value, an empty pass list, a labels file that was not
// there or not JSON, and options nobody knows were all passed over in silence)
let requestedPasses = null;
let labelsPath = '';
for (let i = 4; i < process.argv.length; i += 1) {
  const arg = process.argv[i];
  if (arg === '--force' && !process.argv.includes('--force=')) continue;
  if (arg === '--passes' || arg === '--labels') {
    const value = process.argv[i + 1];
    if (!value || value.startsWith('--')) usage(`${arg} needs ${arg === '--passes' ? 'a list of passes' : 'a file'}`);
    i += 1;
    if (arg === '--passes') requestedPasses = value.split(',').map((x) => x.trim()).filter(Boolean);
    else labelsPath = value;
    continue;
  }
  usage(`unknown option ${arg}`);
}
if (process.argv.includes('--passes') && (!requestedPasses || !requestedPasses.length)) usage('--passes needs at least one pass');
// a pass named twice in --passes ran twice, and nothing said so (until v1.10.1): the list is what
// runs, each once
if (requestedPasses) {
  const twice = [...new Set(requestedPasses.filter((pass, i) => requestedPasses.indexOf(pass) !== i))];
  if (twice.length) usage(`a pass is named twice in --passes: ${twice.join(', ')} — each pass runs once, in the order of the list (proxy-inline and fold-constants repeat on their own while they change something)`);
}

// the cleaned file is not written over the file it comes from (this was not refused before
// v1.9.7: the command ran, said 0, and the input was the cleaned file from then on)
const sameFile = (a, b) => {
  try {
    const x = fs.statSync(a);
    const y = fs.statSync(b);
    return x.dev === y.dev && x.ino === y.ino;
  } catch (_err) {
    return path.resolve(a) === path.resolve(b);
  }
};
if (fs.existsSync(outputPath) && fs.existsSync(inputPath) && sameFile(inputPath, outputPath)) {
  usage('the output is the input — name another file for the cleaned one');
}

const ALL_PASSES = [
  'normalize-literals',
  'fold-constants',
  'if-prune',
  'conditional-prune',
  'sequence-split',
  'string-array-inline',
  'object-map-inline',
  'proxy-inline',
  'switch-loop-unroll',
  'computed-to-static',
  'runtime-opcode-labels',
  'empty-prune',
];

let source;
try {
  source = fs.readFileSync(inputPath, 'utf8');
} catch (err) {
  console.error(`run_ast_pipeline: cannot read ${inputPath} — ${err.message}`);
  process.exit(1);
}
// this is the step after the string table: with lookups still in the file the passes below work
// on noise. Say so, unless asked not to. (What is asked of the inspector is the two values that
// decide this — stringTableStatus — not its whole report: the search for bundles in that report is
// the larger part of its time, and nothing here reads it. v1.9.10)
if (!process.argv.includes('--force')) {
  const seen = require('./inspect_obfuscation_family.js').stringTableStatus(source);
  if (seen.table && seen.hex_dispatch_calls > 0) {
    console.error(`run_ast_pipeline: the input still carries a string table (${seen.hex_dispatch_calls} hex-indexed lookups). Recover it first:`);
    console.error('  node scripts/recover_string_table.js <input.js> --output <decoded.js>   (exit 1 there means the table is still there)');
    console.error('  to clean the file as it is, add --force');
    process.exit(1);
  }
}
if (process.argv.includes('--force')) {
  const seen = require('./inspect_obfuscation_family.js').stringTableStatus(source);
  if (seen.table && seen.hex_dispatch_calls > 0) {
    console.error('run_ast_pipeline: --force on a file that still carries its string table. The result is for reading only:');
    console.error('  beautified self-defending code does not run the way the sample does (measured: a cleaned javascript-obfuscator file with self-defending on never finishes).');
    console.error('  behaviour can only be checked on what recover_string_table.js returns.');
  }
}
// no `locations`: every node would carry its line and column, which nothing reads — astring
// prints from the tree, and the only places that name a line ask when they need it (below). On a
// 3.2 MB file those were 50 MB of the 128 MB the tree took (measured)
function read(text, sourceType) {
  const comments = [];
  let ast;
  try {
    ast = acorn.parse(text, {
      ecmaVersion: 'latest',
      sourceType,
      ranges: true,
      onComment: comments,
    });
  } catch (err) {
    throw located(err, text);
  }
  return { ast, comments };
}
// the place of a parse error as line and column: acorn puts one on the error itself only when
// every node carries its place
function located(err, text) {
  if (err && err.pos != null && !err.loc) err.loc = acorn.getLineInfo(text, err.pos);
  return err;
}
function sayWhere(err) {
  const where = err.loc ? ` (line ${err.loc.line}, column ${err.loc.column + 1})` : '';
  return `${err.message.replace(/\s*\(.*\)\s*$/, '')}${where}`;
}

// astring prints comments only where a parser puts a statement: `comments` before one at the head
// of a program, a block, a case or an object literal's entry, `trailingComments` after the last.
// Every comment of the file is placed by its position on the nearest entry below it, in the
// innermost list that holds that place. After the last entry of a block it becomes an empty
// statement of its own — astring would print it against the closing brace —; after a class body
// or a switch it goes with what follows; before an object's value it goes into a function's body
// (webpack's unminified output puts a module's banner there). A comment inside an expression has
// no place of its own: it waits for the next statement
function attachComments(program, all) {
  const lists = [];
  const placeholders = new WeakSet();
  estraverse.traverse(program, {
    enter(node) {
      if (node.type === 'SwitchStatement') {
        const entries = [];
        for (const clause of node.cases) entries.push(clause, ...clause.consequent);
        lists.push({ node, entries, tail: null });
      } else if (['Program', 'BlockStatement', 'StaticBlock', 'ClassBody', 'ObjectExpression'].includes(node.type)) {
        lists.push({ node, entries: node.type === 'ObjectExpression' ? node.properties : node.body, tail: node.type });
      }
    },
  });
  // the lists that hold a comment are found as the comments go by, each after the one before: a
  // list joins `open` when its first character has come, and leaves for good once a comment lies
  // past its last (every comment was checked against every list of the file until v1.9.10 — 0.4 s
  // of the 2.8 s a 3.2 MB file took). The program is the list of a comment before the first token,
  // and after the last
  const whole = lists.find((list) => list.node.type === 'Program');
  const coming = lists.filter((list) => list !== whole).sort((a, b) => a.node.start - b.node.start);
  let next = 0;
  let open = [];
  for (const c of all.slice().sort((x, y) => x.start - y.start)) {
    const comment = { type: c.type === 'Line' ? 'Line' : 'Block', value: c.value, start: c.start, end: c.end };
    while (next < coming.length && coming[next].node.start <= c.start) {
      open.push(coming[next]);
      next += 1;
    }
    open = open.filter((list) => list.node.end >= c.end);
    // innermost list first: the one that starts latest, and of two that start alike the shorter
    const holders = [whole, ...open].filter(Boolean)
      .sort((a, b) => (b.node.start - a.node.start) || (a.node.end - b.node.end));
    for (const list of holders) {
      if (list.node.type === 'ObjectExpression') {
        const entry = list.entries.find((property) => property.start <= c.start && c.end <= property.end);
        const body = entry && /^(FunctionExpression|ArrowFunctionExpression)$/.test(entry.value.type) ? entry.value.body : null;
        if (body && body.type === 'BlockStatement') {
          body.comments = [...(body.comments || []), comment];
          break;
        }
      }
      const next = list.entries.find((entry) => entry.start > c.end);
      if (next) {
        next.comments = [...(next.comments || []), comment];
        break;
      }
      // after the last entry
      const body = list.node.body;
      if (list.node.type !== 'ObjectExpression' && (!body || !body.length)) {
        list.node.comments = [...(list.node.comments || []), comment];
        break;
      }
      if (list.tail === 'Program' || list.tail === 'ObjectExpression') {
        list.node.trailingComments = [...(list.node.trailingComments || []), comment];
        break;
      }
      if (list.tail === 'BlockStatement' || list.tail === 'StaticBlock') {
        const last = body[body.length - 1];
        if (placeholders.has(last)) {
          last.comments.push(comment);
        } else {
          // an empty statement that is only there for the comments after it
          const holder = { type: 'EmptyStatement', comments: [comment], start: Infinity, end: Infinity };
          placeholders.add(holder);
          body.push(holder);
        }
        break;
      }
      // a class body or a switch: what follows it
    }
  }
  return program;
}

let ast;
let comments = [];
let sourceType = 'script';
try {
  ({ ast, comments } = read(source, 'script'));
} catch (errScript) {
  try {
    ({ ast, comments } = read(source, 'module'));
    sourceType = 'module';
  } catch (errModule) {
    // acorn has no tolerant mode: the file is refused as it is, with the place the parser stopped.
    // When the script reading failed on the first import and the module reading on the real
    // error further down, the second is the one to show
    const atModuleSyntax = /import|export|keyword 'await'/.test(String(errScript.message));
    const err = atModuleSyntax ? errModule : errScript;
    console.error(`run_ast_pipeline: cannot parse ${inputPath} — ${sayWhere(err)}`);
    console.error('  not JavaScript as written, or not a whole file: a part cut out of one, a page saved around a script,');
    console.error('  or text with syntax beyond what Node reads. Nothing is written.');
    if (atModuleSyntax) console.error(`  read as an ES module (import / export in it); the same place as a script: ${sayWhere(errScript)}`);
    process.exit(1);
  }
}
// `#!…` at the top is not a comment to place: the first line is written back as it was
// whether `undefined` is a name of its own in this file — a parameter, a declared variable,
// something assigned to. Then the identifier `undefined` is not the undefined value, and nothing
// that assumes it is may be folded or printed as that name (found in the 1.9.7 review:
// `function f(undefined) { return void 0 }`, cleaned, answered its argument)
const undefinedIsAName = (function () {
  let bound = false;
  estraverse.traverse(ast, {
    enter(node, parent) {
      if (node.type === 'Identifier' && node.name === 'undefined' && isBindingPosition(node, parent)) bound = true;
      if ((node.type === 'AssignmentExpression' || node.type === 'UpdateExpression')) {
        const written = new Set();
        writtenNames(node.left || node.argument, written);
        if (written.has('undefined')) bound = true;
      }
    },
  });
  return bound;
})();
const shebang = /^#![^\n]*/.exec(source);
if (shebang) comments = comments.filter((c) => !(c.type === 'Line' && c.start === 0));
ast = attachComments(ast, comments);
const activePasses = requestedPasses || ALL_PASSES;
const stats = {};
const runtimeLabels = loadRuntimeLabels(labelsPath);
if (runtimeLabels.slots.size || runtimeLabels.patterns.size) {
  console.error('run_ast_pipeline: --labels puts names where the opcode slots were: for reading.');
  console.error('  the cleaned file runs as the input did only where every name is a defined thing.');
}

function bump(name, count = 1) {
  stats[name] = (stats[name] || 0) + count;
}

// a node copied for a pass, as plain data — BigInt values and regexes included
function clone(node) {
  return structuredClone(node);
}


// the labels of --labels. A file that is not there, not JSON, without a label list — said, not
// passed over in silence; a label that is no name JavaScript can write is refused before anything
// is done with it (it used to end as a tree that did not read back, and the blame was put on the
// printer)
function loadRuntimeLabels(filePath) {
  if (!filePath) {
    return {
      slots: new Map(),
      patterns: new Map(),
      defaultCases: [],
    };
  }
  let text;
  try {
    text = fs.readFileSync(filePath, 'utf8');
  } catch (err) {
    console.error(`run_ast_pipeline: cannot read the labels file ${filePath} — ${err.message}`);
    process.exit(1);
  }
  let data;
  try {
    data = JSON.parse(text);
  } catch (err) {
    console.error(`run_ast_pipeline: the labels file ${filePath} is not JSON — ${err.message}`);
    process.exit(1);
  }
  if (!data || typeof data !== 'object' || !Array.isArray(data.label_map)) {
    console.error(`run_ast_pipeline: the labels file ${filePath} has no "label_map" list`);
    process.exit(1);
  }
  const notNames = [];
  for (const entry of data.label_map) {
    const label = entry && typeof entry.label === 'string' ? entry.label : '';
    if (label && entry.pattern && !isWritableName(label)) notNames.push(label);
  }
  if (notNames.length) usage(`a label has to be a name JavaScript can write — not one of these, in ${filePath}: ${notNames.join(', ')}`);
  const slots = new Map();
  const patterns = new Map();
  const defaultCases = [];
  for (const entry of (data.label_map || [])) {
    const pattern = String(entry.pattern || '');
    const label = String(entry.label || '');
    if (!label) continue;
    const slotMatch = /^Z\.\$\[(\d+)\]$/.exec(pattern);
    if (slotMatch) {
      const slot = Number(slotMatch[1]);
      slots.set(slot, label);
      if (/^DEFAULT_BRANCH_OPCODE_\d+_/.test(label)) {
        defaultCases.push([slot, label]);
      }
      continue;
    }
    patterns.set(pattern, label);
  }
  return { slots, patterns, defaultCases };
}

function identifier(name) {
  return { type: 'Identifier', name };
}

function hasPatternLabel(pattern) {
  return runtimeLabels.patterns.has(pattern);
}

function getPatternLabel(pattern) {
  return runtimeLabels.patterns.get(pattern);
}

function hasSlotLabel(idx) {
  return runtimeLabels.slots.has(idx);
}

function getSlotLabel(idx) {
  return runtimeLabels.slots.get(idx);
}

function getDefaultBranchSlotCases() {
  return runtimeLabels.defaultCases.slice().sort((a, b) => a[0] - b[0]);
}

function inferDefaultBranchFamily(label) {
  if (/ARRAY_(PUSH|POP)/.test(label)) return 'ARRAY_STACK_MUTATOR';
  if (/ARRAY_(CONCAT|SLICE)/.test(label)) return 'ARRAY_COPY_HELPER';
  return 'UNKNOWN_HELPER_FAMILY';
}

function literalNode(value) {
  // `undefined` the value, not the name: `void 0` where the name is somebody's variable
  if (value === undefined && undefinedIsAName) return { type: 'UnaryExpression', operator: 'void', prefix: true, argument: { type: 'Literal', value: 0, raw: '0' } };
  if (value === undefined) return identifier('undefined');
  if (Number.isNaN(value)) {
    return {
      type: 'BinaryExpression',
      operator: '/',
      left: { type: 'Literal', value: 0, raw: '0' },
      right: { type: 'Literal', value: 0, raw: '0' },
    };
  }
  if (value === Infinity) {
    return {
      type: 'BinaryExpression',
      operator: '/',
      left: { type: 'Literal', value: 1, raw: '1' },
      right: { type: 'Literal', value: 0, raw: '0' },
    };
  }
  if (typeof value === 'bigint') {
    const digits = value < 0n ? -value : value;
    const literal = { type: 'Literal', value: digits, bigint: String(digits), raw: `${digits}n` };
    return value < 0n ? { type: 'UnaryExpression', operator: '-', prefix: true, argument: literal } : literal;
  }
  if (value === -Infinity) {
    return {
      type: 'UnaryExpression',
      operator: '-',
      prefix: true,
      argument: { type: 'BinaryExpression', operator: '/', left: { type: 'Literal', value: 1, raw: '1' }, right: { type: 'Literal', value: 0, raw: '0' } },
    };
  }
  // minus zero is a number of its own (1 / -0 is -Infinity) and `String(-0)` prints "0": it stays
  // unary minus on zero, as it is in the source
  if (Object.is(value, -0)) {
    return { type: 'UnaryExpression', operator: '-', prefix: true, argument: { type: 'Literal', value: 0, raw: '0' } };
  }
  // a negative number is not a numeric literal in JavaScript: `-5` is unary minus on 5. Printing
  // a Literal whose value is negative is the one thing escodegen refused (v1.8.7), and a tree
  // that does not read back as itself is refused now
  if (typeof value === 'number' && value < 0) {
    return { type: 'UnaryExpression', operator: '-', prefix: true, argument: { type: 'Literal', value: -value, raw: String(-value) } };
  }
  return { type: 'Literal', value, raw: typeof value === 'string' ? JSON.stringify(value) : String(value) };
}

// what a pass may print in place of an expression it evaluated: a primitive. Nothing else is ever
// the result of a fold (an array or an object is a value for the collectors, not a literal)
function known(value) {
  if (value === null || (typeof value !== 'object' && typeof value !== 'function')) return { confident: true, value };
  return { confident: false };
}

function evaluate(node) {
  if (!node) return { confident: false };
  // a regex literal's node carries its pattern and flags; its value is not a thing to fold
  if (node.type === 'Literal') return node.regex ? { confident: false } : known(node.value);
  if (node.type === 'Identifier' && node.name === 'undefined' && !undefinedIsAName) return { confident: true, value: undefined };

  if (node.type === 'UnaryExpression') {
    const arg = evaluate(node.argument);
    if (!arg.confident) return { confident: false };
    // +5n and ~5n throw where they stand: left as they are
    if (typeof arg.value === 'bigint' && node.operator !== '!' && node.operator !== 'void' && node.operator !== 'typeof' && node.operator !== '-') return { confident: false };
    switch (node.operator) {
      case '!': return known(!arg.value);
      case '+': return known(+arg.value);
      case '-': return known(-arg.value);
      case '~': return known(~arg.value);
      case 'void': return { confident: true, value: undefined };
      case 'typeof': return known(typeof arg.value);
      default: return { confident: false };
    }
  }

  if (node.type === 'ArrayExpression') {
    const values = [];
    for (const el of node.elements) {
      const item = evaluate(el);
      if (!item.confident) return { confident: false };
      values.push(item.value);
    }
    return { confident: true, value: values };
  }

  if (node.type === 'ObjectExpression') {
    const out = {};
    for (const prop of node.properties) {
      if (!prop || prop.type !== 'Property' || prop.kind !== 'init') return { confident: false };
      let key;
      if (prop.key.type === 'Identifier') key = prop.key.name;
      else if (prop.key.type === 'Literal') key = String(prop.key.value);
      else return { confident: false };
      const val = evaluate(prop.value);
      if (!val.confident) return { confident: false };
      out[key] = val.value;
    }
    return { confident: true, value: out };
  }

  if (node.type === 'BinaryExpression') {
    const left = evaluate(node.left);
    const right = evaluate(node.right);
    if (!left.confident || !right.confident) return { confident: false };
    // a BigInt with a number throws where it stands (`5n + 1`), and so does `>>>` on BigInts: an
    // operation that throws is left as it is — not folded, so it still throws where it did
    if ((typeof left.value === 'bigint') !== (typeof right.value === 'bigint')) return { confident: false };
    const a = left.value;
    const b = right.value;
    let value;
    try {
      switch (node.operator) {
        case '+': value = a + b; break;
        case '-': value = a - b; break;
        case '*': value = a * b; break;
        case '/': value = a / b; break;
        case '%': value = a % b; break;
        case '<<': value = a << b; break;
        case '>>': value = a >> b; break;
        case '>>>': value = a >>> b; break;
        case '|': value = a | b; break;
        case '&': value = a & b; break;
        case '^': value = a ^ b; break;
        case '==': value = a == b; break;
        case '===': value = a === b; break;
        case '!=': value = a != b; break;
        case '!==': value = a !== b; break;
        case '<': value = a < b; break;
        case '<=': value = a <= b; break;
        case '>': value = a > b; break;
        case '>=': value = a >= b; break;
        default: return { confident: false };
      }
    } catch (_err) {
      return { confident: false };
    }
    return known(value);
  }

  if (node.type === 'LogicalExpression') {
    const left = evaluate(node.left);
    const right = evaluate(node.right);
    if (!left.confident || !right.confident) return { confident: false };
    switch (node.operator) {
      case '&&': return known(left.value && right.value);
      case '||': return known(left.value || right.value);
      case '??': return known(left.value ?? right.value);
      default: return { confident: false };
    }
  }

  if (node.type === 'ConditionalExpression') {
    const test = evaluate(node.test);
    if (!test.confident) return { confident: false };
    return evaluate(test.value ? node.consequent : node.alternate);
  }

  return { confident: false };
}

function isZSlotAccess(node) {
  return node
    && node.type === 'MemberExpression'
    && node.computed === true
    && node.object
    && node.object.type === 'MemberExpression'
    && node.object.computed === false
    && node.object.object
    && node.object.object.type === 'Identifier'
    && node.object.object.name === 'Z'
    && node.object.property
    && node.object.property.type === 'Identifier'
    && node.object.property.name === '$';
}

function isDispatchKeyAccess(node) {
  return node
    && node.type === 'MemberExpression'
    && node.computed === true
    && node.object
    && node.object.type === 'Identifier'
    && node.object.name === 'DISPATCH_KEY';
}

function isSlotContainerAccess(node) {
  return isZSlotAccess(node) || isDispatchKeyAccess(node);
}

function getSlotIndex(node) {
  if (!isSlotContainerAccess(node)) return null;
  const idx = evaluate(node.property);
  if (!idx.confident || typeof idx.value !== 'number') return null;
  return idx.value;
}

function isPatternedMember(node, objectType, propertyName) {
  return node
    && node.type === 'MemberExpression'
    && node.computed === false
    && node.object
    && node.object.type === objectType
    && node.property
    && node.property.type === 'Identifier'
    && node.property.name === propertyName;
}

function isTruthyNode(node) {
  const result = evaluate(node);
  return result.confident ? Boolean(result.value) : null;
}

// a node that a pass replaces takes its comments to what replaces it: ahead of the new node's own
// ones (they stood before the old node), the trailing ones after
function inherit(from, to) {
  if (!to || typeof to !== 'object' || to === from) return to;
  if (from.comments) to.comments = to.comments ? [...from.comments, ...to.comments] : from.comments;
  if (from.trailingComments) to.trailingComments = to.trailingComments ? [...to.trailingComments, ...from.trailingComments] : from.trailingComments;
  return to;
}

// the comments a removed node leaves, on the node that takes its place: before the place's own
// ones, in the order they had in the file
function leadWith(to, lost) {
  if (to && typeof to === 'object' && lost.length) to.comments = byPlace([...lost, ...(to.comments || [])]);
  return to;
}

// estraverse.replace, with comments carried over to whatever a visitor puts in a node's place.
// In a visitor `this.parents()` gives the ancestors of the node, the program first
function replace(tree, visitor) {
  return estraverse.replace(tree, {
    enter(node, parent) {
      return inherit(node, visitor.enter.call(this, node, parent));
    },
    fallback: visitor.fallback,
  });
}

// a copy of an expression with each bound name replaced once. estraverse.replace re-enters what
// takes a node's place: a name bound to an expression that contains that very name (`f(a)` into a
// body over `a`) was replaced again and again, and never finished — found on a real 3.2 MB bundle.
// Only nodes are copied: a regex is a value, and copied key by key it is an empty object
function substitute(node, bindings) {
  if (Array.isArray(node)) return node.map((item) => substitute(item, bindings));
  if (!node || typeof node !== 'object' || typeof node.type !== 'string') return node;
  if (node.type === 'Identifier' && Object.prototype.hasOwnProperty.call(bindings, node.name)) return clone(bindings[node.name]);
  const out = {};
  for (const key of Object.keys(node)) out[key] = substitute(node[key], bindings);
  return out;
}

// an argument that writes nothing and runs nothing when it is evaluated: a literal, or a name being
// read. (Not `-x` or `a + b`: the name may hold an object whose valueOf runs — the 1.9.7 review)
function isSimple(node) {
  return Boolean(node) && (node.type === 'Literal' || node.type === 'Identifier');
}

// a part of a function's body that holds no parameter: what the body does besides reading its
// arguments. Pure when it writes nothing and runs nothing — a literal, a name, arithmetic and
// logic over those. Anything else (a call, a member read that may be a getter, an assignment,
// `in`, `instanceof`) can depend on, or change, what an argument sees
function isPureExpression(node) {
  if (!node) return false;
  if (node.type === 'Literal' || node.type === 'Identifier') return true;
  if (node.type === 'UnaryExpression' && node.operator !== 'delete') return isPureExpression(node.argument);
  if (node.type === 'BinaryExpression' && !['in', 'instanceof'].includes(node.operator)) return isPureExpression(node.left) && isPureExpression(node.right);
  return false;
}

// whether every part of a body that holds no parameter is pure (so that a read of an argument
// put there sees what it saw at the call)
function frameIsPure(node, params) {
  if (Array.isArray(node)) return node.every((item) => frameIsPure(item, params));
  if (!node || typeof node !== 'object' || typeof node.type !== 'string') return true;
  if (node.type === 'Identifier') return true;
  if (node.type === 'PrivateIdentifier') return true;
  if (!holdsParameter(node, params)) return isPureExpression(node);
  for (const key of Object.keys(node)) {
    if (key === 'comments' || key === 'trailingComments' || key === 'loc' || key === 'range' || key === 'regex' || key === 'value' || key === 'raw') continue;
    if (!frameIsPure(node[key], params)) return false;
  }
  return true;
}
const holdsParameterCache = new WeakMap();
function holdsParameter(node, params) {
  if (Array.isArray(node)) return node.some((item) => holdsParameter(item, params));
  if (!node || typeof node !== 'object' || typeof node.type !== 'string') return false;
  if (node.type === 'Identifier') return params.includes(node.name);
  let cached = holdsParameterCache.get(node);
  if (cached === undefined) {
    cached = false;
    for (const key of Object.keys(node)) {
      if (key === 'comments' || key === 'trailingComments' || key === 'loc' || key === 'range' || key === 'regex' || key === 'value' || key === 'raw') continue;
      if (holdsParameter(node[key], params)) { cached = true; break; }
    }
    holdsParameterCache.set(node, cached);
  }
  return cached;
}

// every comment of a subtree — the `comments` and `trailingComments` of each node in it
function commentsInside(node, found = []) {
  if (Array.isArray(node)) {
    for (const item of node) commentsInside(item, found);
    return found;
  }
  if (!node || typeof node !== 'object' || typeof node.type !== 'string') return found;
  for (const key of ['comments', 'trailingComments']) for (const c of node[key] || []) found.push(c);
  for (const key of Object.keys(node)) {
    if (key === 'comments' || key === 'trailingComments') continue;
    commentsInside(node[key], found);
  }
  return found;
}
// comments by where they stand in the file (a comment without a place, one a pass made up, last)
function byPlace(list) {
  return [...list].filter(Boolean).sort((a, b) => (a.start || 0) - (b.start || 0));
}

// whether the scope a node is in runs strict: the file is an ES module or says "use strict" at its
// head, or one of the functions up from the node does
function hasUseStrict(scope) {
  const list = scope.type === 'Program' ? scope.body : scope.body && scope.body.type === 'BlockStatement' ? scope.body.body : null;
  if (!list) return false;
  for (const stmt of list) {
    if (stmt.type !== 'ExpressionStatement') return false;
    const e = stmt.expression;
    if (e.type === 'Literal' && typeof e.value === 'string' && e.value === 'use strict') return true;
    if (!(e.type === 'Literal' && typeof e.value === 'string')) return false;
  }
  return false;
}
function scopeIsStrict(ancestors) {
  for (const node of ancestors) {
    if (node.type === 'Program') {
      if (sourceType === 'module' || hasUseStrict(node)) return true;
    } else if (node.type !== 'ArrowFunctionExpression' && /Function/.test(node.type) && hasUseStrict(node)) return true;
  }
  return false;
}

// the names a piece of code declares for the function or file around it, which go on existing
// when the code is removed: `var` of every depth, and — where the code is not strict — the
// functions declared in it. (`let`, `const`, `class` and the functions of strict code are bound
// to their block and go with it.)
function hoistedNamesOf(nodes, ancestors) {
  const names = [];
  const sloppy = !scopeIsStrict(ancestors);
  const walk = (node, nested) => {
    if (Array.isArray(node)) {
      node.forEach((item) => walk(item, nested));
      return;
    }
    if (!node || typeof node !== 'object' || typeof node.type !== 'string') return;
    if (!nested) {
      if (node.type === 'VariableDeclaration' && node.kind === 'var') {
        for (const decl of node.declarations) {
          const set = new Set();
          writtenNames(decl.id, set);
          set.forEach((name) => names.push(name));
        }
      } else if (sloppy && node.type === 'FunctionDeclaration' && node.id) names.push(node.id.name);
    }
    const below = nested || /^(FunctionDeclaration|FunctionExpression|ArrowFunctionExpression|ClassDeclaration|ClassExpression)$/.test(node.type);
    for (const key of Object.keys(node)) {
      if (key === 'comments' || key === 'trailingComments') continue;
      walk(node[key], below);
    }
  };
  walk(nodes, false);
  return [...new Set(names)];
}

// an initializer that runs nothing and writes nothing when its declaration executes: a literal,
// a literal list or object, a function expression
function inertInitializer(node) {
  if (!node) return true;
  if (node.type === 'FunctionExpression' || node.type === 'ArrowFunctionExpression') return true;
  if (node.type === 'Literal') return true;
  if (node.type === 'ArrayExpression') return node.elements.every((el) => el === null || (el.type !== 'SpreadElement' && inertInitializer(el)));
  if (node.type === 'ObjectExpression') return node.properties.every((prop) => prop.type === 'Property' && !prop.computed && prop.kind === 'init' && inertInitializer(prop.key) && inertInitializer(prop.value));
  return false;
}

// whether nothing that runs stands before the statement at `index` of the program: only
// declarations without effect, string literals used as directives, empty statements and function
// declarations do. A table put in place only after them exists before any statement that could
// read it — a table declared further down is read as undefined, or not at all (the temporal dead
// zone), by what runs first, and its uses must stay as they are (the 1.9.7 review)
function declaredBeforeAnythingRuns(tree, index) {
  for (let i = 0; i < index; i += 1) {
    const stmt = tree.body[i];
    if (stmt.type === 'EmptyStatement' || stmt.type === 'FunctionDeclaration') continue;
    if (stmt.type === 'ExpressionStatement' && stmt.expression.type === 'Literal' && typeof stmt.expression.value === 'string') continue;
    if (stmt.type === 'VariableDeclaration' && stmt.declarations.every((d) => inertInitializer(d.init))) continue;
    return false;
  }
  return true;
}

// the names a scope declares directly: its parameters, the variable, function and class
// declarations at its top level (not what a block inside it declares — that is a known miss)
function namesDeclaredIn(scope) {
  const names = [];
  const fromPattern = (pattern) => {
    if (!pattern) return;
    if (pattern.type === 'Identifier') names.push(pattern.name);
    else if (pattern.type === 'RestElement') fromPattern(pattern.argument);
    else if (pattern.type === 'AssignmentPattern') fromPattern(pattern.left);
    else if (pattern.type === 'ArrayPattern') pattern.elements.forEach(fromPattern);
    else if (pattern.type === 'ObjectPattern') pattern.properties.forEach((p) => fromPattern(p.type === 'RestElement' ? p.argument : p.value));
  };
  if (/FunctionDeclaration|FunctionExpression|ArrowFunctionExpression/.test(scope.type)) scope.params.forEach(fromPattern);
  if (scope.type === 'CatchClause' && scope.param) fromPattern(scope.param);
  const body = scope.body && Array.isArray(scope.body.body) ? scope.body.body : null;
  if (body) {
    for (const stmt of body) {
      if (stmt.type === 'VariableDeclaration') stmt.declarations.forEach((d) => fromPattern(d.id));
      else if ((stmt.type === 'FunctionDeclaration' || stmt.type === 'ClassDeclaration') && stmt.id) names.push(stmt.id.name);
    }
  }
  return names;
}

// whether a name means something else where the node is: a function or a block between the node
// and the top of the file declares it in turn
function shadowed(name, ancestors) {
  for (const scope of ancestors) {
    if (scope.type === 'Program') continue;
    if (namesDeclaredIn(scope).includes(name)) return true;
  }
  return false;
}

// whether an identifier is where a name is declared rather than read: a variable, a parameter,
// a catch variable, a function or class of its own, a position in a pattern
function isBindingPosition(node, parent) {
  if (!parent) return false;
  if (parent.type === 'VariableDeclarator' && parent.id === node) return true;
  if (parent.type === 'CatchClause' && parent.param === node) return true;
  if ((parent.type === 'FunctionDeclaration' || parent.type === 'ClassDeclaration') && parent.id === node) return true;
  if (/Function/.test(parent.type) && parent.params.includes(node)) return true;
  if (parent.type === 'RestElement' || parent.type === 'AssignmentPattern') return true;
  if (parent.type === 'ArrayPattern' || parent.type === 'ObjectPattern') return true;
  return false;
}

// the name at the bottom of what is written to — `a`, in `a`, in `a.b[0] = …`, in a pattern
function writtenNames(target, names) {
  if (!target) return;
  switch (target.type) {
    case 'Identifier': names.add(target.name); return;
    case 'MemberExpression': writtenNames(target.object, names); return;
    case 'AssignmentPattern': writtenNames(target.left, names); return;
    case 'RestElement': writtenNames(target.argument, names); return;
    case 'ArrayPattern': target.elements.forEach((e) => writtenNames(e, names)); return;
    case 'ObjectPattern': target.properties.forEach((p) => writtenNames(p.type === 'RestElement' ? p.argument : p.value, names)); return;
    default: return;
  }
}

// names written to anywhere in the tree: by assignment, update or delete, through a member or a
// pattern too — a table that is not one thing from its declaration to the end of the file is
// left alone (a sample of v1.9.4's tests had `N.k = 2` followed by a read of `N.k`: inlined, the
// read said 1). A write through a method call — `table.push(…)` — is not seen: a known miss
function assignedNames(tree) {
  const names = new Set();
  estraverse.traverse(tree, {
    enter(node) {
      if (node.type === 'AssignmentExpression' || node.type === 'UpdateExpression') writtenNames(node.left || node.argument, names);
      else if (node.type === 'UnaryExpression' && node.operator === 'delete') writtenNames(node.argument, names);
      else if ((node.type === 'ForInStatement' || node.type === 'ForOfStatement') && node.left.type !== 'VariableDeclaration') writtenNames(node.left, names);
    },
  });
  return names;
}

// whether something is assigned to the node, or it is incremented: it is a place, not a value
function isWrittenAt(node, parent) {
  return Boolean(parent)
    && (parent.type === 'AssignmentExpression' || parent.type === 'UpdateExpression')
    && (parent.left === node || parent.argument === node);
}

function collectConstStringArrays(tree) {
  const assigned = assignedNames(tree);
  const arrays = new Map();
  for (let index = 0; index < tree.body.length; index += 1) {
    const stmt = tree.body[index];
    if (stmt.type !== 'VariableDeclaration') continue;
    if (!declaredBeforeAnythingRuns(tree, index)) continue;
    for (const decl of stmt.declarations) {
      if (!decl.id || decl.id.type !== 'Identifier' || !decl.init || decl.init.type !== 'ArrayExpression') continue;
      if (assigned.has(decl.id.name)) continue;
      const values = [];
      let ok = true;
      for (const el of decl.init.elements) {
        const v = evaluate(el);
        if (!v.confident || typeof v.value !== 'string') { ok = false; break; }
        values.push(v.value);
      }
      if (ok) arrays.set(decl.id.name, values);
    }
  }
  return arrays;
}

function collectConstObjectMaps(tree) {
  const assigned = assignedNames(tree);
  const maps = new Map();
  for (let index = 0; index < tree.body.length; index += 1) {
    const stmt = tree.body[index];
    if (stmt.type !== 'VariableDeclaration') continue;
    if (!declaredBeforeAnythingRuns(tree, index)) continue;
    for (const decl of stmt.declarations) {
      if (!decl.id || decl.id.type !== 'Identifier' || !decl.init || decl.init.type !== 'ObjectExpression') continue;
      if (assigned.has(decl.id.name)) continue;
      const val = evaluate(decl.init);
      if (val.confident) maps.set(decl.id.name, val.value);
    }
  }
  return maps;
}

// functions of one statement that only return an expression over their parameters — what
// obfuscators put between a call and its work. Inlined only where that cannot change what runs:
//   - the body is built of calls, members, arithmetic, names and literals: no function of its own
//     (it would see another `this`, or hide a parameter), nothing assigned, no `this`, no `arguments`
//   - no parameter is used twice, nor as the name of a property: each use would take a copy of
//     its argument (found on a real 3.2 MB bundle built with `bun build`, four such functions deep:
//     the copies exhausted the memory)
//   - the function does not call itself, directly or through another of these (the copy would
//     hold the call again, forever)
//   - and at the call: as many arguments as parameters, none spread, none shadowing. A call
//     evaluates its arguments first and the body after; inlined, each argument is evaluated where
//     its parameter is read. That is the same thing only when nothing can notice the order:
//     every argument is a literal; or — where the body does not skip a side — every argument is a
//     literal or a name and every part of the body that holds no parameter writes nothing and
//     runs nothing. (The 1.9.7 review: `f0(a, b) { return a + free + b }` called as
//     `f0(x, (free = 9))` answered 48 where the file said 54.)
function collectProxyFunctions(tree) {
  const bodyTypes = new Set(['BinaryExpression', 'LogicalExpression', 'CallExpression', 'MemberExpression', 'ChainExpression', 'Identifier', 'Literal', 'PrivateIdentifier', 'ArrayExpression', 'ObjectExpression', 'Property', 'TemplateLiteral', 'TemplateElement']);
  const assigned = assignedNames(tree);
  const found = [];
  for (const stmt of tree.body) {
    if (stmt.type !== 'FunctionDeclaration' || !stmt.id || stmt.generator || stmt.async) continue;
    if (assigned.has(stmt.id.name) || stmt.body.body.length !== 1) continue;
    const ret = stmt.body.body[0];
    if (!ret || ret.type !== 'ReturnStatement' || !ret.argument) continue;
    const expr = ret.argument;
    if (!['BinaryExpression', 'LogicalExpression', 'CallExpression', 'MemberExpression'].includes(expr.type)) continue;
    const params = stmt.params.map((p) => (p.type === 'Identifier' ? p.name : null));
    if (params.some((p) => p === null)) continue;
    const seen = { uses: new Map(), order: [], branching: false, other: false, calls: new Set() };
    estraverse.traverse(expr, {
      enter(node, parent) {
        if (!bodyTypes.has(node.type)) seen.other = true;
        // the right side of &&, ||, ?? runs only sometimes: at the call both arguments were evaluated
        if (node.type === 'LogicalExpression') seen.branching = true;
        if (node.type === 'CallExpression' && node.callee.type === 'Identifier') seen.calls.add(node.callee.name);
        if (node.type !== 'Identifier' || !params.includes(node.name)) return;
        const asName = (parent && parent.type === 'MemberExpression' && parent.property === node && !parent.computed)
          || (parent && parent.type === 'Property' && parent.key === node && !parent.computed);
        if (asName) { seen.other = true; return; }
        seen.uses.set(node.name, (seen.uses.get(node.name) || 0) + 1);
        seen.order.push(node.name);
      },
    });
    if (seen.other || params.some((p) => (seen.uses.get(p) || 0) > 1)) continue;
    found.push({
      name: stmt.id.name,
      params,
      expr,
      calls: seen.calls,
      // both sides evaluated whatever happens (`&&`, `||`, `??` skip one), and the parts of the
      // body that hold no parameter are pure: then a literal or a name may stand in for an argument
      calmArguments: !seen.branching && frameIsPure(expr, params),
    });
  }
  const names = new Set(found.map((f) => f.name));
  const byName = new Map(found.map((f) => [f.name, f]));
  // depth-first over the calls between them: whatever is on the stack when met again is in a cycle
  const cyclic = new Set();
  const done = new Set();
  const visit = (name, path) => {
    if (path.includes(name)) {
      for (const member of path.slice(path.indexOf(name))) cyclic.add(member);
      return;
    }
    if (done.has(name)) return;
    for (const callee of byName.get(name).calls) {
      if (names.has(callee)) visit(callee, [...path, name]);
    }
    done.add(name);
  };
  for (const f of found) visit(f.name, []);
  const proxies = new Map();
  for (const f of found) {
    if (!cyclic.has(f.name)) proxies.set(f.name, { params: f.params, expr: f.expr, calmArguments: f.calmArguments });
  }
  return proxies;
}

function flattenSequence(expr) {
  if (!expr || expr.type !== 'SequenceExpression') return [expr];
  const parts = [];
  for (const item of expr.expressions) {
    if (item.type === 'SequenceExpression') parts.push(...flattenSequence(item));
    else parts.push(item);
  }
  return parts;
}

// the four kinds of node that hold a list of statements — a program, a block (a function's body,
// a loop's body, a clause of try / catch / finally), a static block, a case of a switch. Everything
// else holds one statement, which nothing splits
const STATEMENT_LISTS = { Program: 'body', BlockStatement: 'body', StaticBlock: 'body', SwitchCase: 'consequent' };

// every list of statements of a tree, outer lists first; `visit` gets the node, the key of its
// list, and the scopes the list is in — the function or program whose code it is, innermost last.
// (Until v1.9.4 the passes built on this walked a program, plain blocks and the arms of an
// if / while only: inside a function — where obfuscators put their sequences and their flattened
// loops — none of them ran)
const SCOPE_NODES = new Set(['Program', 'FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression']);
function statementLists(node, visit, scopes = []) {
  if (Array.isArray(node)) {
    for (const item of node) statementLists(item, visit, scopes);
    return;
  }
  if (!node || typeof node !== 'object' || typeof node.type !== 'string') return;
  if (SCOPE_NODES.has(node.type)) scopes = [...scopes, node];
  const key = STATEMENT_LISTS[node.type];
  if (key && Array.isArray(node[key])) visit(node, key, scopes);
  for (const name of Object.keys(node)) {
    if (name === 'comments' || name === 'trailingComments') continue;
    statementLists(node[name], visit, scopes);
  }
}

// each statement of every list through `transform`; an array in place of one statement splices
function rewriteBodies(tree, transform) {
  statementLists(tree, (container, key) => {
    const list = container[key];
    const next = [];
    for (let i = 0; i < list.length; i += 1) {
      const out = transform(list[i], i, list);
      if (Array.isArray(out)) next.push(...out.filter(Boolean));
      else if (out) next.push(out);
    }
    container[key] = next;
  });
  return tree;
}

function getCaseKey(test) {
  const v = evaluate(test);
  if (v.confident) return v.value;
  return null;
}

// the last statement of a case that gives the state variable its next value with a constant
function getStateAssignment(consequent, stateName) {
  for (let i = consequent.length - 1; i >= 0; i -= 1) {
    const stmt = consequent[i];
    if (stmt.type !== 'ExpressionStatement' || stmt.expression.type !== 'AssignmentExpression') continue;
    const expr = stmt.expression;
    if (expr.left.type === 'Identifier' && expr.left.name === stateName && expr.operator === '=') {
      const val = evaluate(expr.right);
      if (val.confident) return { index: i, nextState: val.value };
    }
  }
  return null;
}

// whether statements leave their place by any other way than falling to their end: `break`,
// `continue`, a label (one of those, by another name), or a write to the state variable. With one
// of these in a case, which state comes next is not this pass's to know
function hasAnotherWayOut(nodes, stateName) {
  let found = false;
  const walk = (node) => {
    if (found || !node || typeof node !== 'object') return;
    if (Array.isArray(node)) { node.forEach(walk); return; }
    if (typeof node.type !== 'string') return;
    if (node.type === 'BreakStatement' || node.type === 'ContinueStatement' || node.type === 'LabeledStatement') { found = true; return; }
    if (node.type === 'AssignmentExpression' || node.type === 'UpdateExpression') {
      const written = new Set();
      writtenNames(node.left || node.argument, written);
      if (written.has(stateName)) { found = true; return; }
    }
    for (const name of Object.keys(node)) {
      if (name === 'comments' || name === 'trailingComments') continue;
      walk(node[name]);
    }
  };
  walk(nodes);
  return found;
}

function stripTrailingBreaks(nodes, orphans) {
  const out = nodes.slice();
  while (out.length && (out[out.length - 1].type === 'BreakStatement' || out[out.length - 1].type === 'ContinueStatement')) {
    const dropped = out.pop();
    if (orphans && dropped.comments) orphans.push(...dropped.comments);
  }
  return out;
}

// how often a name is read or written in a tree, outside the position of a property's name
function referencesTo(tree, name) {
  let count = 0;
  estraverse.traverse(tree, {
    enter(node, parent) {
      if (node.type !== 'Identifier' || node.name !== name) return;
      const asName = (parent && parent.type === 'MemberExpression' && parent.property === node && !parent.computed)
        || (parent && parent.type === 'Property' && parent.key === node && !parent.computed);
      if (!asName) count += 1;
    },
    fallback: 'iteration',
  });
  return count;
}

// the names the statements right at the top of a case of a switch declare to the switch itself
// — `let`, `const`, `class`, a function — as a block of their own would (deeper ones belong to
// their own blocks and move with those)
function namesDeclaredInCase(statements) {
  const names = [];
  for (const stmt of statements) {
    if (stmt.type === 'VariableDeclaration' && (stmt.kind === 'let' || stmt.kind === 'const')) {
      const found = new Set();
      for (const decl of stmt.declarations) writtenNames(decl.id, found);
      found.forEach((name) => names.push(name));
    } else if ((stmt.type === 'ClassDeclaration' || stmt.type === 'FunctionDeclaration') && stmt.id) {
      names.push(stmt.id.name);
    }
  }
  return names;
}

// how often a name is read or written in some statements — counted as `referencesTo` counts
function mentions(nodes, name) {
  let count = 0;
  const walk = (node, parent) => {
    if (Array.isArray(node)) {
      node.forEach((item) => walk(item, parent));
      return;
    }
    if (!node || typeof node !== 'object' || typeof node.type !== 'string') return;
    if (node.type === 'Identifier' && node.name === name) {
      const asName = (parent && parent.type === 'MemberExpression' && parent.property === node && !parent.computed)
        || (parent && parent.type === 'Property' && parent.key === node && !parent.computed);
      if (!asName) count += 1;
    }
    for (const key of Object.keys(node)) {
      if (key === 'comments' || key === 'trailingComments') continue;
      walk(node[key], node);
    }
  };
  walk(nodes, null);
  return count;
}

function unrollSwitchLoop(body, whileIndex, stateDeclIndex, stateName, initialState, scope) {
  const whileStmt = body[whileIndex];
  if (!whileStmt || whileStmt.type !== 'WhileStatement') return null;
  const test = evaluate(whileStmt.test);
  if (!test.confident || test.value !== true) return null;
  if (!whileStmt.body || whileStmt.body.type !== 'BlockStatement' || whileStmt.body.body.length !== 1) return null;
  const switchStmt = whileStmt.body.body[0];
  if (!switchStmt || switchStmt.type !== 'SwitchStatement' || switchStmt.discriminant.type !== 'Identifier' || switchStmt.discriminant.name !== stateName) return null;

  // each case with the statements it keeps: the breaks at its end and the assignment of the next
  // state are left out (their comments are gathered after, with the rest of the loop's)
  const cases = new Map();
  const nextStates = new Map();
  // the state variable may be met in three places only — its declaration, the switch, an
  // assignment at the end of a case — for it to go with the loop
  const expectedReferences = 2 + switchStmt.cases.filter((c) => getStateAssignment(stripTrailingBreaks(c.consequent, null), stateName)).length;
  if (referencesTo(scope, stateName) !== expectedReferences) return null;
  for (const c of switchStmt.cases) {
    if (!c.test) return null;
    const key = getCaseKey(c.test);
    if (key === null || cases.has(key)) return null;
    const consequent = stripTrailingBreaks(c.consequent.map(clone), null);
    const stateAssign = getStateAssignment(consequent, stateName);
    const kept = stateAssign ? consequent.filter((_, idx) => idx !== stateAssign.index) : consequent;
    if (hasAnotherWayOut(kept, stateName)) return null;
    // a `let`, `const`, `class` or function declared at the top of a case belongs to the switch:
    // one scope for every case in a run of it, a new one each run. In the unrolled code each state
    // has a scope of its own, so a name declared here must have every reader here — a reader in
    // another state saw a binding of one run or of the next
    for (const name of namesDeclaredInCase(kept)) {
      // counted in the scope the loop is in: the same name in another function is another binding
      if (mentions(kept, name) !== referencesTo(scope, name)) return null;
    }
    cases.set(key, kept);
    nextStates.set(key, stateAssign ? stateAssign.nextState : null);
  }

  // the order the loop runs its states in, from the first. A state met twice is a loop of its own:
  // the piece is not straight-line code then, and stays as it is
  const visited = new Set();
  const order = [];
  let current = initialState;
  while (cases.has(current) && visited.size <= 100) {
    if (visited.has(current)) return null;
    visited.add(current);
    order.push(current);
    const consequent = cases.get(current);
    const nextState = nextStates.get(current);
    const terminal = consequent.some((top) => top.type === 'ReturnStatement' || top.type === 'ThrowStatement');
    if (terminal || nextState === null) break;
    current = nextState;
  }
  if (!order.length) return null;
  bump('switch-loop-unroll');

  // each state's statements in a block of their own, as each case of a switch is a scope of its
  // own: what one declares is neither declared by another nor by the list the loop stood in
  // (the 1.9.7 review: unrolled flat into the function, a `let` of one case collided with one
  // declared there, and the file was refused)
  const blocks = order.map((state) => ({ type: 'BlockStatement', body: cases.get(state) }));

  // the comments of the loop that no kept statement carries — the one before the switch, those
  // between cases, those on the breaks and on the assignments of the state — stay: the ones up to
  // the end of the last statement kept go in front, the ones after it to what follows the loop
  const carried = new Set();
  for (const block of blocks) for (const c of commentsInside(block)) carried.add(c.start);
  const loose = byPlace(commentsInside(whileStmt).filter((c) => !carried.has(c.start)));
  const lastKept = Math.max(0, ...order.flatMap((state) => cases.get(state).map((top) => top.end || 0)));
  return {
    blocks,
    head: loose.filter((c) => (c.start || 0) < lastKept),
    tail: loose.filter((c) => (c.start || 0) >= lastKept),
  };
}

function applySwitchLoopUnroll(tree) {
  statementLists(tree, (container, key, scopes) => {
    // the function or the program this list is the code of
    const scope = SCOPE_NODES.has(container.type) ? container : scopes[scopes.length - 1];
    const list = container[key];
    const next = [];
    for (let i = 0; i < list.length; i += 1) {
      const stmt = list[i];
      const prev = next[next.length - 1];
      if (stmt.type === 'WhileStatement' && prev && prev.type === 'VariableDeclaration' && prev.declarations.length === 1) {
        const decl = prev.declarations[0];
        if (decl.id && decl.id.type === 'Identifier' && decl.init) {
          const initial = evaluate(decl.init);
          if (initial.confident) {
            const unrolled = unrollSwitchLoop(list, i, i - 1, decl.id.name, initial.value, scope);
            if (unrolled) {
              next.pop();
              const [first, ...rest] = unrolled.blocks;
              // the state variable and the loop hand their comments to the first block kept, the
              // loose ones of the loop with them; the ones after the end, to what follows
              leadWith(first, [...(prev.comments || []), ...(stmt.comments || []), ...unrolled.head]);
              const after = list[i + 1];
              if (unrolled.tail.length && after) after.comments = unrolled.tail.concat(after.comments || []);
              next.push(first, ...rest);
              continue;
            }
          }
        }
      }
      next.push(stmt);
    }
    container[key] = next;
  });
  return tree;
}

const passImpl = {
  'normalize-literals': () => {
    ast = replace(ast, {
      enter(node) {
        if (node.type === 'UnaryExpression') {
          const result = evaluate(node);
          if (result.confident) {
            bump('normalize-literals');
            return literalNode(result.value);
          }
        }
      },
    });
  },

  'fold-constants': () => {
    ast = replace(ast, {
      enter(node) {
        if (node.type === 'BinaryExpression' || node.type === 'LogicalExpression') {
          const result = evaluate(node);
          if (result.confident) {
            bump('fold-constants');
            return literalNode(result.value);
          }
        }
      },
    });
  },

  'if-prune': () => {
    ast = replace(ast, {
      enter(node) {
        if (node.type !== 'IfStatement') return;
        const truthy = isTruthyNode(node.test);
        if (truthy === null) return;
        // a function declaration standing bare as a branch is bound in its own way where the code
        // is not strict — taken or not: left as it is
        for (const branch of [node.consequent, node.alternate]) if (branch && branch.type === 'FunctionDeclaration') return;
        bump('if-prune');
        const gone = truthy ? (node.alternate ? [node.alternate] : []) : [node.consequent];
        const kept = truthy ? node.consequent : node.alternate;
        // every comment of the if (the if's own too) stays with what takes its place: comments
        // inside a removed branch included, in the order of the file
        const keptComments = kept ? commentsInside(kept) : [];
        const lost = byPlace(commentsInside(node).filter((c) => !keptComments.includes(c)));
        node.comments = undefined;
        node.trailingComments = undefined;
        if (kept) return leadWith(clone(kept), lost);
        // what the removed branch declared for the function or the file around it is still
        // declared there after the branch is gone (the 1.9.7 review: `if (false) { var x = 1 }`
        // turned a later read of `x` from undefined into a ReferenceError)
        const hoisted = hoistedNamesOf(gone, this.parents());
        if (!hoisted.length) return { type: 'EmptyStatement', comments: lost.length ? lost : undefined };
        return {
          type: 'BlockStatement',
          comments: lost.length ? lost : undefined,
          body: [{
            type: 'VariableDeclaration',
            kind: 'var',
            declarations: hoisted.map((name) => ({ type: 'VariableDeclarator', id: identifier(name), init: null })),
          }],
        };
      },
    });
  },

  'conditional-prune': () => {
    ast = replace(ast, {
      enter(node) {
        if (node.type !== 'ConditionalExpression') return;
        const truthy = isTruthyNode(node.test);
        if (truthy === null) return;
        bump('conditional-prune');
        return truthy ? clone(node.consequent) : clone(node.alternate);
      },
    });
  },

  'sequence-split': () => {
    ast = rewriteBodies(ast, (stmt) => {
      if (!stmt || stmt.type !== 'ExpressionStatement' || stmt.expression.type !== 'SequenceExpression') return stmt;
      const parts = flattenSequence(stmt.expression).map((expr) => ({ type: 'ExpressionStatement', expression: expr }));
      if (parts.length > 1) bump('sequence-split', parts.length - 1);
      inherit(stmt, parts[0]);
      return parts;
    });
  },

  'string-array-inline': () => {
    const arrays = collectConstStringArrays(ast);
    if (!arrays.size) return;
    ast = replace(ast, {
      enter(node, parent) {
        if (node.type !== 'MemberExpression' || node.computed !== true || node.object.type !== 'Identifier') return;
        if (!arrays.has(node.object.name) || isWrittenAt(node, parent)) return;
        if (shadowed(node.object.name, this.parents())) return;
        const idx = evaluate(node.property);
        if (!idx.confident || typeof idx.value !== 'number') return;
        const values = arrays.get(node.object.name);
        if (!Number.isInteger(idx.value) || idx.value < 0 || idx.value >= values.length) return;
        bump('string-array-inline');
        return literalNode(values[idx.value]);
      },
    });
  },

  'object-map-inline': () => {
    const maps = collectConstObjectMaps(ast);
    if (!maps.size) return;
    ast = replace(ast, {
      enter(node, parent) {
        if (node.type !== 'MemberExpression' || node.object.type !== 'Identifier') return;
        if (!maps.has(node.object.name) || isWrittenAt(node, parent)) return;
        if (shadowed(node.object.name, this.parents())) return;
        let key;
        if (!node.computed && node.property.type === 'Identifier') key = node.property.name;
        else {
          const val = evaluate(node.property);
          if (!val.confident) return;
          key = String(val.value);
        }
        const map = maps.get(node.object.name);
        if (!Object.prototype.hasOwnProperty.call(map, key)) return;
        // only a primitive is a literal to print: a list or an object is not (on a real 3.2 MB
        // bundle a member that held one was printed as `[object Object]`)
        const value = known(map[key]);
        if (!value.confident) return;
        bump('object-map-inline');
        return literalNode(value.value);
      },
    });
  },

  'proxy-inline': () => {
    const proxies = collectProxyFunctions(ast);
    if (!proxies.size) return;
    ast = replace(ast, {
      enter(node) {
        if (node.type !== 'CallExpression' || node.callee.type !== 'Identifier') return;
        const meta = proxies.get(node.callee.name);
        if (!meta) return;
        // a function ignores what it is given beyond its parameters: inlined, that evaluation
        // would be dropped on the floor. And a spread argument is no expression to put in place
        if (node.arguments.length !== meta.params.length || node.arguments.some((arg) => arg.type === 'SpreadElement')) return;
        if (shadowed(node.callee.name, this.parents())) return;
        const args = node.arguments;
        const literalsOnly = args.every((arg) => arg.type === 'Literal');
        if (!literalsOnly && !(meta.calmArguments && args.every(isSimple))) return;
        const bindings = {};
        for (let i = 0; i < meta.params.length; i += 1) bindings[meta.params[i]] = node.arguments[i];
        bump('proxy-inline');
        return substitute(meta.expr, bindings);
      },
    });
  },

  'switch-loop-unroll': () => {
    ast = applySwitchLoopUnroll(ast);
  },

  'computed-to-static': () => {
    ast = replace(ast, {
      enter(node) {
        if (node.type !== 'MemberExpression' || !node.computed || !node.property || node.property.type !== 'Literal') return;
        const value = node.property.value;
        if (typeof value !== 'string') return;
        if (!/^[$A-Z_a-z][$\w]*$/.test(value)) return;
        bump('computed-to-static');
        node.computed = false;
        node.property = identifier(value);
        return node;
      },
    });
  },

  'runtime-opcode-labels': () => {
    if (!runtimeLabels.slots.size && !runtimeLabels.patterns.size) return;
    ast = replace(ast, {
      enter(node) {
        if (node.type === 'FunctionExpression'
          && !node.id
          && node.params.length === 5
          && node.params.every((p, idx) => p.type === 'Identifier' && ['o', 'b', 'C', 'm', 'r'][idx] === p.name)
          && node.body
          && node.body.type === 'BlockStatement'
          && node.body.body.length === 1
          && node.body.body[0].type === 'ReturnStatement'
          && hasPatternLabel('function(o,b,C,m,r){return 7==o?Z.$[1][Z.$[0]](Z.$[3],b,C,m,r):2==o?Z.$[1][Z.$[0]](Z.$[o],b,C,m):Z.$[1][Z.$[0]](Z.$[o],b,C)}')) {
          bump('runtime-opcode-labels');
          node.id = identifier(getPatternLabel('function(o,b,C,m,r){return 7==o?Z.$[1][Z.$[0]](Z.$[3],b,C,m,r):2==o?Z.$[1][Z.$[0]](Z.$[o],b,C,m):Z.$[1][Z.$[0]](Z.$[o],b,C)}'));
          return node;
        }
        if (node.type === 'MemberExpression'
          && node.computed === true
          && isSlotContainerAccess(node.object)) {
          const inner = getSlotIndex(node.object);
          const outer = getSlotIndex(node.property);
          if (inner === 1 && outer === 0 && hasPatternLabel('Z.$[1][Z.$[0]]')) {
            bump('runtime-opcode-labels');
            return identifier(getPatternLabel('Z.$[1][Z.$[0]]'));
          }
        }
        if (isSlotContainerAccess(node)) {
          const idx = evaluate(node.property);
          if (idx.confident && typeof idx.value === 'number' && hasSlotLabel(idx.value)) {
            bump('runtime-opcode-labels');
            return identifier(getSlotLabel(idx.value));
          }
        }
        if (isPatternedMember(node, 'Identifier', 'bind') && node.object.name === 'Z' && hasPatternLabel('Z.bind')) {
          bump('runtime-opcode-labels');
          return identifier(getPatternLabel('Z.bind'));
        }
        if (isPatternedMember(node, 'Identifier', 'apply') && node.object.name === 'Z' && hasPatternLabel('Z.apply')) {
          bump('runtime-opcode-labels');
          return identifier(getPatternLabel('Z.apply'));
        }
        if (isPatternedMember(node, 'Identifier', 'call') && node.object.name === 'Z' && hasPatternLabel('Z.call')) {
          bump('runtime-opcode-labels');
          return identifier(getPatternLabel('Z.call'));
        }
        if (isPatternedMember(node, 'ArrayExpression', 'push') && node.object.elements.length === 0 && hasPatternLabel('[].push')) {
          bump('runtime-opcode-labels');
          return identifier(getPatternLabel('[].push'));
        }
        if (isPatternedMember(node, 'ArrayExpression', 'pop') && node.object.elements.length === 0 && hasPatternLabel('[].pop')) {
          bump('runtime-opcode-labels');
          return identifier(getPatternLabel('[].pop'));
        }
        if (isPatternedMember(node, 'ArrayExpression', 'concat') && node.object.elements.length === 0 && hasPatternLabel('[].concat')) {
          bump('runtime-opcode-labels');
          return identifier(getPatternLabel('[].concat'));
        }
        if (isPatternedMember(node, 'ArrayExpression', 'slice') && node.object.elements.length === 0 && hasPatternLabel('[].slice')) {
          bump('runtime-opcode-labels');
          return identifier(getPatternLabel('[].slice'));
        }
        if (isPatternedMember(node, 'Identifier', '$') && node.object.name === 'Z' && hasPatternLabel('Z.$="1.1"')) {
          const parent = this.parents && this.parents[this.parents.length - 1];
          if (!parent || parent.type !== 'AssignmentExpression' || parent.left !== node) {
            bump('runtime-opcode-labels');
            return identifier(getPatternLabel('Z.$="1.1"'));
          }
        }
      },
      fallback: 'iteration',
    });
  },

  'empty-prune': () => {
    ast = rewriteBodies(ast, (stmt) => {
      if (!stmt) return null;
      // an empty statement or block that carries a comment is a comment: it stays
      const silent = !(stmt.comments || []).length && !(stmt.trailingComments || []).length;
      if (stmt.type === 'EmptyStatement' && silent) { bump('empty-prune'); return null; }
      if (stmt.type === 'BlockStatement' && stmt.body.length === 0 && silent) { bump('empty-prune'); return null; }
      return stmt;
    });
  },
};

// Each pass runs once, in the order of the list — with one exception each for two passes, whose
// work can make more work for themselves (v1.10.2):
//   proxy-inline collects the functions it may inline before it starts; a one-line function whose
//   body held a call of another one-line function became inlinable only when that inner call had
//   been replaced — after the collection. It ran again only when the pipeline itself was run twice
//   (a 3.2 MB bun bundle: 12 calls of such a function were inlined on a second run, none on the first)
//   fold-constants runs before the passes that put literals in place of lookups (string-array-inline,
//   object-map-inline): a table's string put in place of a member access, then left beside the
//   string it was joined with (`"service is ready" + ": "`, terser's output of a messages table)
// So both run again while the round before changed something (eight rounds at most), and at the
// end of the list the fold runs once more where a pass of that kind was in it: the pipeline's
// output is what the pipeline leaves alone. On fourteen real files, two changed on a second run
// before this; none does now
const AGAIN_WHILE_CHANGED = { 'proxy-inline': 8, 'fold-constants': 8 };
const PUTS_LITERALS_IN_PLACE = new Set(['string-array-inline', 'object-map-inline', 'proxy-inline', 'switch-loop-unroll', 'computed-to-static']);
const runPass = (pass) => {
  for (let round = 1; ; round += 1) {
    const before = stats[pass] || 0;
    passImpl[pass]();
    if ((stats[pass] || 0) === before || round >= (AGAIN_WHILE_CHANGED[pass] || 1)) break;
  }
};
for (const pass of activePasses) {
  if (!passImpl[pass]) {
    console.error(`Unknown pass: ${pass}`);
    process.exit(2);
  }
  runPass(pass);
}
if (activePasses.includes('fold-constants') && activePasses.some((pass) => PUTS_LITERALS_IN_PLACE.has(pass))) runPass('fold-constants');
settleComments(ast);

// the last word on comments and on directives, before anything is printed:
//   - astring prints the `comments` of a block inside the block, and the list the block stands in
//     prints them in front of it: one comment in front of a block came out twice (found by
//     comparing cleaned files with their inputs comment for comment). It goes in front of the
//     block now, on an empty statement of its own
//   - a string literal at the head of a list is a directive there. When a pass brought a string
//     that was no directive into that place — `; "use strict"` without its `;`, a branch without
//     its `if` — the file would have turned strict. An empty statement is put in front of it
function settleComments(tree) {
  statementLists(tree, (container, key) => {
    const next = [];
    for (const stmt of container[key]) {
      if ((stmt.type === 'BlockStatement' || stmt.type === 'StaticBlock') && stmt.comments && stmt.comments.length) {
        next.push({ type: 'EmptyStatement', comments: stmt.comments });
        delete stmt.comments;
      }
      next.push(stmt);
    }
    for (let i = 0; i < next.length; i += 1) {
      const stmt = next[i];
      if (stmt.type !== 'ExpressionStatement') break;
      if (stmt.expression.type === 'Literal' && typeof stmt.expression.value === 'string' && stmt.directive === undefined) {
        next.splice(i, 0, { type: 'EmptyStatement' });
        break;
      }
    }
    container[key] = next;
  });
  return tree;
}

// two readings of one text compared node by node — type, labels, values, children — leaving out
// where each node stood, how a literal was spelled (the printer keeps the spelling it was given)
// and the comments (where they stand is the tests' to check). Returns where the two first differ,
// or null when they are the same tree
// `directive` is left out with the rest: a string literal is a directive by its place in a list,
// which the text of one statement cannot show
const NOT_STRUCTURE = new Set(['start', 'end', 'loc', 'range', 'raw', 'directive', 'comments', 'trailingComments']);
function structureKeys(node) {
  return Object.keys(node).filter((key) => !NOT_STRUCTURE.has(key)).sort();
}
function firstDifference(a, b, where) {
  if (Object.is(a, b)) return null;
  if (a instanceof RegExp || b instanceof RegExp) {
    return a instanceof RegExp && b instanceof RegExp && a.source === b.source && a.flags === b.flags ? null : where;
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return `${where}: ${a.length} entries against ${b.length}`;
    for (let i = 0; i < a.length; i += 1) {
      const at = firstDifference(a[i], b[i], `${where}[${i}]`);
      if (at) return at;
    }
    return null;
  }
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    const mine = structureKeys(a);
    const theirs = structureKeys(b);
    if (mine.join() !== theirs.join()) return `${where}: ${mine.join(', ')} against ${theirs.join(', ')}`;
    for (const key of mine) {
      const at = firstDifference(a[key], b[key], `${where}.${key}`);
      if (at) return at;
    }
    return null;
  }
  return `${where}: ${String(a)} against ${String(b)}`;
}
// the node a path as the message above gives it leads to (`.body[0].expression.left`: the message's
// text after the last ": " is left out)
function nodeAtPath(root, path) {
  let node = root;
  for (const match of path.matchAll(/(?:\.([A-Za-z_$][\w$]*)|\[(\d+)\])/g)) {
    node = node[match[1] !== undefined ? match[1] : Number(match[2])];
  }
  return node;
}

// the comments of a text with their places, without a tree: the tokens are stepped over and the
// comments are met on the way. (For a 3.2 MB file a tree is 400 MB; this needs next to nothing)
function commentsOf(text) {
  const list = [];
  const tokenizer = acorn.tokenizer(text, { ecmaVersion: 'latest', sourceType, onComment: list, locations: true });
  while (tokenizer.getToken().type.label !== 'eof') { /* to the end: the comments are met on the way */ }
  return list;
}

// astring prints a comment trimmed — `/*text*/` without its inner spaces, `//    x` with one —
// and re-indented line by line. The comments of the printed text are put back as they were
// written: each in turn is matched with one of the file by its text (whitespace aside), and what
// matched is written instead — a banner, a licence block, a `//# sourceMappingURL`, a JSDoc block
// stay what their author wrote. A printed comment that finds no match stays as printed
function asWritten(printed) {
  const printedComments = commentsOf(printed);
  const flat = (text) => text.replace(/\s+/g, ' ').trim();
  const matches = [];
  let cursor = 0;
  for (const c of printedComments) {
    let found = null;
    for (let j = cursor; j < comments.length; j += 1) {
      if (comments[j].type === c.type && flat(comments[j].value) === flat(c.value)) {
        found = comments[j];
        cursor = j + 1;
        break;
      }
    }
    matches.push(found);
  }
  // the text in pieces around the comments that are replaced: one pass, not a new file per comment
  const pieces = [];
  let copied = 0;
  for (let k = 0; k < printedComments.length; k += 1) {
    const mine = matches[k];
    const theirs = printedComments[k];
    if (!mine) continue;
    const written = source.slice(mine.start, mine.end);
    pieces.push(printed.slice(copied, theirs.start));
    if (theirs.type === 'Line' || !written.includes('\n')) {
      pieces.push(written);
    } else {
      // a block over several lines: the first line as written; every line after it stands as far
      // under `/*` as it did in the file
      const indent = /^[ \t]*/.exec(printed.slice(printed.lastIndexOf('\n', theirs.start - 1) + 1, theirs.start))[0];
      const own = acorn.getLineInfo(source, mine.start).column;
      pieces.push(written.split('\n').map((line, i) => {
        if (i === 0) return line;
        const lead = /^[ \t]*/.exec(line)[0].length;
        return ' '.repeat(Math.max(0, lead - own)) + line.slice(lead);
      }).join(`\n${indent}`));
    }
    copied = theirs.end;
  }
  pieces.push(printed.slice(copied));
  return { text: pieces.join('') };
}

function printTree() {
  let printed = astring.generate(ast, { indent: '  ', comments: true });
  try {
    const restored = asWritten(printed);
    printed = restored.text;
  } catch (_err) {
    // not parsable: said below, by the read-back, which refuses
  }
  return printed;
}
let output;
try {
  output = printTree();
} catch (err) {
  console.error(`run_ast_pipeline: the transformed tree could not be printed — ${err.message}`);
  process.exit(1);
}
if (shebang) output = `${shebang[0]}\n${output}`;

// read back, statement by statement. Each statement of the tree is printed on its own and read
// again — as the same kind of file — and must be the tree that was printed. A printer that cannot
// show a node, or that prints one expression as another, is caught here and refuses, before the
// file exists (found on the way here: `-Infinity` built as a literal spelled `1/0` under a minus
// printed as `-1 / 0` on a real 1.7 MB bundle). One statement at a time, because a whole file's
// tree read twice is two trees in memory: a 3.2 MB file's is 400 MB
function readBack(stmt) {
  // a statement is read on its own; an export of names needs them declared first to be read at all
  let prelude = '';
  let reads = stmt;
  if (stmt.type === 'ExportNamedDeclaration' && !stmt.source) {
    prelude = [...new Set(stmt.specifiers.map((s) => s.local.name))].map((name) => `var ${name};\n`).join('');
  } else if (stmt.type === 'ExportDefaultDeclaration' && !/Declaration$/.test(stmt.declaration.type)) {
    // `export default <expression>`: the expression, assigned — it reads the same, names unbound
    reads = stmt.declaration;
  }
  const text = reads !== stmt
    ? `var __default = ${astring.generate(reads)};`
    : prelude + astring.generate({ type: 'Program', body: [stmt] }, { indent: '  ', comments: true });
  let again;
  try {
    again = acorn.parse(text, { ecmaVersion: 'latest', sourceType, ranges: true }).body;
  } catch (err) {
    return `its text does not parse — ${sayWhere(located(err, text))}: the printer (astring) cannot show this node`;
  }
  const expected = reads !== stmt ? 1 : 1 + (prelude ? prelude.split('\n').length - 1 : 0);
  if (again.length !== expected) return `its text reads as ${again.length} statements: ${JSON.stringify(text.slice(0, 160))}`;
  const last = again[again.length - 1];
  const printed = reads !== stmt ? last.declarations[0].init : last;
  const difference = firstDifference(printed, reads, '');
  if (!difference) return null;
  const seen = nodeAtPath(last, difference.slice(0, difference.lastIndexOf(': ')));
  return `${difference.replace(/: .*/, '')}${seen && seen.type ? ` — at a ${seen.type}` : ''}: printed as ${JSON.stringify(text.slice(0, 160))}`;
}

for (let i = 0; i < ast.body.length; i += 1) {
  const stmt = ast.body[i];
  const difference = readBack(stmt);
  if (!difference) continue;
  // a statement the passes made has no place in the file
  const at = Number.isInteger(stmt.start) ? ` — the statement at line ${acorn.getLineInfo(source, stmt.start).line} of the input` : '';
  console.error(`run_ast_pipeline: the printed file does not read back as the tree that was printed — nothing is written${at}`);
  console.error(`  ${difference}`);
  console.error('  the printer or a pass changed the tree on this input: a bug in this pipeline');
  process.exit(1);
}

let finalOutput = output;
if (hasPatternLabel('Z.$[1][Z.$[0]]')) {
  const callTrampolineLabel = getPatternLabel('Z.$[1][Z.$[0]]');
  finalOutput = finalOutput.split('Z.$[1][Z.$[0]]').join(callTrampolineLabel);
  finalOutput = finalOutput.split('DISPATCH_KEY[1][DISPATCH_KEY[0]]').join(callTrampolineLabel);
}

if (finalOutput.includes('CALL_TRAMPOLINE(DISPATCH_KEY[o],')) {
  const defaultCases = getDefaultBranchSlotCases();
  const familyGroups = new Map();
  for (const [slot, label] of defaultCases) {
    const family = inferDefaultBranchFamily(label);
    if (!familyGroups.has(family)) familyGroups.set(family, []);
    familyGroups.get(family).push(slot);
  }
  const helperLines = defaultCases.length
    ? [
        'function DEFAULT_BRANCH_FAMILY(opcode) {',
        '  switch (opcode) {',
        ...Array.from(familyGroups.entries()).flatMap(([family, slots]) => slots.map((slot) => `  case ${slot}: return '${family}';`)),
        "  default: return 'UNKNOWN_HELPER_FAMILY';",
        '  }',
        '}',
        '',
        'function DEFAULT_BRANCH_RECEIVER(table, opcode) {',
        '  switch (opcode) {',
        ...defaultCases.map(([slot, label]) => `  case ${slot}: return ${label};`),
        '  default: return table[opcode];',
        '  }',
        '}',
      ]
    : [
        'function DEFAULT_BRANCH_RECEIVER(table, opcode) {',
        '  return table[opcode];',
        '}',
      ];
  finalOutput = [
    ...helperLines,
    '',
    finalOutput,
  ].join('\n');
  finalOutput = finalOutput.split('CALL_TRAMPOLINE(DISPATCH_KEY[o],').join('CALL_TRAMPOLINE(DEFAULT_BRANCH_RECEIVER(DISPATCH_KEY, o),');
}
// the file as it is written must parse as a whole, as the same kind of file: the statements were
// read back one by one; between them stand the comments — the file's own, put back as written —
// and the labels went in as text. The tree is let go of first: a whole file read twice is two
// trees in memory
ast = null;
try {
  read(finalOutput, sourceType);
} catch (err) {
  console.error(`run_ast_pipeline: the file as written does not parse — ${sayWhere(err)}; nothing is written`);
  console.error('  a bug in this pipeline, on this input');
  process.exit(1);
}

try {
  fs.writeFileSync(outputPath, finalOutput, 'utf8');
} catch (err) {
  console.error(`run_ast_pipeline: cannot write ${outputPath} — ${err.message}`);
  process.exit(1);
}
// an ES module's text in a file named .js runs as a script under Node unless a package.json above
// it says otherwise: one line, so that the cleaned file is not found broken later
if (sourceType === 'module' && !/\.mjs$/.test(outputPath)) {
  console.error(`run_ast_pipeline: ${inputPath} is an ES module (import / export in it) and so is the cleaned file;`);
  console.error(`  Node runs it as one when ${outputPath} ends in .mjs, or a package.json above it says "type": "module"`);
}
console.error(JSON.stringify({
  input: inputPath,
  output: outputPath,
  kind: sourceType,
  comments: comments.length,
  activePasses,
  labelsPath: labelsPath || null,
  stats,
}, null, 2));
