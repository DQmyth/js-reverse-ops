#!/usr/bin/env node
// Builds the esbuild fixtures of this directory that are not "another bundler around such a
// dependency" (those: build-dependency.js). The sources are the entries in src/ and, through
// them, files of this collection that other tools built: ../srct/lib.js, ../srct/entry.js,
// ../webpack-4.development.js and ../webpack-4.production.js.
// Usage: node build.js <path to an installed esbuild package>      (built with esbuild 0.27.2)
// (esbuild is not a dependency of this package: the outputs are kept here, this script rebuilds them)
const path = require('path');
const fs = require('fs');
const esbuild = require(process.argv[2] || 'esbuild');
const here = __dirname;
const jobs = [
  // plain esbuild output: CommonJS sources, a __commonJS wrapper each
  ['esbuild-plain.cjs.js', '../srct/entry.js', { format: 'cjs' }],
  // plain, minified: esbuild renames its helpers, so nothing names the bundler any more
  ['esbuild-plain.iife.min.js', '../srct/entry.js', { format: 'iife', globalName: 'Scanner', minify: true }],
  // esbuild around one webpack bundle: the bundle keeps its bootstrap, inside a __commonJS wrapper
  ['esbuild-around-one-bundle.js', 'src/wrap-one.js', { format: 'cjs' }],
  // the same written as an ES module
  ['esbuild-around-one-bundle.mjs', 'src/wrap-one-esm.js', { format: 'esm' }],
  // the same, minified: esbuild renames its helpers, so nothing names the bundler — it is known by
  // the shape of their bodies (v1.10.0; until then the inspector said unknown)
  ['esbuild-around-one-bundle.min.js', 'src/wrap-one.js', { format: 'cjs', minify: true }],
  // esbuild around two webpack bundles: not one tree's worth
  ['esbuild-around-two-bundles.js', 'src/wrap-two.js', { format: 'cjs' }],
  // ES-module sources, one module started lazily: an __esm wrapper next to the __commonJS ones —
  // and, not minified, the one writing of esbuild that differs from what `bun build` writes for
  // the same helpers (v1.10.1)
  ['esbuild-esm-lazy.cjs.js', 'src/esm-entry.mjs', { format: 'cjs' }],
  // the same, minified: the shape of __esm is in the file, and no __commonJS there is
  ['esbuild-esm-lazy.cjs.min.js', 'src/esm-entry.mjs', { format: 'cjs', minify: true }],
];
for (const [name, entry, options] of jobs) {
  esbuild.buildSync({ absWorkingDir: here, entryPoints: [path.join(here, entry)], outfile: path.join(here, name), bundle: true, platform: 'node', target: 'es2017', logLevel: 'silent', ...options });
  console.log('built', name, fs.statSync(path.join(here, name)).size, 'bytes');
}
