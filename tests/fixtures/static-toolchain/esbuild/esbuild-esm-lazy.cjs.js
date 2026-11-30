var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __esm = (fn2, res) => function __init() {
  return fn2 && (res = (0, fn2[__getOwnPropNames(fn2)[0]])(fn2 = 0)), res;
};
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/esm-lazy.mjs
var esm_lazy_exports = {};
__export(esm_lazy_exports, {
  default: () => esm_lazy_default,
  fn: () => fn,
  helper: () => helper,
  other: () => other
});
function helper(n) {
  return n + 1;
}
function fn(n) {
  return n * 2 + typeof fs.readFileSync;
}
var fs, other, esm_lazy_default;
var init_esm_lazy = __esm({
  "src/esm-lazy.mjs"() {
    fs = __toESM(require("node:fs"), 1);
    other = { x: 1, y: 2 };
    esm_lazy_default = fn;
  }
});

// src/esm-entry.mjs
var esm_entry_exports = {};
__export(esm_entry_exports, {
  a: () => a,
  default: () => esm_entry_default,
  lazily: () => lazily
});
module.exports = __toCommonJS(esm_entry_exports);
init_esm_lazy();
var a = helper(other.x) + 1;
var lazily = () => Promise.resolve().then(() => (init_esm_lazy(), esm_lazy_exports));
var esm_entry_default = [a, other.y, lazily().then((m) => m.default(2))];
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  a,
  lazily
});
