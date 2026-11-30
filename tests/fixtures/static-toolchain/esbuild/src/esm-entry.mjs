// an ES-module entry with a module it starts lazily — loaded by a dynamic import as well as by a
// static one, which is what makes esbuild give that module an `__esm` wrapper (esbuild/build.js:
// esbuild-esm-lazy.cjs.js and its minified form)
import { helper, other } from "./esm-lazy.mjs";
export const a = helper(other.x) + 1;
export const lazily = () => import("./esm-lazy.mjs");
export default [a, other.y, lazily().then((m) => m.default(2))];
