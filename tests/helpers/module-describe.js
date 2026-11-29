'use strict';
// How a value answers, written down so that two versions of a module can be compared: the file
// a bundler or the pipeline made and what it was made from. A function is called with a few small
// inputs and what it returns, or throws, is written for each; a function that can be constructed
// answers as an instance, its methods called the same way; an object by its own properties; an
// array, a Map, a Set, a typed array by what it holds. A promise that does not settle at once is
// written as that. Used by module-probe.js (what a module exports) and page-probe.js (what a
// bundle puts on the page's global object); read by tests/integration/collection-behaviour.test.js.
const CALLS = [[], [0], [1, 2], ['abc'], ['abc', 'def'], [{ a: 1, b: 'x', list: [1, 2, 3] }], [[1, 2, 3]]];
const MAX_DEPTH = 3;

const settle = (value) => (value && typeof value.then === 'function'
  ? Promise.race([Promise.resolve(value), new Promise((done) => setTimeout(() => done('(a promise left unsettled: longer than the wait)'), 250))])
  : Promise.resolve(value));

async function attempt(make) {
  try {
    return await settle(make());
  } catch (error) {
    return `throws ${error && error.constructor ? error.constructor.name : typeof error}: ${String(error && error.message !== undefined ? error.message : error).slice(0, 80)}`;
  }
}

async function describe(value, depth = 0) {
  if (value === null) return null;
  switch (typeof value) {
    case 'undefined': return 'undefined';
    case 'string':
    case 'boolean': return value;
    case 'number': return Object.is(value, -0) ? '-0' : Number.isNaN(value) ? 'NaN' : value;
    case 'bigint': return `${value}n`;
    case 'symbol': return value.toString();
    case 'function': {
      if (depth >= MAX_DEPTH) return `[function ${value.name || '(anonymous)'}]`;
      const out = { function: value.name || '(anonymous)', length: value.length, called: [] };
      for (const args of CALLS) out.called.push(await attempt(() => value(...args)));
      // as a constructor: a class answers as what it makes
      out.constructed = await attempt(async () => describe(new value(), depth + 1));
      return out;
    }
    default: break;
  }
  if (Array.isArray(value)) return depth >= MAX_DEPTH ? `[array of ${value.length}]` : Promise.all(value.slice(0, 16).map((item) => describe(item, depth + 1)));
  if (value instanceof Error) return { error: value.constructor.name, message: String(value.message).slice(0, 100) };
  if (value instanceof Date) return { date: Number.isNaN(value.getTime()) ? 'invalid' : 'a date (not written: it changes)' };
  if (value instanceof Map) return depth >= MAX_DEPTH ? `[map of ${value.size}]` : Promise.all([...value.entries()].slice(0, 16).map(async ([k, v]) => [await describe(k, depth + 2), await describe(v, depth + 1)]));
  if (value instanceof Set) return depth >= MAX_DEPTH ? `[set of ${value.size}]` : Promise.all([...value.values()].slice(0, 16).map((item) => describe(item, depth + 1)));
  if (ArrayBuffer.isView(value) || value instanceof ArrayBuffer) return { bytes: value.byteLength };
  if (typeof value === 'object') {
    if (depth >= MAX_DEPTH) return { object: `${Object.keys(value).length} keys` };
    const out = {};
    for (const key of Object.keys(value).slice(0, 40)) out[key] = await attempt(() => describe(value[key], depth + 1));
    // the methods a class gives its instances
    const proto = Object.getPrototypeOf(value);
    if (proto && proto !== Object.prototype && proto !== null) {
      for (const name of Object.getOwnPropertyNames(proto).filter((n) => n !== 'constructor').slice(0, 12)) {
        out[`#${name}`] = await attempt(() => describe(value[name], depth + 1));
      }
    }
    return out;
  }
  return String(value);
}

module.exports = { describe, settle };
