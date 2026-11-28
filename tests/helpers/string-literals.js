'use strict';
// Every string literal in a JavaScript source, as its value — read from the AST so that quote
// style, escapes and object keys do not matter. Shared by the string-table tests to assert
// "nothing lost, nothing invented" against the unobfuscated source a sample was built from.
// Read with acorn (v1.9.4; esprima 4.0 before, which read syntax up to ES2019): as a script, or as
// an ES module when the text has import / export.
const acorn = require('acorn');
const estraverse = require('estraverse');

// estraverse 5.3 walks the tree of its own day: it has no word for a class's static block or a
// decorated class's accessor property, and would not enter what is inside them
estraverse.VisitorKeys.StaticBlock = ['body'];
estraverse.VisitorKeys.AccessorProperty = ['key', 'value'];

function parse(code) {
  try {
    return acorn.parse(code, { ecmaVersion: 'latest', sourceType: 'script' });
  } catch (_errScript) {
    return acorn.parse(code, { ecmaVersion: 'latest', sourceType: 'module' });
  }
}

function stringLiterals(code) {
  const found = [];
  estraverse.traverse(parse(code), {
    enter(node) {
      if (node.type === 'Literal' && typeof node.value === 'string') found.push(node.value);
    },
  });
  return found.sort();
}

module.exports = { stringLiterals };
