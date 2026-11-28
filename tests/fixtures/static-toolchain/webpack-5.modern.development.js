/******/ (() => { // webpackBootstrap
/******/ 	var __webpack_modules__ = ({

/***/ "./srcmodern/lib.js"
/*!**************************!*\
  !*** ./srcmodern/lib.js ***!
  \**************************/
(module) {

// srcmodern/lib.js: the syntax of current code — optional chaining, ??, logical assignment, class
// fields, private names, static blocks, BigInt, numeric separators, async generators, look-behind
// and named groups — around the constructs the AST pipeline folds and prunes, so that a cleaner
// has to read the new syntax AND work inside it
const FEATURES = ['es2020', 'es2021', 'es2022'];
const CONFIG = { retries: 2 * 3, name: 'mo' + 'dern' };

class Counter {
  static made = 1 + 1;
  static {
    Counter.seed = 6 * 7;
  }
  base = (0x10 + 0x10) / 2;
  #hidden =  null ?? (5 * 5);
  #doubled() { return this.#hidden * 2; }
  get hidden() { return this.#hidden; }
  static hasHidden(value) { return #hidden in value; }
  step(by = 1 + 1) { this.base += by; return this.base; }
}

function load(input) {
  const name = input?.profile?.name ?? 'anonymous';
  let attempts = 0;
  attempts ??= 1 + 2;
  let label = '';
  label ||= name.toUpperCase();
  label &&= label.slice(0, 1 + 3);
  return { name, attempts, label, tags: [...FEATURES], ...CONFIG };
}

async function* stream(items) {
  for await (const item of items) yield item * 2;
}

async function consume() {
  const out = [];
  for await (const value of stream([1 + 1, 2 + 2, 3 + 3])) out.push(value);
  return out;
}

function shape(x) {
  try {
    if (true) x.odd = x?.odd ?? false;
    return typeof x === 'object' && x !== null ? Object.keys(x).length : 0;
  } catch {
    return -1;
  }
}

const big = 10n ** 2n + 1n;
const separated = 1_000_000 + 1;
const tag = (parts, ...values) => parts.raw.join('|') + values.map((v) => `${v}`).join(',');
const reDate = /(?<year>\d{4})-(?<month>\d{2})/d;
const rePrice = /(?<=\$)\d+/;

module.exports = { FEATURES, CONFIG, Counter, load, consume, shape, big, separated, tag, reDate, rePrice };


/***/ }

/******/ 	});
/************************************************************************/
/******/ 	// The module cache
/******/ 	const __webpack_module_cache__ = {};
/******/ 	
/******/ 	// The require function
/******/ 	function __webpack_require__(moduleId) {
/******/ 		// Check if module is in cache
/******/ 		const cachedModule = __webpack_module_cache__[moduleId];
/******/ 		if (cachedModule !== undefined) {
/******/ 			return cachedModule.exports;
/******/ 		}
/******/ 		// Create a new module (and put it into the cache)
/******/ 		const module = __webpack_module_cache__[moduleId] = {
/******/ 			// no module.id needed
/******/ 			// no module.loaded needed
/******/ 			exports: {}
/******/ 		};
/******/ 	
/******/ 		// Execute the module function
/******/ 		if (!(moduleId in __webpack_modules__)) {
/******/ 			delete __webpack_module_cache__[moduleId];
/******/ 			const e = new Error("Cannot find module '" + moduleId + "'");
/******/ 			e.code = 'MODULE_NOT_FOUND';
/******/ 			throw e;
/******/ 		}
/******/ 		__webpack_modules__[moduleId](module, module.exports, __webpack_require__);
/******/ 	
/******/ 		// Return the exports of the module
/******/ 		return module.exports;
/******/ 	}
/******/ 	
/************************************************************************/
// This entry needs to be wrapped in an IIFE because it needs to be isolated against other modules in the chunk.
(() => {
/*!****************************!*\
  !*** ./srcmodern/entry.js ***!
  \****************************/
// srcmodern/entry.js: prints what every helper answers
const lib = __webpack_require__(/*! ./lib.js */ "./srcmodern/lib.js");
const counter = new lib.Counter();
counter.step(10 * 10);
(async () => {
  const out = {
    made: lib.Counter.made,
    seed: lib.Counter.seed,
    base: counter.base,
    hidden: counter.hidden,
    hasHidden: lib.Counter.hasHidden(counter),
    stepDefault: counter.step(),
    loaded: lib.load(undefined),
    partial: lib.load({}),
    consume: await lib.consume(),
    shaped: [lib.shape({ a: 1, b: 2 }), lib.shape(lib.Counter)],
    big: String(lib.big),
    bigMinus: String(20n / 3n),
    separated: lib.separated,
    tagged: lib.tag`\unicode and \u0041 ${1 + 1} ${ null ?? 'd'}`,
    reDate: lib.reDate.exec('2026-11-28').indices.groups,
    rePrice: lib.rePrice.exec('$450')[0],
    chain: [lib.CONFIG?.name?.[0 + 1], lib.NONE?.x?.y ?? 'none'],
  };
  console.log(JSON.stringify(out));
})();

})();

/******/ })()
;