# Environment-Rebuild Recipe Cards

Verbatim-execution recipes for making browser-only JS run correctly inside a
Node sandbox (vm or jsdom). Each card: **symptom → recipe → why it works**.
All recipes are verified against practice-set topics 22-29 and 24.
Generic decision framework: [../public/playbooks/env-gated-crypto-differential.md](../public/playbooks/env-gated-crypto-differential.md).

Rule zero: **prefer running the target's own code verbatim over hand-porting
the algorithm.** Hand transcription loses env-gated branches; verbatim
execution plus the recipes below lets the code pick its own constants.
Calibrate with an in-process oracle (a register dump, a known vector) before
trusting server 200/403.

## Card 1 — Native-masked global classes

Symptom: probes like `String(Document) === "function Document() { [native code] }"`
or `typeof X === "function"` select wrong branches.

Recipe:

```js
function nativeFn(name) {
  const f = { [name]: function () {} }[name];
  f.toString = function () { return 'function ' + name + '() { [native code] }'; };
  return f;
}
sandbox.Document = nativeFn('Document'); // repeat per probed class
```

Why: obfuscators gate constants on native-shape checks; class transpilers and
jsdom leak class source through `String()`.

## Card 2 — Class-tag probes (`Object.prototype.toString`)

Symptom: `Object.prototype.toString.call(document) === "[object HTMLDocument]"`
fails.

Recipe: `const document = { [Symbol.toStringTag]: 'HTMLDocument', ... }`
(same for `navigator` → `'Navigator'`).

Why: `Object.prototype.toString` reads `Symbol.toStringTag` first; one line
satisfies the probe exactly.

## Card 3 — Never pass host `eval` / `Function` / builtins into vm.createContext

Symptom: `ReferenceError: document is not defined` raised from `eval` frames,
or every environment probe fails although all stubs exist.

Recipe: sandbox contains **only BOM/DOM stubs** (`document`, `navigator`,
`location`, timers, `$`, XHR, storage). Do not pass `eval`, `Function`,
`Object`, `Array`, `Math`, `JSON`, `Promise`, ... — the vm context already
has its own ECMAScript builtins.

Why: a host `eval` keeps its scope chain bound to the **host global**, so
indirect-eval payloads resolve free variables against the wrong global. Host
builtins also betray configurability/identity probes.

## Card 4 — Real timers, not synchronous stubs

Symptom: first token computes correctly but every later call emits an empty
or divergent token; no exception, no global change.

Recipe:

```js
setTimeout: (fn, ms) => setTimeout(() => { try { fn(); } catch (e) {} }, ms),
setInterval: (fn, ms) => setInterval(() => { try { fn(); } catch (e) {} }, ms),
```

plus `process.on('uncaughtException'/'unhandledRejection', () => {})`, then
**wait a few seconds after boot before using the signer**.

Why: shells sample fingerprints (Error-constructor messages, URI-malformed
probes) inside timer callbacks; synchronous or no-op timers mean the
self-check never runs and later token branches silently degrade. The
deliberate probe throws escape function-level try/catch via microtasks.

## Card 5 — Getter-only properties need defineProperty

Symptom: assignments like `navigator.webdriver = false` silently no-op.

Recipe: `Object.defineProperty(target, key, { configurable: true, get() { return val; } })`
on the instance or prototype — never plain assignment, never a plain Proxy
swap on `window.navigator`.

## Card 6 — `Function.prototype.constructor === Function` probes

Symptom: a guarded Function shim breaks identity probes and the shell takes a
degraded branch.

Recipe: prefer the vm context's own Function (don't shim at all). If a shim
is unavoidable (infinite-loop bytecode), keep
`shim.prototype = Function.prototype` AND `shim.toString` native-masked, and
expect the identity probe to still fail — then patch the probe's consumer,
not the probe.

## Card 7 — Element/DOM stubs with encoding side-channels

Symptom: per-character encoding differs (`&254` vs `&255` masks, missing low
bits) or byte streams diverge at the first non-ASCII char.

Recipe: check for `print` / `window.chrome` / `Notification` style
side-conditions near the encoder; define exactly the globals the target
checks (`print` exists natively in Chrome, `require`/`__dirname` do not).

Why: encoders commonly branch on "am I in a browser?" via globals that exist
in Node; each flipped branch corrupts every subsequent byte.

## Card 8 — Fresh context per page when signer state is per-page

Symptom: page 1 token valid, page 2+ empty or invalid after in-process
pagination attempts.

Recipe: re-run the whole boot in a fresh sandbox per page and trigger the
page's own pagination (click handler / `call(N)`), rather than extracting and
reusing the signer function. Stateful signers (keyed hash chains, nonce
pools, RSA padding counters) cannot be reused across calls.

## Card 9 — Inline proxy for short-TTL tokens

Symptom: token valid when captured but 403 by the time you send it (TTL
seconds); frozen-clock sandboxes always fail.

Recipe: the resource interceptor answers `/api/getTime` with the current
server time and performs the REAL https request inside the interceptor the
moment the page assembles it, feeding the real response back to the page.
Refresh the frozen time before every page. Zero delay between signing and
sending.

## Card 10 — Calibration oracle before any token

Symptom: sandbox "works" (no errors, token produced) but server rejects.

Recipe: dump an in-process artifact the browser also exposes — post-`reset()`
register array, alphabet table, decoded constant sample — and diff
word-by-word against a browser capture before computing production tokens.
Server 200/403 is the final oracle; the in-process dump is the fast one.

## Execution-surface ladder (updated 2026-12-04, live-probed)

Every engine rung below is carded with the same card, not described from its
README: `python3 scripts/verify_execution_engine.py --engine pyv8c` (also
`iv8`, also `ruyijs`) runs a card of 32 fields, 29 of them judged — `document.all`, the native text
of functions a target calls `toString` on, `XMLHttpRequest`, canvas, Worker,
an iframe's realm, the stack's first lines… — and a script that never returns,
each in a child process of its own, and prints pass / fail per field with what
a real browser answers. Chrome 158 passes all 29 judged fields
(`tests/fixtures/engine-cards/chromium-158-macos.json`); Node's vm fails 23 of
them. An engine that is not importable by the Python on the line, or has no
backend in this copy, is one line and exit 1.

1. **Node vm** — pure-JS signers with no DOM touchpoints
2. **jsdom** — full-page verbatim when the target's surfaces are DOM-typical;
   known gaps are exactly M4 (host builtins), M5/M5b (native class masking,
   document.all), no Worker/WebSocket
3. **pyv8c / iv8** (both live-probed 2026-11-27, both re-carded 2026-12-04:
   pyv8c 0.2.0 the whole card, iv8 0.1.4 with three checks failing — the numbers
   are in [toolchain-bootstrap.md](toolchain-bootstrap.md)) — pick by need:
   - pyv8c: deterministic frame clock, Chromium-154 IDL baseline (as recorded
     2026-11-27), actively maintained; an endless loop costs a page; CPython 3.12+
   - iv8: REVERSE-WORKFLOW native — debug-mode API-access chain logging
     (finds the target's environment probes for you), API-access breakpoints,
     logical time (sleep(5000) instant), `debugger;` neutralized, netLog
     request inspection, hookNative/wrapNative, offline add_resource contract
     replay, per-Isolate threading; an endless loop costs the process;
     caveats: community/Pro split, quiet since 2026-10-13, mac author-untested
4. **ruyijs** — the one rung that is not V8: real SpiderMonkey (Firefox 160)
   in a process of its own. Carded 2026-12-04 (ruyijs 0.4.5): 30 of its 31 checks.
   Reach for it when a profile has to be Firefox's, or as the second engine of
   the differential below. AGPL-3.0 or commercial: not bundled, the bundle
   carries no backend for it (the row in [toolchain-bootstrap.md](toolchain-bootstrap.md)
   says what was measured and what was not)
5. **Real Chrome (CDP)** — sampling and cross-validation oracle only, per
   pure-algorithm-default

**A second engine is an oracle for what you built.** A sandbox that is wrong
the same way under every rung agrees with itself. The property test of the
cleaning pipeline takes one:

```bash
SECOND_ENGINE_PYTHON=<python with ruyijs installed> node --test tests/property/pipeline-behaviour.test.js
```

and every random program also runs under SpiderMonkey, cleaned and as it was;
the outcome, the stdout and the name of the error thrown have to be what they
are under Node. 370 random programs, cleaned and as they were (740 runs),
answered the same under ruyijs as under Node on 2026-12-04; under pyv8c and under iv8 the same 740. `SECOND_ENGINE=pyv8c` takes a V8 instead — the family Node is,
so it is a weaker oracle for engine-dependent results, and it needs CPython
3.12+. Without the variable the test runs under Node as before and says so in
its diagnostics.
