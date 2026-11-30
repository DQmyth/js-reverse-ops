// a small ES-module library that needs a CommonJS file. esbuild bundles it (build-dependency.js)
// into the two dep.*.cjs.js files, each of which is then the one dependency of a webpack build —
// how packages ship: built by one bundler, and wrapped by another in the application's bundle
import depValues from "./dep-values.js";
const { values, pick } = depValues;
export class Box {
  #value;
  constructor(value) {
    this.#value = value;
  }
  get value() {
    return this.#value;
  }
}
export function total(name) {
  return { ...values, name, picked: pick(name) };
}
export default Box;
