'use strict';
// A bundle on the page and what it put there. Runs after the page shim is preloaded
// (tests/helpers/page-shim.js stands in for the page: `self`, `window`, a `document` whose
// appendChild "loads" a script out of PAGE_DIR), runs the files given, one after the other, and
// then writes one JSON object: everything the run added to the global object with what each thing
// answers (module-describe.js), the files it asked for by script tag (`loaded`), and what failed.
// A library bundle prints nothing; it puts itself on `window`: this is how it is heard.
// Usage: PAGE_DIR=<dir> node --require tests/helpers/page-shim.js tests/helpers/page-probe.js <file> [<file>…]
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { describe } = require('./module-describe');

const files = process.argv.slice(2);
if (!files.length) {
  console.error('Usage: page-probe.js <file> [<file>…]   (with tests/helpers/page-shim.js preloaded and PAGE_DIR set)');
  process.exit(2);
}
const before = new Set(Reflect.ownKeys(globalThis));
// the script tags of the run: which files the bundle asked for
const loaded = [];
const head = globalThis.document && globalThis.document.head;
if (head && typeof head.appendChild === 'function') {
  const appendChild = head.appendChild;
  head.appendChild = function asked(script) {
    loaded.push(path.basename(String(script.src)));
    return appendChild.call(this, script);
  };
}
const out = { failures: {}, loaded };
for (const file of files) {
  const full = path.resolve(file);
  // the script the page is running right now, for a runtime that reads its own URL
  globalThis.document.currentScript = { tagName: 'SCRIPT', src: `file://${full}` };
  try {
    vm.runInThisContext(fs.readFileSync(full, 'utf8'), { filename: full });
  } catch (error) {
    out.failures[path.basename(full)] = `${error.constructor.name}: ${String(error.message).slice(0, 120)}`;
  }
}
// a file the runtime asked for by a script tag runs on a later turn
setTimeout(async () => {
  for (const key of Reflect.ownKeys(globalThis)) {
    if (before.has(key) || typeof key === 'symbol') continue;
    try {
      out[String(key)] = await describe(globalThis[key], 0);
    } catch (error) {
      out[String(key)] = `not described: ${error.constructor.name}: ${String(error.message).slice(0, 80)}`;
    }
  }
  process.stdout.write(`${JSON.stringify(out)}\n`);
  process.exit(Object.keys(out.failures).length ? 1 : 0);
}, 100);
