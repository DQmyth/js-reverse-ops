'use strict';
// A printer that prints one thing for another — on purpose. Preloaded before run_ast_pipeline.js
// (node -r tests/helpers/misprint-astring.js scripts/run_ast_pipeline.js …), it replaces astring's
// generate, and holds the pipeline's read-back to what it is for: a file whose text does not read
// back as the tree that was printed must be refused, nothing written. Used by
// tests/unit/run-ast-pipeline.test.js.
//   MISPRINT=eq        every ` === ` comes out as ` == `: text that parses — to another tree
//   MISPRINT=nobraces  every `{` is left out: text that does not parse
const astring = require('astring');

const mode = process.env.MISPRINT;
const generate = astring.generate;
astring.generate = (ast, options) => {
  const text = generate(ast, options);
  if (mode === 'eq') return text.replace(/ === /g, ' == ');
  if (mode === 'nobraces') return text.replace(/\{/g, '');
  return text;
};
