// the module esm-entry.mjs loads by a dynamic import as well as by a static one: a default export
// and two named ones
import * as fs from "node:fs";
export const other = { x: 1, y: 2 };
export function helper(n) {
  return n + 1;
}
export function fn(n) {
  return n * 2 + typeof fs.readFileSync;
}
export default fn;
