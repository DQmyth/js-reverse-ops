#!/usr/bin/env node
// AST 清洗管线 — clean up an ALREADY DECODED script: fold constants, prune dead branches, split
// sequences, inline string arrays / object maps / proxies, unroll switch loops, turn computed
// members static, and label VM opcodes (--labels). For reading code; every pass keeps behaviour —
// the test runs each cleaned file next to its input (tests/unit/run-ast-pipeline.test.js).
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
// Comments are kept as written — before the statement, case, block or object entry they stand
// before (a bundle's banner between a key and its function: at the top of that function); the
// comments of a statement a pass removes travel to what comes next; one that stands inside an
// expression waits for the next statement. The inliners (string arrays, object maps, one-line
// functions) take a top-level name for what it was declared as: any write to it stops them — one
// made by a method call such as push is not seen (a known miss).
// Usage: node scripts/run_ast_pipeline.js <input.js> <output.js> [--passes p1,p2,…] [--labels <semantics.json>] [--force]
// Exit 0 written; 1 refused (string table still present), unreadable input, a pass that could not
// print its result, a printed file that does not read back as its tree, an output that cannot be
// written — nothing is written then; 2 usage.

const fs = require('fs');
const acorn = require('acorn');
const estraverse = require('estraverse');
const astring = require('astring');

// estraverse 5.3 walks the tree of its own day: it has no word for a class's static block or a
// decorated class's accessor property, and would never enter what is inside them
estraverse.VisitorKeys.StaticBlock = ['body'];
estraverse.VisitorKeys.AccessorProperty = ['key', 'value'];

function usage() {
  console.error('Usage: run_ast_pipeline.js <input.js> <output.js> [--passes pass1,pass2,...] [--labels <labeled-semantics.json>] [--force]');
  process.exit(2);
}

if (process.argv.length < 4) {
  usage();
}

const inputPath = process.argv[2];
const outputPath = process.argv[3];
const passesArgIndex = process.argv.indexOf('--passes');
const labelsArgIndex = process.argv.indexOf('--labels');
const requestedPasses = passesArgIndex !== -1 && process.argv[passesArgIndex + 1]
  ? process.argv[passesArgIndex + 1].split(',').map((x) => x.trim()).filter(Boolean)
  : null;
const labelsPath = labelsArgIndex !== -1 && process.argv[labelsArgIndex + 1]
  ? process.argv[labelsArgIndex + 1]
  : '';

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
// on noise. Say so, unless asked not to.
if (!process.argv.includes('--force')) {
  const seen = require('./inspect_obfuscation_family.js').inspect(source);
  if (seen.details.string_table && seen.signals.hex_dispatch_calls > 0) {
    console.error(`run_ast_pipeline: the input still carries a string table (${seen.signals.hex_dispatch_calls} hex-indexed lookups). Recover it first:`);
    console.error('  node scripts/recover_string_table.js <input.js> --output <decoded.js>   (exit 1 there means the table is still there)');
    console.error('  to clean the file as it is, add --force');
    process.exit(1);
  }
}
if (process.argv.includes('--force')) {
  const seen = require('./inspect_obfuscation_family.js').inspect(source);
  if (seen.details.string_table && seen.signals.hex_dispatch_calls > 0) {
    console.error('run_ast_pipeline: --force on a file that still carries its string table. The result is for reading only:');
    console.error('  beautified self-defending code does not run the way the sample does (measured: a cleaned javascript-obfuscator file with self-defending on never finishes).');
    console.error('  behaviour can only be checked on what recover_string_table.js returns.');
  }
}
function read(text, sourceType) {
  const comments = [];
  const ast = acorn.parse(text, {
    ecmaVersion: 'latest',
    sourceType,
    ranges: true,
    locations: true,
    onComment: comments,
  });
  return { ast, comments };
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
  for (const c of all) {
    const comment = { type: c.type === 'Line' ? 'Line' : 'Block', value: c.value };
    // innermost list first: the one that starts latest, and of two that start alike the shorter.
    // The program holds a comment before its first token too
    const holders = lists
      .filter((list) => list.node.type === 'Program' || (list.node.start <= c.start && c.end <= list.node.end))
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

function loadRuntimeLabels(filePath) {
  if (!filePath || !fs.existsSync(filePath)) {
    return {
      slots: new Map(),
      patterns: new Map(),
      defaultCases: [],
    };
  }
  let data;
  try {
    data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (_err) {
    return {
      slots: new Map(),
      patterns: new Map(),
      defaultCases: [],
    };
  }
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
  if (node.type === 'Identifier' && node.name === 'undefined') return { confident: true, value: undefined };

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

// an expression that can be evaluated twice, or later, or not at all, without anyone noticing: a
// name or a literal, optionally behind unary or binary arithmetic on those
function isSimple(node) {
  if (!node) return false;
  if (node.type === 'Literal' || node.type === 'Identifier') return true;
  if (node.type === 'UnaryExpression' && node.operator !== 'delete') return isSimple(node.argument);
  if (node.type === 'BinaryExpression' && !['in', 'instanceof'].includes(node.operator)) return isSimple(node.left) && isSimple(node.right);
  return false;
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
  for (const stmt of tree.body) {
    if (stmt.type !== 'VariableDeclaration') continue;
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
  for (const stmt of tree.body) {
    if (stmt.type !== 'VariableDeclaration') continue;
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
//     its argument (found on a real 3.2 MB esbuild bundle, four such functions deep: the copies
//     exhausted the memory)
//   - the function does not call itself, directly or through another of these (the copy would
//     hold the call again, forever)
//   - and at the call: as many arguments as parameters, none spread, none shadowing; where the
//     parameters are not used in the order they are declared — or the body branches on one —
//     only arguments that are names or literals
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
    const order = [...new Set(seen.order)];
    found.push({
      name: stmt.id.name,
      params,
      expr,
      calls: seen.calls,
      // left to right as declared, and nothing skipped: any argument may stand in
      anyArguments: !seen.branching && order.join() === params.join(),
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
    if (!cyclic.has(f.name)) proxies.set(f.name, { params: f.params, expr: f.expr, anyArguments: f.anyArguments });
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

// every list of statements of a tree, outer lists first; `visit` gets the node and the key of its
// list. (Until v1.9.4 the passes built on this walked a program, plain blocks and the arms of an
// if / while only: inside a function — where obfuscators put their sequences and their flattened
// loops — none of them ran)
function statementLists(node, visit) {
  if (Array.isArray(node)) {
    for (const item of node) statementLists(item, visit);
    return;
  }
  if (!node || typeof node !== 'object' || typeof node.type !== 'string') return;
  const key = STATEMENT_LISTS[node.type];
  if (key && Array.isArray(node[key])) visit(node, key);
  for (const name of Object.keys(node)) {
    if (name === 'comments' || name === 'trailingComments') continue;
    statementLists(node[name], visit);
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

function unrollSwitchLoop(body, whileIndex, stateDeclIndex, stateName, initialState, tree) {
  const whileStmt = body[whileIndex];
  if (!whileStmt || whileStmt.type !== 'WhileStatement') return null;
  const test = evaluate(whileStmt.test);
  if (!test.confident || test.value !== true) return null;
  if (!whileStmt.body || whileStmt.body.type !== 'BlockStatement' || whileStmt.body.body.length !== 1) return null;
  const switchStmt = whileStmt.body.body[0];
  if (!switchStmt || switchStmt.type !== 'SwitchStatement' || switchStmt.discriminant.type !== 'Identifier' || switchStmt.discriminant.name !== stateName) return null;

  // each case with the statements it keeps: the breaks at its end and the assignment of the next
  // state are left out — their comments travel in `leftOut`, to the next statement kept
  const cases = new Map();
  const nextStates = new Map();
  const leftOut = new Map();
  // the state variable may be met in three places only — its declaration, the switch, an
  // assignment at the end of a case — for it to go with the loop
  const expectedReferences = 2 + switchStmt.cases.filter((c) => getStateAssignment(stripTrailingBreaks(c.consequent, null), stateName)).length;
  if (referencesTo(tree, stateName) !== expectedReferences) return null;
  for (const c of switchStmt.cases) {
    if (!c.test) return null;
    const key = getCaseKey(c.test);
    if (key === null || cases.has(key)) return null;
    const breaks = [];
    const consequent = stripTrailingBreaks(c.consequent.map(clone), breaks);
    const stateAssign = getStateAssignment(consequent, stateName);
    const kept = stateAssign ? consequent.filter((_, idx) => idx !== stateAssign.index) : consequent;
    if (hasAnotherWayOut(kept, stateName)) return null;
    cases.set(key, kept);
    nextStates.set(key, stateAssign ? stateAssign.nextState : null);
    leftOut.set(key, stateAssign ? breaks.concat(consequent[stateAssign.index].comments || []) : breaks);
  }

  // the states in the order the loop runs them from the first. A state met twice is a loop of its
  // own: the piece is not straight-line code then, and stays as it is
  const visited = new Set();
  const states = [];
  let current = initialState;
  while (cases.has(current) && visited.size <= 100) {
    if (visited.has(current)) return null;
    visited.add(current);
    states.push(current);
    const consequent = cases.get(current);
    const nextState = nextStates.get(current);
    const terminal = consequent.some((stmt) => stmt.type === 'ReturnStatement' || stmt.type === 'ThrowStatement');
    if (terminal || nextState === null) break;
    current = nextState;
  }

  const orphans = [];
  const out = [];
  for (const state of states) {
    for (const stmt of cases.get(state)) {
      if (orphans.length) {
        stmt.comments = orphans.concat(stmt.comments || []);
        orphans.length = 0;
      }
      out.push(stmt);
    }
    orphans.push(...leftOut.get(state));
  }
  if (!out.length) return null;
  bump('switch-loop-unroll');
  // the comments still waiting at the end: for the statement that follows the loop
  out.orphans = orphans;
  return out;
}

function applySwitchLoopUnroll(tree) {
  statementLists(tree, (container, key) => {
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
            const unrolled = unrollSwitchLoop(list, i, i - 1, decl.id.name, initial.value, tree);
            if (unrolled) {
              next.pop();
              // the state variable and the loop hand their comments to the first statement
              // kept; the ones still waiting, to what follows the loop
              inherit(stmt, inherit(prev, unrolled[0]));
              const after = list[i + 1];
              if (unrolled.orphans.length && after) after.comments = unrolled.orphans.concat(after.comments || []);
              next.push(...unrolled);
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
        bump('if-prune');
        if (truthy) return clone(node.consequent);
        if (node.alternate) return clone(node.alternate);
        return { type: 'EmptyStatement' };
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
        if (!meta.anyArguments && !node.arguments.every(isSimple)) return;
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
      if (stmt.type === 'EmptyStatement' && !stmt.comments) { bump('empty-prune'); return null; }
      if (stmt.type === 'BlockStatement' && stmt.body.length === 0 && !stmt.comments && !stmt.trailingComments) { bump('empty-prune'); return null; }
      return stmt;
    });
  },
};

for (const pass of activePasses) {
  if (!passImpl[pass]) {
    console.error(`Unknown pass: ${pass}`);
    process.exit(2);
  }
  passImpl[pass]();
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
      const own = mine.loc.start.column;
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
    return `its text does not parse — ${sayWhere(err)}: the printer (astring) cannot show this node`;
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
  const at = stmt.loc ? ` — the statement at line ${stmt.loc.start.line} of the input` : '';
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
