// webpack's entry for webpack-5.esbuild-dependency.*.js: it requires the dependency by a relative
// path and prints what it makes of it — the unminified dependency, so that the file loads like
// every source here. The production build takes the other file in its place (build-dependency.js
// swaps the request for dep.min.cjs.js)
const dep = require('../dep.plain.cjs.js');
console.log(dep.total('one').picked, new dep.default(3).value, Object.keys(dep).sort().join(','));
