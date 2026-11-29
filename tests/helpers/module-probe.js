'use strict';
// What a module exports, and what each export answers — printed as one JSON object, so that the
// file the pipeline cleaned can be held to the file it came from. A library prints nothing when it
// runs: this is how it is heard.
// Usage: node tests/helpers/module-probe.js <file>      CommonJS through require(), an ES module through import()
const path = require('path');
const { pathToFileURL } = require('url');
const { describe } = require('./module-describe');

const file = process.argv[2];
if (!file) {
  console.error('Usage: module-probe.js <file>');
  process.exit(2);
}

(async () => {
  const full = path.resolve(file);
  let loaded;
  try {
    loaded = require(full);
  } catch (error) {
    if (!error || error.code !== 'ERR_REQUIRE_ESM') throw error;
    const namespace = await import(pathToFileURL(full).href);
    loaded = Object.fromEntries(Object.keys(namespace).sort().map((key) => [key, namespace[key]]));
  }
  const out = {};
  for (const key of Object.keys(loaded).sort()) out[key] = await describe(loaded[key], 0);
  process.stdout.write(`${JSON.stringify(out)}\n`);
})().catch((error) => {
  process.stdout.write(`${JSON.stringify({ 'not loaded': `throws ${error.constructor.name}: ${String(error.message).slice(0, 120)}` })}\n`);
});
