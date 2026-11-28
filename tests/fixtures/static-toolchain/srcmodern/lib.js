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
  #hidden = null ?? (5 * 5);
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
    if (1 + 1 === 2) x.odd = x?.odd ?? false;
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
