'use strict';
// One card of what a browser says about itself, and — for every field of it — what a browser
// answers and how an engine's answer is told. The card is the script beside this file
// (engine-calibration-card.js): a single expression that returns a JSON text. An execution engine
// a page of script is given is held to it by scripts/verify_execution_engine.py (the engine as its
// one argument — `pyv8c`, `iv8`, `ruyijs`: each a Python package the user installs — a different
// spelling from the runner's `--engine`), which asks Node to judge. Until
// v1.11.0 the card was a probe outside the repository: the rows the toolchain table gives those
// engines could not be measured again. An environment that is no browser fails most of it —
// tests/unit/engine-calibration.test.js runs it in Node's vm to say so.
//
// What a browser answers, field by field:
//   the six globals (window, self, top, document, navigator, location) are objects, and window is
//   globalThis, self, top and parent — a hand-written environment makes window a copy, or self a
//   second object
//   document.all is undefined to typeof, falsy, and still an object ([[IsHTMLDDA]]): jsdom's is a
//   plain object, wrong on all three
//   fetch, setTimeout, atob, Object.keys, Function.prototype.toString carry own names length and
//   name only; XMLHttpRequest length, name and prototype. A function with a closure state, or a
//   hook installed on it, carries more
//   String() of those, of document.createElement and of Navigator.prototype's userAgent getter is
//   the engine's native text — `function fetch() { [native code] }` in Chromium, with a line break
//   in Firefox — and a getter is `function get userAgent()`: a function re-written in JavaScript
//   prints its source
//   no name of the global object starts with $ or __, none is a runtime's own (Deno, require,
//   process, Buffer, global, module, __dirname, __filename, setImmediate), and none of the
//   JavaScript shells' names answers to typeof
//   XMLHttpRequest: addEventListener is a function, withCredentials is on the prototype, OPENED is
//   1, the instance has no own property, it is an EventTarget, responseURL is a getter
//   eval and new Function see the page's global, not a second realm
//   navigator: plugins and mimeTypes are there, webdriver is false, the user agent is Mozilla's
//   with Chrome/, HeadlessChrome/ or Firefox/, the prototype chain is right, a language is given,
//   two cores at least
//   the global navigator is an accessor
//   new Error().stack names the function and says where
//   canvas: a 2d context and a webgl context
//   Worker, WebSocket, requestAnimationFrame, matchMedia, DOMParser, MutationObserver, indexedDB
//   Event…Navigator are functions
//   an iframe is a realm of its own, and its navigator is the same browser
//   performance.now, crypto.getRandomValues, structuredClone, setTimeout, fetch are functions;
//   localStorage an object; document.cookie a string
//   [object HTMLDocument], [object Window]
// Reported, not judged: how many own names the global object has, how long the data URL of an empty
// canvas is, and the time zone with the language.
//
// What a browser answers was taken from Chrome 158 on macOS (v1.11.0,
// tests/fixtures/engine-cards/chromium-158-macos.json) and from Firefox's own text where the two
// differ — the line break in the native text, the stack's form: Firefox itself was not run.

const fs = require('fs');
const path = require('path');

// the card, as text: what a host gives an engine to run
const CARD = fs.readFileSync(path.join(__dirname, 'engine-calibration-card.js'), 'utf8');

// the engine's native text for a function of the page: Chromium prints it on one line, Firefox
// round a line break; a getter says `get`
const nativeText = (name, getter = false) => ({
  test: (answer) => new RegExp('^function ' + (getter ? 'get ' : '') + name + '\\(\\) \\{\\s*\\[native code\\]\\s*\\}$').test(String(answer)),
  expect: 'function ' + (getter ? 'get ' : '') + name + '() { [native code] }',
});
const same = (want) => ({ test: (answer) => String(answer) === want, expect: want });
const parts = (answer) => String(answer).split(' | ').map((s) => s.trim());
const isCount = (s) => /^\d+$/.test(s);

// [field, how it is told, what a browser answers]
const EXPECT = [
  ['window', same('object,object,object,object,object,object'), 'window, self, top, document, navigator, location are objects'],
  ['windowIdentity', same('true,true,true,true'), 'window is globalThis, self, top and parent'],
  ['documentAll', same('undefined,false,0,true'), 'document.all is undefined to typeof, falsy, and still an object'],
  ['ownNames fetch', same('2:'), 'fetch: own names length and name'],
  ['ownNames setTimeout', same('2:'), 'setTimeout: own names length and name'],
  ['ownNames atob', same('2:'), 'atob: own names length and name'],
  ['ownNames Object.keys', same('2:'), 'Object.keys: own names length and name'],
  ['ownNames Function.prototype.toString', same('2:'), 'Function.prototype.toString: own names length and name'],
  ['ownNames XMLHttpRequest', same('8:P'), 'XMLHttpRequest: length, name, prototype and its six constants'],
  ['toString fetch', nativeText('fetch'), 'native text, named fetch'],
  ['toString setTimeout', nativeText('setTimeout'), 'native text, named setTimeout'],
  ['toString XMLHttpRequest', nativeText('XMLHttpRequest'), 'native text, named XMLHttpRequest'],
  ['toString document.createElement', nativeText('createElement'), 'native text, named createElement'],
  ['toString userAgent getter', nativeText('userAgent', true), 'native text of a getter: function get userAgent() { [native code] }'],
  ['helper names', same(''), 'no name of the global object starts with $ or __'],
  ['runtime names', same(''), 'no runtime name on the global object (Deno, require, process, Buffer, …)'],
  ['shell names', same(''), 'none of a JavaScript shell\'s names answers to typeof (read, os, gc, quit, load, snarf, newGlobal, process, require, Buffer, Deno, global)'],
  ['xhr', same('function,true,1,0,true,string'), 'XMLHttpRequest: addEventListener a function, withCredentials on the prototype, OPENED 1, no own property, an EventTarget, responseURL a getter'],
  ['evalThis', same('true,true,true'), 'eval and new Function see the page\'s global'],
  ['navigator', {
    test: (answer) => {
      const p = parts(answer);
      return p.length === 8 && Number(p[0]) > 0 && Number(p[1]) > 0 && p[2] === 'false' && /^Mozilla\/5\.0 \(.+?\) (?:AppleWebKit\/[\d.]+ \(KHTML, like Gecko\) (?:HeadlessChrome|Chrome|Chromium)\/[\d.]+(?: \S+)?|Gecko\/[\d.]+ Firefox\/[\d.]+)/.test(p[3]) && p[4] === 'true' && p[5] === 'true' && /^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/.test(p[6]) && isCount(p[7]) && Number(p[7]) >= 2;
    },
    expect: 'plugins > 0 | mimeTypes > 0 | false | a Mozilla user agent with Chrome/, HeadlessChrome/ or Firefox/ | true | true | a language | cores >= 2',
  }, 'navigator has plugins, mimeTypes, webdriver false, a browser\'s user agent, its prototype, a language, cores'],
  ['navigator descriptor', same('["undefined",true,null]'), 'the global navigator is an accessor (no value, configurable, no writable)'],
  ['stack', { test: (answer) => { const lines = String(answer).split('\n'); const head = lines.slice(0, 2).join('\n'); return lines.length >= 2 && /named/.test(head) && /[@]|\bat /.test(head); }, expect: 'two lines or more; the first two name the function and say where it was' }, 'new Error().stack names the function and says where'],
  ['canvas', { test: (answer) => { const c = String(answer).split(','); return c[0] === 'object' && c[2] === 'object'; }, expect: 'object,<length>,object' }, 'a 2d context and a webgl context'],
  ['worker websocket', same('function,function,function,function,function,function,object'), 'Worker, WebSocket, requestAnimationFrame, matchMedia, DOMParser, MutationObserver, indexedDB'],
  ['iframe realm', { test: (answer) => { const p = parts(answer); return p.length === 5 && p.slice(0, 3).join() === 'true,true,true' && p[3] === '{"a":1}' && /^Mozilla\/5\.0/.test(p[4]); }, expect: 'true | true | true | {"a":1} | Mozilla/5.0…' }, 'an iframe is a realm of its own, with the same browser'],
  ['misc', same('function,function,function,function,function,object,string'), 'performance.now, crypto.getRandomValues, structuredClone, setTimeout, fetch are functions; localStorage an object; document.cookie a string'],
  ['prototypes', same('function,function,function,function,function,function,function,function'), 'Event, EventTarget, Node, HTMLElement, Document, Window, HTMLCanvasElement, Navigator'],
  ['documentToString', { test: (answer) => /^\[object HTMLDocument\] \[object HTMLDocument\]/.test(String(answer)), expect: '[object HTMLDocument] [object HTMLDocument]' }, 'the document says [object HTMLDocument]'],
  ['windowToString', same('[object Window]'), 'the window says [object Window]'],
];
const REPORTED = {
  'globalThisKeysCount': 'own names of the global object (Chrome 158: 1,242; ruyijs 0.4.5, which embeds Firefox\'s engine, 996 — Firefox itself was not run)',
  'canvasDataURLLength': 'characters in the data URL of an empty canvas, 300 by 150 (Chrome 158 on macOS: 2,118; not comparable across engines: the PNG encoder differs)',
  'locale': 'time zone / language (a profile should agree with where it says it is)',
};

// judge(card) → [{ key, answer, verdict: 'pass' | 'fail' | 'report', expect }] — the card's fields
// a browser answers as ordered above, then the reported ones. A card without a field fails it
function judge(card) {
  const answer = typeof card === 'string' ? JSON.parse(card) : card;
  const rows = EXPECT.map(([key, rule, expect]) => ({ key, answer: answer[key] === undefined ? '(not asked)' : answer[key], verdict: answer[key] !== undefined && rule.test(answer[key]) ? 'pass' : 'fail', expect }));
  const canvas = String(answer.canvas || '').split(',');
  rows.push({ key: 'globalThisKeysCount', answer: answer.globalThisKeysCount, verdict: 'report', expect: REPORTED.globalThisKeysCount });
  rows.push({ key: 'canvasDataURLLength', answer: canvas.length === 3 ? canvas[1] : answer.canvas, verdict: 'report', expect: REPORTED.canvasDataURLLength });
  rows.push({ key: 'locale', answer: answer.locale, verdict: 'report', expect: REPORTED.locale });
  return rows;
}

module.exports = { CARD, EXPECT, REPORTED, judge };
