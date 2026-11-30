#!/usr/bin/env node
// Builds "a webpack bundle whose one module is a dependency that esbuild built" in two steps, so
// that a bundler's helpers standing INSIDE another bundler's bundle are in the collection:
//   1. esbuild bundles src/dep.mjs (with src/dep-values.js) to dep.plain.cjs.js and dep.min.cjs.js
//   2. webpack 5 builds src/entry-imports-dep.js around each of them:
//      webpack-5.esbuild-dependency.development.js, webpack-5.esbuild-dependency.production.js
// The inspector has to say webpack-bundle of both, and not read the dependency's helpers as the
// bundler of the file (it did until v1.10.1: by their names since v1.9.3, by their shape since
// v1.10.0).
// Usage: node build-dependency.js <path to an installed esbuild package> <path to an installed webpack 5>
//      (built with esbuild 0.27.2 and webpack 5.113.0; neither is a dependency of this package)
const fs = require('fs');
const path = require('path');
const esbuild = require(process.argv[2] || 'esbuild');
const webpack = require(process.argv[3] || 'webpack');

const here = __dirname;
for (const [name, options] of [['dep.plain.cjs.js', {}], ['dep.min.cjs.js', { minify: true }]]) {
  esbuild.buildSync({ absWorkingDir: here, entryPoints: [path.join(here, 'src', 'dep.mjs')], outfile: path.join(here, name), bundle: true, platform: 'node', format: 'cjs', target: 'es2017', logLevel: 'silent', ...options });
  console.log('built', name, fs.statSync(path.join(here, name)).size, 'bytes');
}
const run = (name, mode, minified) => new Promise((resolve, reject) => {
  webpack({
    mode, devtool: false, target: 'web',
    entry: path.join(here, 'src', 'entry-imports-dep.js'),
    output: { path: here, filename: name },
    // the entry's one request — ../dep.plain.cjs.js — is swapped for the minified dependency there
    plugins: minified ? [new webpack.NormalModuleReplacementPlugin(/dep\.plain\.cjs\.js$/, path.join(here, 'dep.min.cjs.js'))] : [],
  }, (err, stats) => {
    if (err) return reject(err);
    if (stats.hasErrors()) return reject(new Error(stats.toString({ all: false, errors: true })));
    console.log('built', name, fs.statSync(path.join(here, name)).size, 'bytes');
    resolve();
  });
});
run('webpack-5.esbuild-dependency.development.js', 'development', false)
  .then(() => run('webpack-5.esbuild-dependency.production.js', 'production', true))
  .catch((err) => { console.error(err); process.exit(1); });
