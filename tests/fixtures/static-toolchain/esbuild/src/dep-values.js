// a CommonJS module, required by dep.js: bundled by esbuild, it stands in a __commonJS wrapper
const values = { one: 1, two: 2 };
function pick(name) {
  return values[name] || 0;
}
module.exports = { values, pick };
