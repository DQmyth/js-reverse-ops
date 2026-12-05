# Changelog

All notable changes to the public `js-reverse-ops` repository will be recorded in this file.

## [1.11.3] - 2026-12-05

### The documents told the reader to run the verifier with an option it refuses

**What was wrong.** v1.11.0 added `python3 scripts/verify_execution_engine.py` and wrote its command the way its companion `tests/helpers/second-engine-runner.py` is called — the engine named behind an option. The verifier takes the engine as its one positional argument (`python3 scripts/verify_execution_engine.py pyv8c`) and answers an unknown option with one line, `unknown option`, exit 2. It was so in fifteen places of eleven files of the bundle: three rows of the toolchain table, the environment ladder, the local-rebuild note, SKILL.md, SECURITY.md, AGENTS.md, the 1.11.0 entry of this file, the verifier's own header, the pyv8c backend's two printed lines and a comment of it, and a comment of each of two helpers under `tests/helpers`; the two backends the bundle leaves out printed the same lines. A reader who copied the command out of a document was refused. Every test was green through three releases: a test starts a script as it is, and nothing had ever started one as a document says to. It came to light on 2026-12-05, when a review pass typed the command the way the documents printed it.

The documents now give the command as the script takes it. Measured on the bundle of v1.11.2 before anything was changed: 1,126 mentions of a script in its documents and in the scripts' own text, 301 with an option written after the name. Held against what each script's `--help` names, 15 named an option the script does not take — the verifier's in ten, and five after `jsro.js`, which hands its line to a command that owns those options. The verifier was the one script in the bundle whose documented command it refused.

**The rule.** `tests/unit/docs-route.test.js` gains a fourth rule. The documents — this file among them, which the test had not read in the bundle's own layout — and the scripts' and tests' own text are read for a script's name followed on the line by options; every script so written is started for its `--help`, and each option has to be one that the help names. `jsro.js` is listed as handing its line on. What a line says of some other file after the command is read as the command's, so one command to a quoted span is what the rule reads truly. On the tree of v1.11.2 the rule fails on one script, the verifier, in ten places — the five others name the option without the command, a sentence or a comment, and were found by reading; on this tree it passes. The rule says that a command's options are the script's. It does not say that the command runs.

**Two corrections to what 1.11.2 wrote.** (1) Of the tests a clone skips, the seven that the workspace does not skip were named with one wrong, and eight others were told as if they were a clone's alone. As it is: the seven need what the bundle leaves out on purpose — three the exporter and its private words, two the private generator, one the export manifest, one a recorded sample that is kept private — on every Node version; the eight are webcrack 2.16.0's own cases, skipped under Node 18 and 20 in the workspace as in a clone. (2) The CI run of v1.11.1 was run again as it was, the SIGSEGV stand-in included (`47353307097`, attempt 2): both lines passed. What failed there is intermittent — that test ran on six CI lines with that stand-in and failed on one — and the run's page shows the green attempt; the red one is the first. A core dump stays the likely cause, unproven. With the SIGTERM stand-in the test has passed on six CI lines (three runs of `47356779486`): too few to call it settled.

**Measured again on 2026-12-05, unchanged:** the verifier on pyv8c 0.2.0 (31 passed, 0 failed), ruyijs 0.4.5 (30, 1) and iv8 0.1.4 (28, 3); the 740 runs under each of the three; the whole suite under Node 18, 20, 22 and 24 in the workspace.

Tests 341 -> 342. In the private workspace: Node 22 and 24: 341 pass, 1 skip; Node 18 and 20: 334 pass, 8 skip. In a fresh clone under UTC: Node 22 and 24: 334 pass, 8 skip; Node 18 and 20: 327 pass, 15 skip. Catalog evidence unchanged: 12 / 47 / 106 / 0. No script does anything different: what changed under `scripts/` is two printed lines of a backend and comments.

## [1.11.2] - 2026-12-04

### The CI of v1.11.1 was red on one line: a stand-in that ended by SIGSEGV

**v1.11.1 stands, with one red line.** A test of v1.11.0 holds the verifier to three ways a probe can fail — one that does not come back, one that ends by a signal, one that gives up — and the second was made with a stand-in backend that sent itself SIGSEGV. On macOS, where every release is rehearsed, such a process is gone at once. On Linux a death by SIGSEGV writes a core dump first, and a process is not reaped while its core is written: the Node 24 line of run 47353307097 read `it did not come back within 5.2 s` where the test asked for `the probe ended by signal 11`, and the same code passed on the Node 20 line of that run and on both lines of the run before. That is the likely cause. It was not reproduced — there is no Linux in the release rehearsal — and it is intermittent: a second run of the same commit passed on both lines (the 1.11.3 entry). If a core dump is the cause, it is the third condition of a runner that the rehearsal could not see (a Python without a third-party package, v1.9.11; UTC, v1.11.1; and the kernel's way with a core).

The stand-in sends itself SIGTERM now: a process ends by it at once on every system, and no core is written. What the test holds did not change — a probe that ends by a signal is one failed line, `the probe ended by signal 15` — and the verifier did not change at all. An engine that really dies by SIGSEGV on a script that never returns (iv8 did on macOS, and the line read `the probe ended by signal 11`) is a failed check on any system; what a Linux prints for such a death was not measured: signal 11 where the dump is quick, "did not come back" where it is not. The test file passes under UTC and under the release machine's clock on Node 18, 20, 22 and 24.

Tests 341, 0 fail. Counted in the private workspace, where everything the export leaves out is still at hand: Node 22 and 24: 340 pass, 1 skip; Node 18 and 20: 333 pass, 8 skip. Counted in a fresh clone of this repository, on the same machine and under UTC: Node 22 and 24: 333 pass, 8 skip; Node 18 and 20: 326 pass, 15 skip. (Which tests a clone skips, and why, is set right in the 1.11.3 entry: this entry first named one of them wrong and told eight others as if they were a clone's alone.) Catalog evidence unchanged: 12 / 47 / 106 / 0. No script changed.

## [1.11.1] - 2026-12-04

### The CI of v1.11.0 was red on both lines: one test compared the machine's time zone

**v1.11.0 stands, with one red test.** A test added in that release asks the card of Node's `vm` and compares every field with the answers saved from it, leaving out the two that are the Node's and not the card's — the stack, and the count of the global object's names. It did not leave out the time zone. The fixture was saved under Asia/Shanghai, a GitHub runner's clock is UTC, and the test failed on both lines of run 47342249613 while every other step was green (the benchmarks, the trigger evals, the rest of the suite). On the release machine the test passed under four Node versions and from a fresh clone — and that is all the release rehearsal could see, because it runs on that machine.

Now the test leaves the time zone out too, and asks of that field only what is true on every machine (a name, a slash, and no language under `vm`); it passes under five time zones (UTC, Asia/Shanghai, America/New_York, Etc/GMT+5, EST5EDT) on Node 18, 20, 22 and 24. The only script that changed is the release pipeline's, `scripts/make_release.sh`: its CI rehearsal runs the tests under UTC from now on, as a runner does — what passed here and failed there was a time zone, the second time a condition of the runner was missing from the rehearsal (the first was a Python without a third-party package, v1.9.11).

Tests 341 (340 pass, 1 skipped by design); Node 18 and 20: 333 pass, 8 skip; 22 and 24: 340 pass, 1 skip. Catalog evidence unchanged: 12 / 47 / 106 / 0.

The CI of this release was red on the Node 24 line, on a stand-in that ended by SIGSEGV — 1.11.2.

## [1.11.0] - 2026-12-04

### An engine is carded before it is trusted, the cleaning pipeline is read under a second engine family, and ruyijs is named

The toolchain named engines a reader can install — pyv8c, iv8 — and every sentence about what each one is was written on one day, by hand, from probes that were not in the bundle: nobody could measure an engine again, or know whether the version installed today still answered what the row said. Both were V8, as Node and jsdom are. This release adds the instrument, plays it on the three engines on the release machine, and names one that is not V8.

**The card.** `tests/helpers/engine-calibration-card.js` asks a page 32 things about itself: what `window`, `self`, `top`, `document`, `navigator` and `location` are, and whether `window` is the global object; `document.all`'s double life; how many own names six built-ins carry and whether `prototype` or `toString` is among them; the text `String()` gives for five of them and for `Navigator.prototype`'s userAgent getter — native text in a browser, a function's source in a hand-written environment; whether a name on the global object starts with `$` or `__`, is a runtime's (`require`, `process`, `Deno`, …) or a JavaScript shell's (`read`, `load`, `quit`, `newGlobal`, …); what an `XMLHttpRequest` is made of; whether `eval` and `new Function` return the page's global; eight facts of `navigator` and where the global `navigator` lives; the first lines of an `Error`'s stack; a canvas's two contexts; `Worker`, `WebSocket`, `requestAnimationFrame`, `matchMedia`, `DOMParser`, `MutationObserver`, `indexedDB`; whether an iframe is a realm of its own; seven smaller presences and whether eight classes exist; what `String(document)` and `Object.prototype.toString` say of the document and the window. It is one expression that starts as it is read — a comment and the expression, no module system — so that any engine runs it as written, and a browser console too. 29 of the 32 are judged by rules written beside the card (`tests/helpers/engine-calibration.js`); three are written down because they are the machine's — the count of names on the global object, the length of an empty canvas's data URL, the time zone with the language. The rules were read off a real browser: Chrome 158.0.8127.89, headless, on macOS, answers the card and passes all 29 (`tests/fixtures/engine-cards/chromium-158-macos.json`); Node's `vm` — a JavaScript engine and no browser — answers it and fails 23 (`node-vm.json`); a field the card did not ask fails, and is named. Firefox itself was not run: where its answer is known to differ from Chromium's — a line break in the native text, another form for the stack — the rule takes both.

**The verifier.** `python3 scripts/verify_execution_engine.py <name>` gives the card to an engine and prints every field — pass, or fail with what a browser answers — and then two checks of the host: an exception the page throws comes back as that exception and the page answers afterwards; a script that never returns gives control back within `--timeout` seconds. Each of the three runs in a child process of its own, so an engine that hangs or crashes costs one line and not the run (`the probe ended by signal 11`). `--json <report.json>` writes the answers with the verdicts. Exit 0 when every check passes; 1 when one fails, when the engine is not importable by this Python, or when this copy has no backend for it; 2 for a refused argument. An engine is reached through a backend — `engine_<name>.py`, a small file that says how to open a page, evaluate in it, cut off a runaway, read values back and close. One for pyv8c is in the bundle (the engine is MIT); `--backends <dir>` points at others, which is how the tests stand an engine in.

**What the card found (2026-12-04, macOS arm64, Python 3.13.4).**

- **pyv8c 0.2.0: 31 passed, 0 failed, 4 reported.** What its row said of the jsdom gaps on 2026-11-27 holds for the wider card. A script that never returns is cut off by `Page.evaluate(timeout=…)` and the page answers after it. User agent Chrome/156.
- **iv8 0.1.4: 28 passed, 3 failed.** Its row said "same calibration card all-green"; three checks fail that no earlier probe asked. `XMLHttpRequest` carries `arguments` and `caller` among its own properties — a browser's has `length`, `name`, `prototype` and its six constants (`Object.getOwnPropertyNames` says ten where a browser says eight). `__iv8__` is a name of the global object: `"__iv8__" in window` is true where `typeof __iv8__` is undefined — one expression, and a page knows. And a script that never returns cannot be stopped: `terminateAllThreads()` from a watcher thread ends the process with SIGSEGV. The last one matters for the use the bundle recommended it for — under iv8, a sample that may not return takes the interpreter down with it. `undefined` and BigInt come back to Python as None; user agent Chrome/124.
- **ruyijs 0.4.5: 30 passed, 1 failed.** The userAgent getter prints `function userAgent() { [native code] }`; a browser's prints `function get userAgent()`. An endless loop is cut at the context's timeout, and the context ends with the page.

The numbers stand in the toolchain table beside each engine, with the command that prints them.

**A second engine in the property test.** `SECOND_ENGINE_PYTHON=<python> node --test tests/property/pipeline-behaviour.test.js` also runs every random program of the test — cleaned, and as it was — under a second engine, ruyijs by default (`SECOND_ENGINE=<name>` names another), through `tests/helpers/second-engine-runner.py`: a program as a line of JSON in, its answer as a line out, a page of its own for each. What has to agree with Node's run is the outcome, the stdout and the name of the error thrown — never its text (V8 says "Cannot read properties of null", SpiderMonkey "can't access property"). A cleaning that is right for V8 only shows here and nowhere else in the bundle. Without the variable the test runs under Node as before and says so in its diagnostics. 400 random programs kept from an earlier sweep (seeds 900000–900399; the generator rejects 30 of them): 740 runs — 370 programs, cleaned and as they were — answer the same as Node under ruyijs, and the same 740 under pyv8c and under iv8. The 740 under SpiderMonkey are the ones V8 could not have said.

**ruyijs is named** (github.com/cutetailbud/ff-ruyijs, PyPI `ruyijs`): SpiderMonkey — Firefox 160's engine — with browser APIs written in C++ and Firefox's own network stack, a process of its own per context, no window and no layout. It is the first rung of the ladder that is not V8. A row in `references/toolchain-bootstrap.md` and a rung in the ladder of `references/env-rebuild-recipes.md` carry what was measured on 2026-12-04 (a new context 33 ms and 18 µs an eval; no process left behind after 30 open-and-close and 8 in parallel; a logical clock, a random state and crypto replay that make a run repeat; a cookie jar that keeps Domain, Max-Age, HttpOnly and SameSite, with `cookie_header(url)` for a plain client), what it is not for (a canvas `toDataURL()` hash — the PNG carries a `deBG` chunk that is new with every process, where Firefox writes it only under fingerprinting randomisation: pixel readback is identical, the data URL is not stock Firefox's; anything that needs Node; font probes on a host that is not Windows while the profile is the default Windows one), and what was not checked (whether its TLS ClientHello is byte for byte Firefox 160's — no Firefox was on the machine; Worker and ServiceWorker; a page built from captured responses end to end; and every "passes X" claim of its README — nothing was run against a third-party site). Licence AGPL-3.0-only or commercial: the bundle names it and carries no code that drives it. The backend that drives it stays in the workspace the export is made from, and in a clone the verifier says so, in one line.

**The route cell recommended pyv8c for what the same row said it does not have.** The row recorded on 2026-11-27 that the V8 Inspector is not reachable through pyv8c's synchronous API; the route beside it still said "pyv8c for standard V8-Inspector debugging". The route follows the measurements now — pyv8c to deliver, iv8 for probes, logical time, contract replay and threading — with the three failed checks said where the engine is recommended.

**What the release work itself found.** `tests/` had no Python file until this release gave it one. From then on Python's bytecode cache can appear beside it (`__pycache__/`, written the moment something imports the file or runs `py_compile` on it) — and the exporter of the workspace that makes the bundle read every file it copied as text before it scanned: at a cache it stopped ("cannot read … it is not a text file") before it ever looked for what the scan is for, and took the leak-gate test with it. The export manifest's `scripts/` entry had skipped `__pycache__` since the first Python scripts; `tests/` does now too, and the leak-gate test plants a cache and asks the exporter to fail *on the planted word* — which it did not before the fix. No test in the suite writes a cache (each test file was run alone to see); the one the first full run found was left by work on the files, not by the suite.

**The test suite failed in three of six runs on one benchmark — and the cause was the suite itself.** `run_public_benchmarks.js` wrote each case's run directory at a fixed path under the checkout's `tmp/` (`tmp/promote-delivery-run`, `tmp/next-action-benchmark`, …). And the suite always held two runs of it at once: the integration test runs it, and the sweep of bad input asked `generate_capability_scorecard.js` with a path — a script whose usage names no input, which runs the whole benchmark suite from inside before it reads anything. The two wrote the same directories; a promotion case read an `evidence.json` the other run was rewriting, and said `delivery readiness: expected evidence-only, got not-ready`. Measured on the code of v1.10.2: six runs of the suite, three fail that way (twice under Node 20, once under 22); four suites started at once in one checkout, two fail. The old assertion reported it as "Command failed", the child's output thrown away. Now a run writes under a directory of its own in the system's temp and takes it away when it ends (four at once: 50 of 50 each; one run leaves nothing new under the checkout); the sweep does not start the scorecard generator; a test starts two runs at once and asks that both pass and that the checkout is as it was (on v1.10.2's script it fails on the checkout alone); and the integration tests say what a failed child said.

Also: the pyv8c backend cut an error's message at the first parenthesis of its own (`Cannot read properties of null (reading 'x')` came back as `Cannot read properties of null`) — now only pyv8c's location block goes, held to three recorded error texts without pyv8c installed. And the count of the global object's names, one of the three fields the card writes down, was compared between Node versions (it is the Node's: 62 under Node 18, 67 under Node 24).

**SECURITY.md** gained a paragraph for the two ways an engine is started now: the verifier hands an engine three fixed pieces of this repository's own code and never a sample, each in a child process; the property test's switch hands over random programs, with a program that never returns holding the runner. Nothing in the bundle imports an engine unless one of the two is asked for, and the backends for ruyijs and iv8 are not in it. **AGENTS.md** gained two conventions: a claim about an engine is what the verifier printed, with its date and version; and what is compared across engines is the outcome, the stdout and an error's name, never its text.

**Not in this release.** Firefox itself was not run: Chrome's is the only browser's card, and a Firefox card is the reference the ruyijs row lacks. The card asks what is cheap to ask — a Worker that is a function, not a Worker that runs; a canvas that has contexts, not one that draws the same pixels.

Tests 329 -> 341 (340 pass, 1 skipped by design); Node 18 and 20: 333 pass, 8 skip; 22 and 24: 340 pass, 1 skip. Catalog evidence: 12 / 47 / 106 / 0 of 165 scripts (12 / 46 / 106 / 0 of 164 in 1.10.2). The CI of this release was red on both lines, on one test that compared the machine's time zone — 1.11.1.

## [1.10.2] - 2026-11-30

### What a verification pass over the whole project found: documents that route to what the bundle does not carry, a CI step that could not fail, a JSON of another shape, and a pipeline whose output changed on a second run

This release follows a pass over the whole project in three layers: the gates (the suite on four Node versions, CI, a fresh clone, the scans), a mechanical audit of everything a document, a script or a dependency names, and real bundles from other people given to every tool that takes a JavaScript file. Most of it was green — 31 scripts × 12 real bundles: 372 runs, no stack trace, no timeout, no incomplete JSON, the slowest 4.9 s; the unbundler's module counts on eight real packages all right; every tool asked twice answers the same. What follows is what was not, and what was done about it.

**A reader of the public bundle was sent to paths and scripts that are not in it.** Thirty commands in eight reference documents were written in the private workspace's layout (`skills/<name>/scripts/…`): in a clone that is no path at all. Three reference documents and the tutorial routed to four scripts the export leaves out on purpose — they hold what belongs to the private workspace (`export_runtime_evidence.js`, `run_live_validation.js`, `build_benchmark_corpus.js`, `scaffold_verbatim_harness.js`; eight lines and two commands), and one task-lane model named a fifth; the composite-workflow dispatcher suggested for six of its workflows a reference file the bundle does not carry. A JSON catalog that nothing reads or writes since the first commit (136 records for what are now 164 scripts, three of them scripts that are not shipped) was still exported. Now: the paths are `scripts/…`; where the workspace has a tool the bundle does not, the text says so and gives the way that works here (the per-case scripts for a page family; the recipe cards for a collector instead of its generator; `ingest_hook_evidence.js` in the lane that named the missing exporter); the dispatcher suggests only files that exist in the copy it runs in; the stale catalog is gone. `tests/unit/docs-route.test.js` holds every exported document, model and script to this from now on — and the two documents that describe the private workspace's own release chain (CONTRIBUTING, PUBLISHING, RELEASE, and the README's section for it) may name that chain's two scripts and nothing else that is left out. That section is titled for the maintainers now, and the two pipeline scripts the bundle does carry — `make_release.sh`, `refresh_public_release.js` — say, before anything runs, that the exporter and the manifest stay in the workspace (until now a reader lost a minute of preflight and the evidence run before the pipeline found out; a version that is not X.Y.Z was learned as late).

**Two steps of the public CI could not fail.** "Extra syntax checks" and "Harness generator regression tests" discarded the tests' output and ended in `or true` / `or echo`: whatever broke there showed green — the same shape as the sensitive-file scan that scanned nothing for twenty-five releases (1.3.4–1.8.5). The syntax step keeps its three real checks; the regression step runs the test and lets it say, on stdout, that the generator it tests is not in this bundle (it did so with exit 2 since 1.10.1; a test that needs the workspace's own material skips in the public copy with exit 0, as the others do).

**A JSON file of another shape was a stack trace.** scripts/lib/input.js refused a missing file, a directory, a file that is not JSON; not a file that is JSON and holds `null`, a number or a string. Of 44 scripts asked for a JSON file that holds `null`, 40 did not answer (39 stack traces — `Cannot read properties of null` — and one empty result with exit 0); a number or a string did it to nine, an array to seven, `{}` to six — the last all six tools that take a `trace_module_graph.js` graph, which threw `No likely_request_modules found` at a file that was no graph. Now: `jsonFile` refuses `null` and scalars in one sentence; `graphTopModule` refuses a JSON that is not a graph and a graph that ranks nothing, and the six tools read through it; the three Python readers refuse the same; two ingest scripts read a record before copying it into the bundle (a file that was not JSON used to be copied first and to fail on it after — with a stack trace and half the work done); two semantics tools took a number for a dispatcher with nothing in it and answered with an empty result — refused now. The sweeps of `tests/unit/scripts-bad-input.test.js` grew by five input shapes over the 44 scripts whose every slot asks for a JSON file.

**The cleaning pipeline's output changed on a second run.** Of fourteen real files, two did: a messages table's string, put in place of a member access by a pass that runs *after* the constant fold, was left beside the string it was joined with (`"service is ready" + ": "`, terser's output); and a one-line function whose body held a call of another one-line function was inlined only on a second run (proxy-inline collects what it may inline before it starts). Now `fold-constants` and `proxy-inline` run again while the round before changed something (eight rounds at most), and the fold runs once more at the end of the list where a pass of that kind was in it. Held on every file of the collection: 95 cleaned twice, the second run byte for byte the first; on the fourteen real files the same; 3,000 fresh random programs through the pipeline (seeds 20000–22999): 2,682 cleaned, 318 rejected by the generator's own validity check, 0 behaviour differences, 0 comment problems.

**SECURITY.md said what may enter the repository; not what the tools do.** A section on use: which scripts run code in a context — Node's `vm` is not a security boundary, `isolated-vm` isolates within its own scope; use a disposable container for a sample you do not trust — (the eval-wrapper's non-classic route, the runtime string-table decoder, webcrack's engine, the fingerprint tool's `snippet` and `sandbox` modes, the two VM-patch validators, the WASM scaffolder, the generated harnesses and replay scripts, the signer service; and what only checks syntax and never runs), which scripts open connections (to the target; to the loopback debug port and MCP; to the recaptcha vendor's public demo page), and the one install script in the dependency tree (`isolated-vm`, the optional dependency's; `npm install --ignore-scripts` costs no other tool anything, and makes exactly one, `recover_string_table.js`, exit 1 with the reason). A test holds the list to the scripts: a new script that runs code in a context has to be named there.

**For anyone who reads the pipeline's output on those two shapes:** the terser fixture of the collection now prints `"service is ready: "` where it printed `"service is ready" + ": "`; a bundle with proxies of proxies has more of them inlined. Both were behaviour-neutral rewrites, and both only made the next run of the pipeline change the file.

Tests 321 -> 329 over the four layers (328 pass, 1 skipped by design). Against the 1.10.1 code: the routing test fails two of its five, the JSON-shape sweep fails, the two fixed-point tests fail. The catalog's Evidence column is 12 real sample, 46 not from a tool, 106 usage only, 0 untested, as before. On Node 18.20.8, 20.20.2, 22.23.5 and 24.2.0 the whole workspace suite passes with no failure (329 tests each: 321 pass and 8 skip on 18 and 20, 328 pass and 1 skip on 22 and 24).

## [1.10.1] - 2026-11-30

### Two regressions of the last three releases, a family named for the wrong tool — and what every script answers to input that is not there

**Six scripts printed another script's usage for `--help`.** `unbundle.js`, `decode_eval_wrapper.js`, `extract_module_entry_contract.js` and `extract_packed_eval_payload.js` answered with the usage of `inspect_obfuscation_family.js`; `session_snapshot.js` and `sample_via_fetch_injection.js` with that of `cdp_minibrowser.js`. Both loaders are libraries that answered `--help` as they were loaded, and 1.9.10 put each script's own answer after its `require` lines: the library's came first. A library answers only when it is the program now (`if (require.main === module) help(USAGE)`), and the test asks for more than "a usage": what is printed has to name the script that was asked. It did not, because it took any usage for the right one — on the 1.10.0 code the stricter test names exactly these six.

**The inspector read a webpack bundle with an esbuild-made dependency inside it as a file of wrapped modules.** A webpack bundle has, in its first 8 KB, the code of a dependency that esbuild bundled — a common way for such code to arrive — and the inspector took the dependency's helpers for the file's. Built to see it: webpack 4.47 and 5.113, production and development, each around a dependency esbuild had built; all five read `esbuild-bundle`, three of them since 1.9.3 by the names of the helpers and two since 1.10.0 by their shape, and the unbundler was offered "inside esbuild's wrapper". (The 1.10.0 entry said this was "not seen": it had not been looked for.) The helpers wrap the file only when they stand before any module map, bootstrap or chunk map in it now. Two of the five builds are in the collection as `esbuild/webpack-5.esbuild-dependency.{development,production}.js`, with the dependency they wrap (`dep.plain.cjs.js`, `dep.min.cjs.js` — built by esbuild from `src/dep.mjs`); the inspector says `webpack-bundle` of both. Run old and new over the 95 files of the collection that are not build scripts or configurations and over ten bundles from installed packages: 103 answer the same beyond the renaming below; the two that differ are the two new files.

**`esbuild-bundle` was said of any file carrying the helpers, and `bun build` writes them too.** The family was named esbuild's for one marker: `__commonJS` defined, and one more helper. Those helpers are not esbuild's alone. Read on the release machine: of 72 bundles that carry them in one package cache, 23 name esbuild by a call only esbuild writes — `(0, cb[__getOwnPropNames(cb)[0]])(…)` in `__commonJS` or `__esm`, when it is not minified —, one names bun by helpers of its own (`__accessProp`, `__exportSetter`; a 3.2 MB bundle whose package.json builds it with `bun build`, read as esbuild's until now), and 48 name nobody: minified, esbuild and bun write the same short bodies, and nothing in the file tells them apart. So the family is named for the layout, `wrapped-module-bundle` — every module under a start-once wrapper helper — and `details.wrappers.written_by` says who wrote it as far as a marker of the tool goes: `esbuild`, `bun`, or `not known` (with `written_by_basis`, what was seen; `known_by`, `name` or `shape`). Rolldown's runtime file carries the same short `__commonJSMin`; no build of bun or of rolldown was made here. Four builds with rollup 3.30 and 4.69 (its own CommonJS handling, and with the CommonJS plugin) wrote none of these helpers.

**The shape of `__esm` matched nothing esbuild writes.** 1.10.0 listed the shapes from esbuild's unminified bodies and matched the minified `__commonJS`; its `__esm` pattern was the unminified body with a parenthesis in the wrong place, and matched the unminified output as little as the minified one — nothing in the collection had the shape to show it. Rebuilt from first-hand builds (esbuild 0.27.2: cjs, esm and iife; targets es2015, 2017, 2018 and node18; minified and not; with a lazily started ES module and without): minified, `__esm` is `() => (fn && (res = fn(fn = 0)), res)` — bun's body again. The list is the minified bodies now, with the builds it was read from; a new pair of fixtures holds the `__esm` shape by name and by shape (`esbuild-esm-lazy.cjs.js`, `.min.js`, from `src/esm-entry.mjs`); and an output of ES modules alone with one started lazily, which read `unknown`, is a file of wrapped modules now.

**A path that is not there, a directory, a file that is not text: said in one sentence, never a stack trace, never a report.** Measured first, with a test: every script is asked the way its own usage spells its arguments, each required slot holding a path that does not exist — then a binary file, a directory, an empty file (`tests/unit/scripts-bad-input.test.js`; 132 scripts are asked, 26 that act on whatever they are given — a release, an install, a server, the network — are not started). On the 1.10.0 code, asked with the path that does not exist: 71 scripts answer with a stack trace and 11 with a report and exit 0 — a toolchain plan for a target that is not there, a review of a directory that is not there, run directories made under `runs/` for one; with a binary file: 57 and 33; with a directory: 71 stack traces. Now `scripts/lib/input.js` is the one way to read: `textFile`, `jsonFile`, `isFile`, `inputDir`, `inputPath`, `pathOrLabel` (a target that reads like a path has to be there; a task's name is a name) — each refusal is one sentence on stderr and exit 2 — and `outputFile` before a write. 132 of the 150 JavaScript scripts use it (99 call sites of `jsonFile`, 46 of `textFile`, 20 of `inputDir`); for a file that is there, the text is `readFileSync`'s, held by the test over every text file of the fixture collection. The Python scripts that read JSON refuse the same way, and so does the one shell script. In the public copy of the bundle the sweep found one more, which the release pipeline's own run of it stopped on: the self-test of a script the export leaves out (`test_scaffold_verbatim_harness.js`) stacked on its absence; it says so now. The scripts that took a run directory were reviewed one by one: a directory that is not there is said now, where a plan, a review or a next action was written for it. The inspector, too: exit 0 was "for any readable file", and a binary file read `unknown`; it refuses one now.

**Before every write to a path given on the command line, its directory has to be there.** `--json <a-directory-that-is-not-there>/out.json` of `trace_module_graph.js`, `--output` of `decode_eval_wrapper.js`: a stack trace. A statement of the form `fs.writeFileSync(V, …)` got `outputFile(V)` in front of it — 121 places in 86 scripts, outside `try` blocks, where the script answers the failure itself. Each of the three tools that checked this their own way since 1.9.7 — `run_ast_pipeline.js`, `unbundle.js`, `function_diff.js` — keeps its own message and exit code.

**A pass named twice in `--passes` ran twice; four usage lines named too little.** `run_ast_pipeline.js` says so now and exits 2. `detect_env_divergence.js` prints its `--plan --symptom` form, `fingerprint_env_gated_crypto.js` its `--output` and `--location-href`, `harvest_pattern_case.js` its `--drafts`, `update_pattern_index_stats.js` its `--source`. Of 47 scripts a mechanical comparison listed, the other 43 were `--help` literals, options handed to a child process, or git's and a browser's flags — not options of the script.

Tests 308 -> 321 over the four layers (320 pass, 1 skipped by design). Against the 1.10.0 code, the stricter usage test names the six scripts; the inspector's test fails 16 of 74 (the six wrapped-module rows for their new name, the two webpack-around-a-dependency rows, and the writer test); the input test fails all five of its tests but one (the pass named twice was taken for unknown). The catalog's Evidence column: 12 real sample, 46 not from a tool, 106 usage only, 0 untested — a start by the input sweep is marked as one (`JSRO_EVIDENCE_PROBE`), and counts with the usages: it says that a script refuses, not what it does. On Node 18.20.8, 20.20.2, 22.23.5 and 24.2.0 the whole workspace suite passes with no failure (321 tests each: 313 pass and 8 skip on 18 and 20, 320 pass and 1 skip on 22 and 24 — webcrack wants Node 22 or 24, one is by design). The catalog's evidence sentence in SKILL.md is 46 / 106 now (45 / 107 before: one script that was only ever asked for its usage is given a plain file by the new test).

**For anyone who reads the inspector's JSON.** `family` and `families` say `wrapped-module-bundle` where they said `esbuild-bundle`; `details.esbuild` is `details.wrappers` (`outer_bundler` is gone; `known_by`, `written_by`, `written_by_basis` are new); `commonjs_wrappers` and `esm_wrappers` are `null` where the helpers are known by their shape, and count the call `__commonJS((…))` as well as `__commonJS({…})`; the offer reads "a runnable tree (inside esbuild's module wrappers, which the tree keeps)" — or bun's, or "esbuild-style" where the writer is not known. Scripts that were handed a file that is not there exit 2 with the reason where most of them printed a stack trace and exited 1.

## [1.10.0] - 2026-11-29

### The inspector: a file with a shebang in linear time, minified esbuild known — and the gym solver waits for its answer

**A file that starts with `#!` was read in time quadratic in the length of a line.** The scanner's `tokenAt()` asked of every character whether a line break stood before it — a search backwards from the character to the previous line break, on every call — for every text that starts with a hashbang. A minified script is one long line after its shebang: 140 KB of it took 11 s (7 s on Node 18), 70 KB took 15 s, and a 1.7 MB one would take half an hour; the same line without the `#!` took 0.1 s. The end of the hashbang line is searched forward once from the start now (a shebang is short): the 140 KB script takes 20 to 50 ms on Node 18 and on Node 24, and the 3.2 MB bundle that starts with a shebang 0.46 s where it took 0.66 s. Every verdict on the 94 files of the collection and on nine bundles from installed packages is the same as before, except the esbuild ones below.

Two other ways were tried on the same files and dropped. Jumping over the runs of ordinary characters in `endOf()` was no faster than the hashbang fix alone on the 3.2 MB bundle, and slower over the 103 files (1.2 s against 1.0 s). One token index for the whole file was twenty times slower on the 3.2 MB bundle: the scanner's look behind a `/` costs more over a whole file than where the searches go.

What stays: a file that holds many bootstraps — bundles bundled into one file — costs each of them a scan of the rest of the file. 483 bootstraps in 560 KB take 3.3 s on Node 24, and 121 of them in 140 KB take 11 s on Node 18; a real bundle holds one or a few.

**Minified esbuild is known, by the shape of its helpers.** Until now the inspector said `unknown` of a minified esbuild bundle: it knew esbuild by the names of its runtime helpers (`__commonJS`, `__esm`…), and a minifier renames them. Their bodies keep their shape. Five shapes are read — `__commonJS`, `__esm`, `__copyProps` name esbuild on their own, `__toCommonJS` and `__export` name it together — and only in the first 8 KB of the file, where esbuild writes its helpers. Not anywhere in the file: a webpack bundle can hold, deep inside it, a dependency that esbuild bundled — a 1.7 MB production bundle of an obfuscator carries all three of the weaker shapes at 65% of the file, with webpack's own helpers at the top. `details.esbuild.helper_names` says whether the helpers were read by name or by shape, `details.esbuild.shapes` what was seen. Verified on real output: a new fixture, `esbuild-around-one-bundle.min.js` (esbuild 0.27.2, minified, around a webpack 4 bundle), and the minified plain one that had been in the collection all along reading `unknown`; a parser's distribution bundled by esbuild as cjs, esm and iife — known where esbuild wrote a helper, and still `unknown` where its one module needed none. The unbundler cuts the bundle inside a minified wrapper the same way (the tree prints what the bundle prints, its modules verbatim), its refusal on two bundles in one file names esbuild for a minified wrapper too, and the inspector's offer reads "a runnable tree (inside esbuild's wrapper, which the tree keeps)" — until now without the space before the parenthesis.

**`looks_minified` goes by the whitespace and the long lines:** at least half the characters on lines of 100 or more, and under 8% whitespace. Until now it was "four lines at most, 120 characters a line on average", which a minified file with a template literal's line breaks in it failed (the collection's own minified esbuild fixture, five lines: not minified) and which asked nothing about the whitespace. Measured: formatted and dense hand-written sources keep 10% to 34% of their characters as spaces and line breaks, minified bundles 0% to 4.3%.

**The gym solver waits for the answer.** `scripts/gym_generic_solver.js` waited a fixed 120 ms for a challenge's timers and then asked three times in a row; the release preflight failed once on a telemetry gate that wants two distinct timer intervals — three identical fake answers, back to back — in a way that did not come back in twenty runs, and whose cause was not pinned down. It asks again every 100 ms for up to 400 ms more now, until an entry answers for real. And its report arrives whole: `console.log` followed by `process.exit` cut a JSON report of more than 8 KB to its first 8 KB on Node 18 and 20, with the realms' timers still pending (`finish()` in `scripts/lib/usage.js` writes, and exits once the write is done). Neither gym script had ever been started by a test; `tests/unit/gym-generic-solver.test.js` solves the generated challenges and one written to need 300 ms of ticks — which the 1.9.11 solver does not solve — and reads the whole report.

Tests 300 -> 308 over the four layers (307 pass, 1 skipped by design in the workspace). Against the 1.9.11 code: the inspector's test fails 5 of 66, the gym test 1 of 2; the unbundler's new row passes on both — the 1.9.11 unbundler already cut the minified file, it was only not known as esbuild's. The catalog's Evidence column: 12 real sample, 45 not from a tool, 107 usage only, 0 untested (the two gym scripts are started by a test now). On Node 18.20.8, 20.20.2, 22.23.5 and 24.2.0 the whole workspace suite passes (300, 300, 307 and 307 of 308; the rest skip — webcrack wants Node 22 or 24, and one by design). Two of the new tests failed on Node 18 and 20 before the two fixes above were made, and pass there now.

## [1.9.11] - 2026-11-29

### Fixed — the CI of 1.9.10 was red on both lines

The usage test that 1.9.10 added asks every Python script for `--help`, and `scripts/verify_recaptcha_capability.py` imported selenium at its top: wherever selenium is not installed, the script answered `--help` with an ImportError traceback — as on the public CI, which installs curl_cffi and nothing else. On the machine that made the release selenium is installed, so every rehearsal there had passed. CI run 46237196119: one failure on each line, this test; every other step green.

- selenium is imported after the arguments are read: `--help` answers without it, and a run that needs it says so and exits 2.
- the release pipeline's rehearsal (private, not in this bundle) runs the two test files that start Python scripts once more under a Python that has no third-party package, a bare venv first on PATH. Under it the 1.9.10 bundle fails as it did on CI — the same script, the same traceback, reproduced on the release machine — and this one passes.
- nothing else changes: no JavaScript, no test, no fixture. 300 tests over the four layers, as in 1.9.10.

## [1.9.10] - 2026-11-29

### Measured first — what the tests held, and what every script answered — then changed

The owner asked what could still be improved. Five things were measured before anything was changed, and what they showed is what this entry changes.

**The whole fixture collection, cleaned, answers what the original answers** (`tests/integration/collection-behaviour.test.js`, with `tests/helpers/collection-behaviour.js`). Until now about 25 of the 94 files of the collection were run through the pipeline by a test. The new test cleans all of them into a mirror of the collection and hears each file the way it can be heard; every way compares exit status, output and the lines of the errors with the directories taken out. Of the 94 files, 11 are not compared — the script that builds the esbuild fixtures and the ten webpack configuration files. The other 83, on this machine: 23 chunk files are loaded and run by the bundle that asks for them, 24 print when run alone, 20 are heard through what they export (every export is called with small inputs: `tests/helpers/module-probe.js`), 7 print on a page (`tests/helpers/page-probe.js` on the page shim), 2 sets are run in page order (a runtime chunk, then its entry), 4 put something on a page — two of them chunk files on their own, compared there only by the chunk and module ids they register —, and 1 answers only by failing alike (an ES module named `.js`, which Node does not load from where it stands; so does its cleaned form). None differs. The whole run takes 7 s. A stand-in for the pipeline that alters the code is reported by the same test, file by file, each by the way it is heard — so the comparison is shown to hear a change, not only to find none.

**The syntax of current code** (`tests/unit/pipeline-current-syntax.test.js`): fifteen shapes that the random programs of the property test do not make — `using` and `await using`, a labelled block with `using`, regexes with the `v` and `d` flags, import attributes (`with { type: "json" }`), `export * as`, private static members with a private accessor and `#x in`, a static block with a computed getter, `for await`, BigInt operations, numeric separators, top-level await with `import.meta`, a hashbang, a generator's `yield*` — are cleaned, behave the same, and keep the construct. On a Node that cannot read one of them the pair fails alike, and that is compared too; a shape neither Node nor acorn reads (`accessor x = 1`) is refused with its place.

**`--help`.** Before: of the 134 JavaScript scripts that could be asked without doing real work (15 start other processes or use the network), 78 printed a usage — with three different exit codes on two streams —, 39 took `--help` for a file name and ended in a stack trace, 9 did their default work, and 8 exited non-zero with neither a usage nor a stack; of the Python scripts 3 and of the shell scripts 5 had no usage to give, and `install_local.sh` answered `dirname: illegal option`. Now every script under `scripts/` — 150 JavaScript, 10 Python, 9 shell, the public check script among them — answers `--help` (and `-h`) with its usage on stdout, exit 0, and nothing else of it runs (`tests/unit/cli-usage.test.js`, 1 s). The JavaScript scripts share one small module, `scripts/lib/usage.js`: `help(USAGE)` is called before the first statement that does anything, and `usage(USAGE, code)` says the usage on a wrong argument with the exit code the script had before. The mechanical edit put the block after `main()` in two scripts — `detect_indirect_eval_scope.js` read `--help` as a file again, `hook_vm_interpreter_catch.js` could not reach its usage function — and the new test found both. A script that needs an argument and is given none is not started by the test: some scripts do real work with no arguments, and those now say their usage on a wrong argument instead of a stack trace, but are not run bare.

**Every script parses** (`tests/unit/scripts-syntax.test.js`): `node --check` on the 164 JavaScript files of `scripts/`, `scripts/lib`, `public/scripts` and `tests/helpers`, `py_compile` on the 10 Python scripts, `bash -n` on the 9 shell scripts, each with a file that does not parse to show the check reports it. The public check script named about 45 of them by hand; no test had compiled a Python or shell script. All passed when this was written.

**A fourth evidence tier.** With every script started for its usage, "no test starts it" would have become false for all of them and "run only on plain input" false for most. So the recorder (`scripts/trace_script_evidence.js`) tells three kinds of start apart: a run; a request for the usage (`--help` or `-h` and nothing else on the line) — the tier `usage-only`, below the runs; and a syntax check (`node --check`, `bash -n`, `py_compile`), which starts nothing and counts for nothing. The catalog's third column, for the 164 scripts of the public bundle: 12 real sample, 43 not from a tool, 109 usage only, 0 untested (before: 12, 43, 109 untested). The 12 and the 43 are the same scripts as before — no script moved between the three older tiers. "usage only" says a script loads and how it is to be called; it is not a test of what it does, and `SKILL.md` says so. Three defects of the tracer were found on the way and fixed: under the trace `promisify(child_process.execFile)` stopped answering a promise (two test files passed alone and failed in the recorder); a script started as a process was recorded a second time as a `require` without its arguments, so a `--help` start read as a run; and so did what a script requires while it is started for its usage. The list of untested scripts in `tests/unit/scripts-catalog.test.js` is empty and stays as the tripwire.

**The pipeline is faster, and its output is the same.** On a 3.2 MB ES module `run_ast_pipeline.js` took 2.9 s and 659 MB; it takes 1.6 s and 420 MB. The inspector was asked for its whole report to read two values of it — whether a string table is still in the file and how many lookups feed on it — and the search for bundles in that report was a third of the time; it is asked for the two values now (`stringTableStatus()`), which take 75 ms where the report took 0.9 to 1.27 s. Comments are placed in one pass over the file instead of one per comment over every list of statements, and the tree no longer carries a line and column on every node (the three places that name a line ask when they need it). The cleaned output is the same byte for byte on all 94 files of the collection and on nine bundles from installed packages (an esbuild-wrapped 3.2 MB module, three builds of an obfuscator, two parser distributions, a formatter's entry file, a bundler's own distribution, a source-map library's distribution).

Smaller:

- the random programs of the property test declared their class twice on one seed (63): a file Node refuses, and the pipeline with it. The shape is drawn once now; 400 seeds through the pipeline: 0 refused, 0 behaviour differences, 0 comment problems.
- every script has a header. 89 had none and the catalog showed "(no header)" for each; each one was written from the script's code (what it reads, what it writes or prints, with which options), and the catalog's list of headerless scripts is empty — and stays, so that a script without one is noticed. Descriptions are shown whole (they were cut at 160 characters, which ended most mid-sentence), and a `<…>` outside code is written as `&lt;` — GitHub swallowed `topic<N>/match<N>` as a tag.
- `check_public_release.sh` answers `--help` too.

Tests 289 -> 300 over the four layers (299 pass, 1 skipped by design in the workspace). Against the 1.9.9 code: the `--help` test fails 3 of 4, the inspector's new test fails 1 of 62 (`stringTableStatus` is not there); the collection comparison, the current-syntax table and the syntax check pass on the 1.9.9 code as on this one — they hold what was measured and fix nothing. On Node 18.20.8, 20.20.2 and 22.23.5 the whole workspace suite passes (292, 292 and 299 of 300; the rest skip: webcrack wants Node 22 or 24, and one skips by design).

What this entry does not say: that "usage only" is a test of what a script does; that the two chunk files compared on their own are compared by more than what they register (they are run for real when the bundle that asks for them is compared); that the 11 build and configuration files are compared at all.

## [1.9.9] - 2026-11-29

### The names the leak scanner bans are no longer in the public tree — in pieces or otherwise

Decided by the owner of the repository after the 1.9.8 entry. Until now the public tree carried, split into string parts, the name of an exercise site and the name of its session cookie — in four test files, in three scripts, and in the leak scanner's own list of patterns (`scripts/check_public_release.sh`, `Makefile`), where six such names stood, each cut into two quoted parts. A reader put the parts together in a moment; the split kept a keyword search from finding them and hid nothing.

What changed:

- **the words are written once**, where the export is made: among the `sensitivePatterns` of the export manifest, which is never exported. Every place that used to spell them in pieces reads them from the private copy when there is one and otherwise manages without:
  - three tests that plant a word to see the scanner flag it, or check a generated file for it — `tests/unit/core-surfaces.test.js`, `tests/property/iron-rules.test.js`, `tests/integration/end-to-end.test.js` — read them from a private helper (`tests/helpers/private-samples.js`); in the public copy, where neither the scanner nor the helper is, they skip, as they did before
  - `scripts/test_scaffold_verbatim_harness.js` and `scripts/validate_replay_delivery_client.js` check against the private words where the workspace has them, against none where it has not
  - `scripts/sample_via_fetch_injection.js` no longer sets a cookie of a name of its own: `--sid` asks for `--cookie-name` too, and says why when it is not given
- **the public scan is two halves now.** The patterns everyone knows to look for — credentials in header form, token shapes, home paths — stay written in `scripts/check_public_release.sh`. The half that names particular targets is handed to the script by the pipeline that exports, as a file of one pattern per line (`JSRO_BANNED_PATTERNS_FILE`), and the release pipeline runs the scan on the exported tree with all of it before anything is committed. In a clone, in CI, the scan looks for the first half and says so: the names are not there to be found, and a tree that must not spell them cannot scan for them on its own.
- **a tripwire in the pipeline**: the distinctive words of the list, read from it, must not appear in the exported tree as a quoted string of their own — the form the earlier hiding took. A tripwire, not a proof: a word cut into unquoted pieces is not seen by it.
- `make release-scan` calls the scan instead of spelling four pieces of its own.
- also, by the owner's decision: the proxy address in the usage example of `scripts/verify_recaptcha_capability.py`, which was the release machine's, is `127.0.0.1:8080`.
- and with the same reason, without a decision asked for: the public release-risk policy (`assets/release-risk-policy.json`) listed three URL path shapes of that site among the content patterns it checks. They are not written there any more; the private scan holds them with the rest of the list.

What stays, by the owner's decision: the history of the public repository, from v1.3.3 to v1.9.8, has the words and — to v1.9.7 — a path of the release machine; it is not rewritten.

Lifted out of the owner's decision, and not changed: the public tree also spells, in eight files of docs, evidence and one decoder, the names of another exercise site and of three commercial sites that the CF triage notes report results on. Nothing in the scanner's list bans those; this entry does not repeat them.

## [1.9.8] - 2026-11-29

### Fixed — the data scan of the review, after v1.9.7 was pushed

Scanning every file of the pushed tree for what belongs to the machine that writes this repository — not only for the words the leak gate bans — found one integration test that held a path of this machine, under a home directory, with the name of a private directory beside it; that name was split into string parts so that the scanner would not read it. It had been in the public repository since v1.3.3 (the 9th of November).

The path is not in the file any more. Where the recorded module is comes from the environment (`JSRO_CASE31_WASM=/path/to/challenge.wasm`), and in the workspace that writes this collection from a helper the export leaves out (`tests/helpers/private-samples.js`); where neither is given, the test skips and says what to set. This test passes on that workspace as before.

What the scan leaves open, for the owner of the repository to decide: the path is out of the files, but **the history of the public repository keeps it from v1.3.3 to v1.9.7** — it goes away only if the history is rewritten. And the public tree still carries, split into string parts, the names its leak scanner bans — in the scanner's own list of patterns, and in tests that hold something against those names. A reader puts the parts together in a moment; splitting them keeps a keyword search from finding the names, and does nothing more. Nothing was changed there in this release.

## [1.9.7] - 2026-11-29

### Three reviews of 1.9.4–1.9.6

Asked to "review it three times" again. Each pass went at the work from a different side; each found real defects. All are fixed here, and the things below are still open.

#### Pass 1 — what was written, against what the repository says

- **two numbers in the 1.9.4 entry were wrong.** The token-scanner comparison was quoted as 103 files / 4,689 tokens; measured again at the commit that was shipped, it is 104 / 4,799 (the last helper had been added after the count). And "where esprima could read 89 / 2,210" came from the notes of the 1.9.3 session: the test of that release prints 84 files / 1,994 tokens. With this release's helpers the comparison covers 105 files / 5,293 tokens. The rule that follows is in the lesson of 1.9.4 already and was not followed: a number goes into a changelog only from a command run on the finished commit.
- **one comment came out twice.** Comparing every cleaned file of the collection with its input comment for comment (not only "is the text somewhere in the output"): astring prints a block's `comments` inside the block, and the list the block stands in prints them in front of it — a comment in front of a block statement was printed twice. It goes in front of the block, on an empty statement of its own.

#### Pass 2 — random programs through the pipeline, and each pass asked what it can remove or reorder

800 random programs built from what the passes touch (one-line functions, tables and writes to them, sequences in every kind of statement list, flattened switch loops, edge values, unique comments), each run before and after cleaning: **2 of 777 printed something else** — `function f0(a, b) { return a + free + b }` called as `f0(x, (free = 9))`: 48 where the file says 54. The rule that let it through checked that the parameters were used in their declared order and that the body did not skip a side; neither stops the body from reading `free` before the argument writes it.

With that found, every rewritten pass was asked the same question. The pipeline of 1.9.6 silently changed what these files do (each is a test now):

| pass | what it did | the language says |
|---|---|---|
| `if-prune` | `if (false) { var x = 1 }` → removed; a later read of `x` became a ReferenceError | the `var` is hoisted: `x` exists, `undefined` |
| `if-prune` | `if (0) { function g() {} }` in sloppy code → removed; `g` became undeclared | sloppy code hoists a `var g` (strict code does not: a file with `"use strict"` at its head, ES modules, a function with the directive of its own) |
| `if-prune` | `if (0) function g() {}` → removed | bound its own way; left as it is now |
| inliners | a table declared **after** a statement that runs was read as a constant | the use before it reads `undefined` or throws (temporal dead zone); a table counts only when it is declared before anything runs |
| `proxy-inline` | `function f(a, b) { return a ?? b }` called as `f(1, notThere)` → `1` | both arguments are evaluated at the call: the ReferenceError is thrown; inlined only with literal arguments, or with names when the body does not skip a side and its other parts write and run nothing. `-x` and `a + b` count as no names (a `valueOf` may run) |
| `empty-prune`, `if-prune` | `; "use strict"` lost its `;`; a branch's `"use strict"` came first | the file, or the function, turned strict; a string that was no directive does not become one — an empty statement is put in front of it |
| `normalize-literals`, `fold-constants` | `function f(undefined) { return void 0 }`, cleaned, answered its argument; `undefined ││ x` folded | `undefined` is a name of its own there; written as `void 0`, and not folded |
| `switch-loop-unroll` | the states were put flat into the function | the cases of one run of a switch share one lexical scope, a new one each run: each state goes in a block of its own now; a name declared in one case and read in another is not unrolled |
| `if-prune`, `switch-loop-unroll` | comments inside a removed branch, or before the switch, were lost | every comment of what goes stays with what takes its place |

Sweeps with the finished tool, the generator covering all ten structural passes: **7,077 more random programs cleaned, 0 with another output, 0 with a comment not exactly once** (1,758 loop unrolls, 4,684 string-array and 6,008 object-map inlines, 1,441 function inlines). 923 seeds of that range made programs the generator itself broke and were not used. A property test now cleans 40 random programs on every test run and compares (`tests/property/pipeline-behaviour.test.js`; the generator is `tests/helpers/random-program.js`).

#### Pass 3 — a stranger's place: wrong command lines

- **the output naming the input wrote the cleaned file over the input, exit 0.** Refused now (usage, exit 2): the same file by another path too.
- `--passes` or `--labels` without a value, `--passes ""`, a labels file that is not there or not JSON, an option nobody knows: all were passed over in silence (all passes ran, or no labels were put in). Each is said now; usage for the command-line ones, exit 1 for a labels file that cannot be read.
- a label that is no identifier (`MY LABEL`, `class`) ended as a tree that did not read back, **and the message blamed the printer**. Refused as usage before anything is done.
- `function_diff.js`: `--top abc`, `--top -3`, `--top 2.7` gave an empty list with exit 0; `--output` without a file wrote nothing and said nothing; an output into a directory that is not there ended in the fs stack; an unknown option was ignored. Each is said now.
- `trace_module_graph.js` given a directory, `extract_module_entry_contract.js` given a directory or a missing file: the fs stack (the second said so in its header). Said now, exit 1.

### Verified

- tests: 258 → **276** at the unit layer (275 pass, 1 skipped by design in the workspace); **289** over the four layers, 0 fail
- against the 1.9.6 code, from a clean checkout, the new and changed tests fail: pipeline 12 of 57, `function_diff` 1 of 6, module graph 1 of 14, the property test 1 of 1
- the collection: 94 of 94 files written as before, and every comment of every file exactly once in the output
- nine bundles from installed packages (not shipped), cleaned by this release's tool as before: each still answers the same as the original to its probe (parse trees, three obfuscations byte for byte, validation answers, a status line)
- public CI on this commit and fresh clones from GitHub: see the release notes of this tag

### Not done

- still open from 1.9.4: writes to a table by a method call are not seen by the inliners; a comment inside an expression waits for the next statement; `sequence-split` splits statements only
- the generator of the random programs makes about a tenth of programs that do not run (it moves a declaration below a use); they are left out, not counted

## [1.9.6] - 2026-11-29

### Fixed — one test helper, found by the Node 24 line of CI on its first run

`the documented chain holds: recover_string_table.js → run_ast_pipeline.js, on real javascript-obfuscator output` was skipped on the Node 24 line of v1.9.5 with "needs webcrack", while seven other tests that need webcrack ran and passed on the same runner.

The test looked for webcrack in the npx cache first, and took a missing cache directory for "not installed" — which it is on every clean clone and every runner. It ran on the machine that wrote it only because an npx cache exists there.

webcrack installed under the repo (`npm install`) is found first now. Reproduced and checked on a clone of v1.9.5 with webcrack in its `node_modules` and a HOME without an npx cache: the v1.9.5 test skips there, the v1.9.6 one runs and passes; with webcrack absent, it skips with its reason.

No script changes.

## [1.9.5] - 2026-11-29

### Changed — CI on Node 20 and Node 24

No script and no test changes in this release: the workflow file does. `.github/workflows/public-release-check.yml` runs as a matrix:

- **Node 20 and Node 24.** webcrack, the engine behind `recover_string_table.js` (an optional dependency), declares Node 22 or 24. On the Node 20 line `npm install` skips it silently, so every test that needs it was skipped — on every CI run since v1.8.5. On the Node 24 line they run.
- **the Python dependency is installed** (`requirements.txt`: curl_cffi). The three tests of `cf_fetch_with_clearance.py` need it and were skipped on every run for the same reason.
- **the scripts catalog is checked** against the recorded evidence, as the release pipeline checks it.

What was skipped on the Node 20 line of v1.9.4, 17 of 261, and what becomes of it: 9 that need webcrack — 8 run on the Node 24 line (the ninth wants a Node outside webcrack's engines, and stays skipped there); 3 that need curl_cffi run on both lines; 5 are skipped in the public bundle by design (two of a generator and two of an exporter that ship with the private workspace only, and one that needs a manifest the bundle does not carry).

Until this release the workflow file could not be pushed from the machine that releases: its HTTPS credential is an OAuth token without the `workflow` scope. The push went over SSH, with the account's own key.

## [1.9.4] - 2026-11-29

### Changed — the AST pipeline reads the syntax of current code

`scripts/run_ast_pipeline.js` is built on **acorn** (parser) and **astring** (printer) now, with estraverse kept for the walk; the three have no dependencies of their own. Until 1.9.3 it was esprima 4.0 and escodegen, which read syntax up to ES2019: of the 94 files of this collection's fixture set, the 1.9.3 pipeline wrote 68, refused 13 for their syntax (every webpack 5 chunk runtime has `?.`, the modern-syntax sources and bundles, one file that starts with `#!`), and **died with a raw stack trace on 13** — ten unminified webpack builds (their comment banners; the trace came out of the comment attachment) and three esbuild-wrapped files. The 1.9.4 pipeline writes all 94.

The same move was made for the other three readers: `recover_string_table.js` (the `--builtin-only` re-print), `function_diff.js` (which also walks each file once instead of each function again inside its parents, and has a header now), and the test helpers that read samples (`tests/helpers/string-literals.js`, the token-scanner differential — compared on every file of the collection now, 103 files / 4,689 tokens, where esprima could read 89 / 2,210).

What the pipeline does now, and how it is held to it:

- **a script first, an ES module when the text has import / export**; a file that is not JavaScript as written is refused with the line and column — acorn has no tolerant reading, as the old parser had. A `#!` line is kept and stays the first line.
- **the printed file reads back as the tree that was printed, statement by statement, before anything is written.** A printer that cannot show a node, or that prints one expression as another, refuses instead. This check was not decoration: on the way to this release it caught a folded `-Infinity` printed as `-1 / 0` on a real 1.7 MB bundle, and a regex literal copied as an empty object on a 526 KB one — neither would have been noticed by a test that runs the file on fixture-size inputs.
- **comments are kept as written**: before the statement, case, block or object entry they stand before; a bundle's banner between a key and its function opens that function (what an unminified webpack build is read by). astring prints a comment trimmed and re-spaced; the comments are put back from the file by their text. The comments of a statement a pass removes travel to what comes next. A comment that stands inside an expression waits for the next statement (not its exact place — a known limit).
- the report on stderr says with which kind of file it worked (`kind`) and how many comments it kept.

New fixtures, built for it: `srcmodern/` (optional chaining, `??` and the logical assignments, class fields and private names, a static block, BigInt, `for await`, regexes with the `d` flag, around the constructs the pipeline folds and prunes) and its two bundles `webpack-5.modern.js`, `webpack-5.modern.development.js` (webpack 5.113, `target: ['web', 'es2022']`), registered in `tests/fixtures/provenance.json`.

### Fixed — found on real bundles once they could be read, and by the first test of each pass

Until now no pass had a sample of its own: the tests ran whole files and compared their output. Each of the twelve has one now, and five passes were found not to do what they were documented to do — two on bundles from installed packages (not shipped), three by their samples:

- **`object-map-inline` printed a member that held an object as `[object Object]` and wrote the file with exit 0.** On the 3.2 MB ES module it produced a file that did not parse. Only primitives are inlined now. And a table written to through a member (`N.k = 2`) was still read as declared: the read answered the old value. Any write to a table's name — through a member or a pattern too — stops the inlining.
- **`proxy-inline` never finished on `f(a)`** — a one-line function called with an argument named like its parameter: the walk re-entered what it had just put in the node's place. **And four such functions deep exhausted the memory** (the 3.2 MB module: 4 GB, 109 seconds; 1.9.3 does the same on any file it could read with that shape). A function is inlined only when each parameter is used at most once, its body is built of calls, members, arithmetic, names and literals (no function of its own, nothing assigned, no `this`, no `arguments`), it does not call itself through another such function, and at the call there are exactly as many arguments as parameters — none spread, none shadowing — and either the parameters are used in the order they are declared with nothing skipped, or every argument is a name or a literal. The same file takes 3 seconds now.
- **`sequence-split`, `empty-prune` and `switch-loop-unroll` never entered a function.** They walked the program, plain blocks and the arms of an `if` / `while`; inside a function — where obfuscators put their sequences and their flattened loops — none of them ran. They walk every list of statements now (function bodies, loops, `try` / `catch` / `finally`, switch cases, static blocks).
- **`switch-loop-unroll` took the next state from the last assignment it saw.** A case that assigns the next state inside an `if`, a `break` or `continue` further down, a state that comes round again, a state variable read elsewhere: the unrolled code would have left by the wrong door. Such a loop stays as it is now, and a sample holds it to that.
- `-(0)` could not be printed ("Numeric literal whose value is negative"; `-0` and `-0` are the same number to `String`). Minus zero stays unary minus on zero.
- `function_diff.js` answered a file with a class field with its parser's stack trace; `escodegen`'s refusal of a negative literal, which v1.8.7 had found and fixed for a result of folding, came back for `-0`.

One fix outside the pipeline, found by the wider token-scanner comparison: **the first line `#!/usr/bin/env node` was read as code** — `/usr/` came out as a regex, and `stripComments` left the line standing. A hashbang is a comment to the scanner now.

### Verified

- tests: 221 → **258** at the unit layer (257 pass, 1 skipped by design in the workspace); 233 → **270** over the four layers, 0 fail
- against the 1.9.3 code, from a clean checkout, the new and changed tests fail: pipeline **25 of 40**, `function_diff` 2 of 6, token scanner 2 of 8
- the pipeline on the collection: **94 of 94 files written** (1.9.3: 68 written, 13 refused, 13 crashed), every comment of every file still in the output; on the 94 files and on the nine third-party bundles the printed text read back as its tree
- behaviour kept: every modern-syntax bundle prints what its source prints; the two chunk-loading sets of webpack 5 (`split-webpack-5`, `runtime-webpack-5` — the runtime is all `?.`) and a development set are cleaned with their chunk files and print what the originals print; each of the twelve passes changes what it should and leaves what it must on its sample (a thirteenth sample holds the loop unroll to what it must leave alone)
- bundles from installed packages, cleaned, each answering the same as the original to one probe per package: esprima's distribution file (the ASTs and tokens of `parseScript` / `tokenize` / `parseModule`; in 1.9.3 the pipeline died on it), source-map's (a generator and a source node), javascript-obfuscator's Node build (the bytes of its obfuscation of one source under three option sets), its CLI build (what it exports) and its browser build (its obfuscation under one option set), a 526 KB test library with four bundles inside esbuild wrappers (what it exports), a 3.2 MB esbuild-around-webpack ES module (the status line it prints for one input; 3.2 MB in, 600 MB of memory, 3 seconds), ajv's browserify bundle (its answers to five inputs)
- public CI on this commit and fresh clones from GitHub: see the release notes of this tag

### Not done

- the inliners take a top-level name for what it was declared as; a write made by a method call (`table.push(…)`) is not seen, and a shadowing declared only in a block *above* the callee's block is not seen
- a comment that stands inside an expression is moved to the next statement, not kept in its place
- `sequence-split` splits only statements: a sequence in the head of a `for`, or in an argument, stays
- CI runs on Node 20 only; the matrix is prepared and needs a credential with the `workflow` scope

## [1.9.3] - 2026-11-28

### Fixed — three reviews of 1.9.2, asked for as "review it three times"

Each pass went at the work from a different side. The first checked what was written against what the repository holds. The second built shapes of real output that had never been built here and let them break the tools. The third took a stranger's place: a clean clone, nothing but the README, files from installed packages nobody here built. Every finding below was found by a sample before it was fixed, and has that sample as a test.

#### Pass 2 — shapes never built here

- **development-mode builds (unminified): the unbundler printed success and wrote a tree Node refused to load.** Module ids are paths (`./srcsplit/lib.mjs`) and the module files took the id's ending — `.mjs` — so Node loaded them as ES modules, where `module.exports` does not exist. Module files are always `.js` now. The inspector also read the chunk asks of such bundles as none: unminified webpack 5 writes `req.e(/* import() */ "lazy-a")`, a comment in front of the id.
- **`runtimeChunk` builds** — the bootstrap a file of its own with no module, the entry an entry chunk file: the inspector said "module map not recognised" and the unbundler refused. Both are read now. A tree registers the entry chunks last: their start-up code runs the moment they are registered and asks for chunks that have to be there already (a hand-run check passed by the luck of alphabetical file names; the test caught it).
- **the token scanner, which every structural tool here is built on.** On a real 1.7 MB bundle with a template literal inside a template's interpolation it ended the outer template at the inner backtick and miscounted the braces after it: the module map's closing brace came out 1,139 characters late and the map was "not recognised as a whole", while the same code cut small bundles as if right. Fixed — templates are stepped over with their interpolations and the templates nested in them; a `/` after the `)` of a nested `if (…)` head and after the `}` of a block is a regex; a value wrapped in parentheses by a second bundler is unwrapped layer by layer; a minifier's numeric keys (`19e3`) are keys. A new test holds the scanner to a real parser on every file of the collection the parser can read, and four bundles of source written to be hard for a scanner (`srct/`) are run like every other bundle.
- **files with several bundles in them** — bundles bundled again, esbuild around webpack output, as a test library installed here has it: the unbundler cut the first bundle and reported done (4 modules, for a 526 KB file). It refuses now, and says how many bundles stand in the file. The inspector counts them (`bundles_in_file`), names esbuild when its helpers are unminified, and lists what is not for the file under `not_offered` instead of offering it.
- **bundles written as ES modules** — webpack 5's `output.module`, or esbuild's `esm` format around a bundle (`import { createRequire }` at the top): the unbundler wrote a `runtime.js` that did not parse, and refused on its own check. An ES-module input gets `runtime.mjs` now, with `require` made for it from `node:module`; the module files stay CommonJS.
- **one webpack bundle inside esbuild's wrapper** is cut (it was refused): the bundle's modules go to `modules/`, the wrapper stays in the runtime as it stands.

Each of these is a real sample in `tests/fixtures/static-toolchain/` that stays: `runtime-webpack-{4,5}/`, `dev-*` (three builds), `srct/` with four `*.scanner*` bundles, `esm-*` (two), `esbuild/` (five outputs, with the script that rebuilds them). The registry of fixtures is complete again: every file under `tests/fixtures` is in `tests/fixtures/provenance.json`.

#### Third-party bundles, read by hand

Found in installed packages, not shipped: esprima's distribution file (webpack 4, 16 modules), source-map's (webpack 4), javascript-obfuscator's three (webpack 5; 665, 347 and 364 modules; the 665-module one a UMD browser bundle with thirteen nested templates), ajv's (browserify, 46 modules), and three files esbuild built around webpack bundles (a 3.2 MB one, and two of 526 KB with four bundles each). With 1.9.2: four cut, three refused, one cut wrongly. Now: the UMD bundle and the esbuild one are cut and their trees behave like them; the files of several bundles are refused with the count. One of them is in the suite as it is installed — esprima's own file: its tree parses a script to the same AST, token by token.

#### Pass 3 — a stranger's place: a clean copy, the README, wrong inputs

- `--out` naming a file, or a tree that cannot be written, ended in Node's own stack trace; a chunk file named twice was taken as two. Each says what happened now, a file named twice is taken once, and a tree that cannot be written whole is taken back off the disk.
- a byte-order mark, Windows line ends and a `#!` line on a bundle were never tried; they work (single files and bundle-with-chunks alike), and a test pins it.
- **two more readings of real bundles that were wrong**, in the "control flow" rule, which v1.9.0 had carried over unread: a parser's `while (true) { … }` with a `switch` further down and a dozen `prototype["delete"] = function () {` made esprima's and a 3.2 MB ES module read as control-flow-flattened. The rule now wants what javascript-obfuscator writes — a piece indexed by a call, a labelled continue, `while (!![])`. And runs of four comma-separated numbers are no longer called a family: the collection has no sample of such a file, so every "yes" was a guess, and the one real bundle it said yes to held a table. The count stays in the report.
- the READMEs showed no command for the unbundler that could be typed as it stood (`main.js <chunk.js> …`). Both carry one now, on the shipped samples, and it is run as written.
- every bundle from installed packages, through a clean copy's tools: nine of ten are answered as they should be; the third of the files-of-several-bundles is the same file as another.

#### Pass 1 — what was written against what is there

The numbers 1.9.2 published held. The READMEs did not, and had not for some versions: they still described the obfuscation detector by six lexical families it no longer has, called the test layers "zero dependency" (three parser packages and an optional webcrack), and carried three different counts of the misdiagnosis patterns (8, M1–M14, and the 16 the reference lists). Both READMEs say what is there now; the English one got an `npm install` step, which it did not have.

### Not done

- `run_ast_pipeline.js` still reads syntax up to ES2019 (esprima 4.0): no file with `?.` or `??` — every webpack 5 chunk runtime has them — can be cleaned by it. Fixing it means a parser and a generator for newer syntax, i.e. new dependencies. Left as the next decision.
- minified esbuild output is not told from any other file (it renames its helpers); esbuild's own wrappers are not cut; a chunk file with several chunk ids or `[factory, deps]` entries has no sample.
- `trace_module_graph.js` matches the alias of an unresolved specifier by stem, loosely: `./lib.js` is handed any file whose name contains "lib". Written down as a known miss in its test.
- CI still runs on Node 20 only.

The suite went from 173 to 224 tests (223 pass, 1 skipped by design on the recording machine). Against the 1.9.2 code, from a clean checkout, the new and changed tests fail: the unbundler's 20 of 36, the inspector's 18 of 61, the planner's 4 of 13, the module graph and entry contract tools' 13 of 13, the token scanner's 6 of 7.

## [1.9.2] - 2026-11-28

### Added — one tree for a bundle and the chunk files it loads

The gap 1.9.1 called the main one in the recover stage. The samples came before the code: a project with two dynamic imports whose modules share one, built with webpack 4.47.0 and with 5.113.0, twice each — with webpack's own cutting (the shared module is copied into each chunk file that needs it) and with `splitChunks.minSize: 0` (the shared module gets a chunk file of its own). Fourteen files, kept as webpack named them.

- `node scripts/unbundle.js main.js <chunk.js> … --out <dir>` cuts the bundle and its chunk files into ONE tree: every module of every file under `modules/`; the chunk files under `chunks/`, cut the same way; a generated `page.js` with what the set needs of a page; a `runtime.js` that registers the chunks before the bundle's own code runs — both webpacks treat a chunk that is on the page by then as loaded, so nothing is fetched and `node runtime.js` does what the whole set did. `graph.json` says which file each module stands in and what each require resolves to.
- each tree is checked against two things: it prints what `node srcsplit/entry.mjs` prints — and so do the original files, once they are given a page. For the second, `tests/helpers/page-shim.js` plays that page: the `<script>` tags the bundle attaches are made to run the chunk files they name. Four sets, four trees; in each, a module of a chunk file requires a module of the bundle and one of another (or the same) chunk file, and both resolve inside the tree.
- what the samples taught while there was no code yet. **webpack 5's default `publicPath` ("auto") reads `document.currentScript` when the bundle starts**, and throws without a document — a tree that runs under Node needs one even with every chunk present. **A module copied into two chunk files is minified twice**: the copies are one module with different text; the tree keeps one and records the others (`copies_differ`, `same_text` per file). **In webpack 4 the ask sits inside a module** (`t.e(0)` in the entry factory), not next to the bootstrap as in webpack 5 — the inspector's `chunk_calls` reads both places now, and chunk ids are numbers as the files write them.
- a chunk file the code asks for that is not given is named, on stderr and in `graph.json` (`missing_chunks`); the tree fails, with a reason, when one is needed — not on a missing `document`. A bundle handed over alone is still refused, now with the command line that takes its chunk files.
- the inspector and the planner offer the unbundler again for a bundle that loads chunks, and say to pass those files.

### Changed — the two scripts the planner names for bundle splitting had no test

- `trace_module_graph.js` follows a dynamic import with a `/* webpackChunkName: … */` comment (missed before), follows a relative `require()`, reports how many files it read and its edges by kind; an entry that does not exist is an error and not an empty graph with exit 0. On a bundle it still sees one file and says so — splitting is the unbundler's.
- `extract_module_entry_contract.js`: dynamic imports with that comment; what a global is assigned is cut where the expression ends (before, on minified code, it ran on to the end of the line); request words are letter-bounded and lower-cased (`assignment` is no `sign`, `ByTagName` is no `yt`; `authorization`, `cookie` and `signature` added).
- twelve cases on real bundles, on trees cut from them, on the ES-module sources and on a tracer graph; what each still misses is asserted too, so that list can only shrink. Both scripts were among the 112 no test started: 110 now, 12 with real-sample evidence (was 10)

### Found, not fixed

- **`run_ast_pipeline.js` cannot read a webpack 5 bundle that has a chunk runtime**: esprima 4.0 reads syntax up to ES2019 and the runtime uses `?.`. Until now that ended in the parser's own stack trace; now it refuses and says why. The pipeline needs a parser and a generator for newer syntax — new dependencies, so it is left as the next decision. `unbundle.js` needs no parser.
- no sample of a chunk with a start-up function of its own (a dynamically imported entry), of CSS or worker chunks, or of webpack `target: node` output.

The suite went from 148 to 173 tests (172 pass, 1 skipped by design on the recording machine).

## [1.9.1] - 2026-11-28

### Fixed — a review of 1.9.0's bundle claims, against samples that did not exist yet

1.9.0 described the inspector and the unbundler as handling "webpack 4 / 5" bundles and offered the unbundler for webpack 4. There was no webpack 4 file and no file that loads a chunk anywhere in this repository — each tool said "NOT verified" in one line, below the claim. Six files were built for this review: webpack 4.47.0 in production and in development mode, and one project with a dynamic `import()` built with webpack 4.47.0 and with 5.113.0, each with the chunk file it emits. The 1.9.0 code, run on them:

- the inspector answered `unknown` for both webpack 4 bundles;
- `scripts/unbundle.js` refused the webpack 4 production bundle. For the development bundle it produced a `runtime.js` that did not parse; its own check before writing caught that (exit 1). The member shape `"./lib.js": (function (…) {…})` had never been run: the cut duplicated its colon. 1.9.0's "its array-shaped map is handled, no sample" was a statement about code, not a result
- for the webpack 5 bundle with a lazy chunk the unbundler exited 0, printed success, and wrote a tree that failed at run time;
- `scripts/plan_static_toolchain.js` planned "webcrack, debundle, retidy" for every bundle — after the 1.8.7 review had measured webcrack returning no bundle for webpack 5 — named two local scripts that no test starts, never named `unbundle.js`, and ranked bundle splitting below three steps that had matched on words in the file.

### Changed

- **`scripts/inspect_obfuscation_family.js`** reads webpack 4 in both layouts (production: the map is the argument of the function that holds the bootstrap, which calls `map[id].call(…)`; development: banner comments, and a comment line between the bootstrap and its argument). It names a webpack chunk file (`(self.webpackChunk=…).push([[245],{829(e){…}}])`) as family `webpack-chunk`, with its chunk ids and module count, and says when a bundle loads chunks at run time (`chunk_loading`) and which it asks for (`chunk_calls`). `esm_modules` is no longer true for every webpack 4 bundle — webpack 4 defines the harmony helpers in all of them, so only calls inside a module count. `startup_requires` no longer lists what the factories require. `next_tools` offers the unbundler for what it handles: a bundle whose modules are all in the file, and a chunk file. Checked on 26 real files now (javascript-obfuscator ×11, webpack ×9, browserify, terser, one rebuilt payload, three plain sources); 8 of its 32 cases fail on the 1.9.0 code
- **`scripts/unbundle.js`** — webpack 4 trees run like their bundles. A webpack chunk file is split the same way, and its `runtime.js` registers the chunk as the file did (same chunk ids and module keys, each module exporting the same). A bundle that loads chunks at run time is refused: exit 1, nothing written, and the message names what it asks for. A module's requires are literal module ids only — before, a call `n(x)` with a variable was listed as a dependency named `x`. 6 of its 14 cases fail on the 1.9.0 code
- **`scripts/plan_static_toolchain.js`** carries what the inspector says to run and prints it first; prints every local script with its evidence from the catalog and every step's third-party tools with what was measured here; lists `unbundle.js` only when the inspector offers it, and puts bundle splitting first for a bundle that is one file. A signal written with capitals is matched as written: `Function(` no longer matches every `function (`. 9 cases, all of which fail on the 1.9.0 code
- `tests/fixtures/provenance.json` registers the six new outputs and what they were built from (43 entries). The fixture README says what each must read as, how they are rebuilt, and what the review found on them. The planner has a header comment (91 scripts have none; 92 before)
- two things 1.9.0 only said are checked now: the locate-stage extractors' known misses are asserted on every bundle, so when one starts reporting an item its line has to go and the list cannot grow; the two evidence numbers quoted in `SKILL.md` are compared with the catalog

### Not done

- **no tree across several files.** A bundle that loads chunks is refused, and its chunk files are split one by one into a tree each. With code splitting as common as it is, that is still the main gap in this stage. *(Since 1.9.2 there is one tree for a bundle with its chunk files — see there.)*
- `trace_module_graph.js` and `extract_module_entry_contract.js`, which the planner names for bundle splitting, are among the 112 scripts no test starts. The plan prints "untested" next to them *(both have tests since 1.9.2)*
- the new chunk samples each hold one chunk of one module. Several chunks, a chunk whose modules require other modules, and chunk files holding `[factory, deps]` pairs have no sample
- not changed: CI runs on Node 20 only. The matrix is prepared and needs a credential with the `workflow` scope to be pushed

The suite went from 131 to 148 tests (147 pass, 1 skipped by design on the recording machine).

## [1.9.0] - 2026-11-27

### Added — a way to see what is actually tested, and tools measured by it

- **every script now shows what the test suite proves about it.** `scripts/trace_script_evidence.js` runs each test file with a tracer preloaded, records which scripts a passing test starts and on what input, and grades them by `tests/fixtures/provenance.json`: *real sample* (run on output of the third-party tool named there), *not from a tool* (run, but only on plain / hand-made / temporary input), *untested*. The scripts catalog prints it as a third column and `scripts-catalog.test.js` pins the untested list — it may only shrink. First measurement, 164 scripts: **10 real sample, 42 not from a tool, 112 never started by a test.** Until now the number was not known; three recover-stage tools had green tests on hand-written samples while recovering nothing on real output. The release pipeline re-measures before every release and stops if a test file fails or the environment cannot produce complete evidence
- 32 inputs under tests/fixtures are registered with their origin: output of javascript-obfuscator 0.27.4 / 2.19.1 / 4.1.1 / 5.10.1, webpack 5.113 (production, development, ESM multi-module), browserify 17, terser 5.51, one hand-written source set, one hand-written imitation, one payload rebuilt from the public packer algorithm (called that, not a capture)
- **`scripts/unbundle.js`** (new): splits a webpack (4 / 5, single chunk) or browserify bundle into one file per module without rewriting a byte of the bundle — each factory is moved verbatim into `modules/`, its place taken by a stub that forwards to the file, so `node runtime.js` does what `node <bundle>` does. webcrack 2.16 returned no bundle for default webpack 5 output in the 1.8.7 review; this is the dependency-free route. Verified on four real bundles: each tree runs and prints exactly what its bundle prints; every module file holds the bundle's own bytes for that factory; the bundle's string literals are shared out between `runtime.js` and the module files, none lost, none added. *(Corrected in 1.9.1: "webpack 4" was written without a webpack 4 sample; the four bundles were webpack 5 ×3 and browserify, and on webpack 4 the 1.9.0 tool did not work.)*
- four locate-stage extractors (`extract_iocs.js`, `extract_request_contract.js`, `extract_request_neighborhood.js`, `extract_tail_contract.js`) are held to what the fixture source contains; what they are known to miss is listed in the test and may only shrink

### Changed — `inspect_obfuscation_family.js` decides by shape

- it used one rule, "more than 500 hex identifiers", with the result that every small obfuscator.io file read `unknown`, and it did not know bundles or eval shells at all; its self-defending counter looked for the word "debugger", which that option never emits. It now recognises the structures each tool emits — the table function and rotation of a javascript-obfuscator string table (with layout and key scheme: plain / base64 / rc4, by the rc4 key schedule, not by a number that appears), the webpack bootstrap `map[id](module, exports, require)` and its module map, browserify's map of `[factory, deps]` pairs, the `eval(function(p,a,c,k,e,d){…})` shell — and answers `unknown` with the list of what it checked. `next_tools` names what to run next
- verified on 20 files: output of four tools (javascript-obfuscator ×11, webpack ×3, browserify ×1, terser ×1), one rebuilt packer payload, and three plain sources — all 20 read correctly, including the plain source that holds an ordinary array of strings. A 127 KB live obfuscator.io file not used for tuning reads as a string table with an rc4 key and self-defending markers, in 0.04 s. One fact learned on the way: webpack 5.9x+ keeps the entry out of the module map and inlines it after the bootstrap — the inspector reports which layout a bundle has. NOT verified: webpack 4, multi-chunk webpack, parcel, rollup; the self-defending marker was seen on javascript-obfuscator 5.10.1 only

### Fixed

- `scripts/run_ast_pipeline.js` crashed on raw obfuscator.io output — escodegen refuses a negative numeric literal, which constant folding made. Negative results print as unary minus now. It also refuses (`--force` to override) a file that still carries its string table and points at `recover_string_table.js`; measured reason: self-defending code that was beautified does not finish when run. Nine tests; the previous build fails four of them
- `scripts/decode_eval_wrapper.js` found a shell only as the exact string `eval(function(` — any other spacing, or `window.eval ( function…`, and it exited 0 having written nothing. The classic shell is now recognised by shape and unpacked by arithmetic (the packer's own algorithm in reverse), so nothing from the sample is executed; other packers still take the vm route. Nested shells peel one per call; nothing to unpack is exit 1 with a reason. `extract_packed_eval_payload.js` names the classic family, its base and dictionary size. Seven tests; the previous build fails five

### Found, not fixed

- **112 scripts are never started by a test.** They include the VM extraction and labeling family, `profile_page_family.js`, `extract_page_contract.js`, `inspect_module_hybrid.js`, `classify_reverse_pattern.js`, `extract_module_entry_contract.js`, `triage_js.sh`. A smoke run on real bundles shows all of these start and return JSON; nothing checks what they answer. The list is in `tests/unit/scripts-catalog.test.js`
- `extract_request_contract.js` and `extract_tail_contract.js` do not report a header written as an unquoted object key, the host of a base URL, or a token literal passed into a header (`extract_request_neighborhood.js` shows all three in context)
- `simulate_vm_slots.js` and `extract_dispatch_adapter_contract.js` exit with a raw stack trace when the input is not the JSON they expect
- no real HTML page is a fixture: the two page tools have only the hand-written example page
- the eval-packer payload is rebuilt from the public algorithm, not captured from a site; there is no webpack 4 sample and no multi-chunk webpack sample. *(Both exist since 1.9.1. Run on them, the 1.9.0 tools did not hold up — see there.)*

The suite went from 71 to 131 tests (130 pass, 1 skipped by design on the recording machine).

## [1.8.7] - 2026-11-27

### Fixed — a review of 1.8.5 and 1.8.6: what the record got wrong

- **the 1.8.6 entry below was rewritten.** As published it named a missing `rg` as the cause of the red CI and spoke of "27 runs across eight releases". A review replayed the release check for every tag from v1.3.4 to v1.8.6 under CI's conditions, and neither the cause nor the numbers held: the `rg` calls never failed a run, the runs were 25, and the releases 25. The entry now carries the replayed causes
- the README's feature list still called the dependency-free decoder "immune to obfuscator.io v4 proxy variants" — the claim 1.8.5 removed from one place and missed in another. Gone
- 1.8.5 repeated an older documentation line that had never been checked: that `webcrack` unpacks webpack bundles. Measured on bundles built for the review: webcrack 2.16 unpacks a browserify 17 bundle (3 modules), and returns **no bundle** for a default webpack 5.113 build — production and development mode alike. webcrack is used here for string tables; the documentation no longer offers it as an unbundler
- 1.8.5's Node 20 note said `npm install` "skips" webcrack after "51 packages". Precisely: webcrack and its native part are not installed and no version of npm warns — with npm 11 the clone still received 51 packages from webcrack's own subtree, CI's npm 10 installs only the 5 that are needed
- the same review ran the rest of the recover stage over real samples and found more that does not hold up; that is work for the next releases, listed in the project notes rather than fixed here: the obfuscation-family inspector answers `unknown` for obfuscator.io output under 500 hex identifiers, and the AST pipeline crashes on raw obfuscator.io output instead of saying "decode the string table first"

### Fixed — the tools

- `scripts/recover_string_table.js`: a value-taking option with no value (`--output` last on the line) recovered the table, exited 0 and wrote no file. It is a usage error now (exit 2)
- `scripts/decode_string_array_runtime.js`: `--max` with a non-number ended in "answered no index". It is a usage error now (exit 2)
- `scripts/check_public_release.sh`: when the release-risk gate rejects the tree, its report is printed. For 25 runs that report went to `/dev/null` and a red run left nothing to read

### Not changed

CI still runs on Node 20 only, so the webcrack-backed cases are skipped there (62 cases: 46 pass, 0 fail, 16 skipped — 7 of them those cases, 3 needing `curl_cffi`). A second CI line is prepared; a push that changes a workflow file needs a credential with the `workflow` scope.

## [1.8.6] - 2026-11-27

### Fixed — CI had been red for 25 runs

- looked at GitHub after pushing 1.8.5 and found the check failing. The last green run was on 2026-11-09; the 25 runs after that — every release from v1.3.4 to v1.8.5 — failed at the same step, `scripts/check_public_release.sh`. Nothing in those releases broke the repository's content; the script that guards it did not get to say "passed" once
- the causes were established afterwards by replaying the check for every tag under CI's conditions (clean checkout, `npm install`, Node 20, no ripgrep) and are not the ones this entry first carried (see 1.8.7):
  - **v1.3.4** — the strict release-risk gate rejected `references/header-fingerprint-tokens.md`, a methodology note added that day, because its *name* contains "token" (the rule `suspicious_fixture_names`). A filename heuristic, never a leak. Allowed by path from v1.4.0 on
  - **v1.4.0 through v1.8.5, 24 releases** — the same gate, run over the tree's untracked files, was handed everything `npm install` had just written into `node_modules/`. That folder was not in `.gitignore`, so after CI's install step it counted as unexported files, and the rule `dependency_install_artifacts` flagged it (`medium`, exit 1 under `--strict`). The script sends that command's output to `/dev/null`, so the CI log showed an exit code and nothing else
  - **v1.8.6** — passes
- `node_modules/` is in `.gitignore` now and excluded from the scans
- `rg` never failed a run: its three calls sat in `if` … and `|| true` positions and the script carried on. What they did was worse in kind. The CI image has no `rg`, so the sensitive-content scan **ran as a no-op in every CI run — in the green ones before 2026-11-09 as well**. It is `git grep` over the tracked files (hidden ones included, which ripgrep skipped) and `grep` over the untracked ones now, and it runs there. Checked on a clean copy: a home path planted in a tracked file and an access token planted in an untracked one are both rejected; the same under `tmp/` or `node_modules/` is not
- why the release pipeline did not see the 24: it does run this script (`make check` → `validate`), but in a tree that has no `node_modules` of its own — its dependencies resolve through an ancestor folder on the release machine, so the untracked-files gate had nothing to look at. `scripts/make_release.sh` (private workspace) gained a **CI rehearsal** before any push: a clean copy of the export → `npm install` → the release check with ripgrep off `PATH` → the test suite. Either it passes on the clean copy or the release stops. Under those conditions 1.8.5 fails at the gate above and 1.8.6 passes
- CI on this commit: **success** — the first green run since 2026-11-09 (62 cases: 46 pass, 0 fail, 16 skipped with reasons)

Not changed here: CI still runs on Node 20 only. A second line on Node 24 — the line webcrack is built for, without which the webcrack-backed test cases are skipped — is prepared, but publishing it needs a credential with the `workflow` scope.

## [1.8.5] - 2026-11-27

### Fixed — webcrack was never absorbed, and the string-table tools did not work on real output

- asked whether this skill had absorbed webcrack. It had not: the name stood in 11 lines of documentation, a few data files and a "webcrack FIRST" routing hint — 23 mentions in all — and no script, test or dependency used it. The in-house tool those documents sent people to instead, `scripts/recover_string_table.js`, had never recovered a string from real output. Measured on the previous release: six files produced by javascript-obfuscator (0.27, 2.19, 4.1, 5.10; plain table and hardened) and one live 127 KB bundle — **0 strings recovered on all seven, exit code 0, and an "output" file written** that was the re-printed input. It had no test and no fixture. Its built-in pattern matching wants a layout none of those obfuscator releases produces
- correcting the record: the 1.7.2 entry below says "webcrack/kuizuo absorbed as dependencies (conflict)". That was not true. Neither was a dependency; js-deobfuscator is a second-opinion row in a documentation table and stays that way. From this release webcrack is a dependency and an engine, and the evidence file counts it as absorbed from here, not retroactively

### Added — `recover_string_table.js` runs on webcrack

- webcrack is now an optional dependency (`optionalDependencies`, MIT) and the tool's engine, required as a library. Measured with webcrack 2.16.0 on Node 24: javascript-obfuscator 2.19 / 4.1 / 5.10 output — plain string table, and rc4 + rotation + control-flow flattening + dead code + self-defending — and the live 127 KB bundle all come out with every lookup replaced by a literal (14 KB back to 390 B against a 334 B source; the live bundle 127,000 B to 4,630 B, 1,024 lookups to 0), and **the output runs and prints what the sample prints**
- what it refuses, and says so: the 2019 layout (javascript-obfuscator 0.27) is left as it is, and a half-finished webcrack pass is detected by the placeholders it leaves behind (its own markers `__STRING_ARRAY__`, `__DECODE_n__`) instead of being handed over as a recovery
- exit codes mean what they say: 0 is a recovery, or "this file has no string table"; 1 is a string table present and nothing recovered — **no output file is written** and stderr names the reason (webcrack missing, on a Node it has no native build for, unable to finish, or disabled by flag); 2 is usage
- `--builtin-only` keeps the older dependency-free pass. It matches a layout no real obfuscator output has (it is tested against one hand-written sample so the path cannot rot), and it evaluates the sample's own table code in Node's `vm`, which is not a security boundary. Nothing runs sample code in `vm` by default any more; webcrack evaluates inside isolated-vm
- cost of the dependency: about 40 MB and 32 packages after `npm install`. `npm install --omit=optional` skips it, and the tool then exits 1 with the install hint instead of pretending
- webcrack 2.16 declares Node 22 or 24. On Node 20 `npm install` **silently skips it** — measured on a fresh clone: 51 packages, no warning — and the tool then exits 1 saying webcrack is not installed and which Node lines it is built for. CI runs on Node 20 only, as before: there the recovery cases are skipped with that reason and everything else runs (fresh clone on Node 20: 62 cases, 50 pass, 0 fail, 12 skipped). A second CI line on Node 24 is prepared but was **not published** in this release: the credential this repository is released with has no `workflow` scope, and GitHub refuses a push that changes a workflow file without it. So the recovery cases were verified by hand on Node 24 instead — fresh clone, `npm install` (12s, 40 MB), 62 cases: 56 pass, 0 fail, and the 5 recovery cases executed

### Fixed — `decode_string_array_runtime.js` decoded nothing on real output either

- the README called this tool "v4-immune". Tried on real output it found no lookup: the pattern meant to match `function NAME(a, b)` demanded a doubled "(" and so only ever matched `NAME = function (a, b)`, the form of its hand-written test samples. Its tests had been green throughout. Now: function declarations are matched; the table function that wraps the array (every release from 2.x on) is followed; the dump starts where the table starts instead of at index 0, where real tables throw
- it no longer runs the program. It used to execute everything up to the lookup — the sample's own top-level code included. It now runs only the top-level statements that name the array, its wrapper or the lookup, and refuses a table it cannot isolate from the program (the live bundle above: "103 KB of other code share top-level statements with it")
- rc4 tables are refused by behaviour, not by guessing at code shape: the same index is asked under two keys in two fresh sandboxes (one sandbox would not do — the lookup caches by index). The second key must not repeat the first, because "k" and "kk" are one RC4 key. Measured: 5 of 5 rc4 files refused, nothing printed
- measured, dependency-free on any Node: plain-string tables from 0.27.4 / 2.19.1 / 4.1.1 / 5.10.1 and base64 tables from 2.19.1 / 4.1.1 / 5.10.1 — every string of the source (three characters and up; the obfuscator leaves shorter ones inline) is in the dump. The 2019 layout that webcrack cannot finish is among them, so the two tools now cover each other's gap

### Added — real obfuscator output as fixtures, and tests that fail on the old code

- `tests/fixtures/recover-string-table/`: six obfuscator outputs built from one source, the source itself, and one hand-written legacy-layout sample that is labelled as such. `tests/fixtures/decode-string-array-runtime/`: nine outputs from the same source, with their configs. Regeneration steps are in the READMEs
- 26 cases. The invariant that ties them: an output file exists only on exit 0, and whenever it exists it has fewer lookups than the sample, carries the source's string literals and no others, and prints what the sample prints
- the tests were run against the previous releases' code to make sure they can fail: the old `recover_string_table.js` fails 14 of 14 runnable cases, the old decoder 11 of 12 (the twelfth only checks the fixtures)

### Changed

- routing and descriptions in `README.md`, `SKILL.md`, `jsro-deobfuscate`, the cookbook, the toolchain and setup notes: string tables go through `recover_string_table.js` first, `decode_string_array_runtime.js` for plain/base64 tables without webcrack. "v4-immune" is gone
- `package.json`: version kept equal to the release from now on (it still read 0.1.14 while releases passed 1.8; the release script now syncs it)

What this does not change: rc4 tables and tables nested inside a program's own wrapper need webcrack, and so a Node it is built for; webcrack is third-party and the tool follows whatever its current release does; everything here was measured on macOS arm64, the webcrack path on Node 24, and CI has no Node 24 line yet — it cannot confirm that part until a workflow change is pushed with the right scope.

## [1.8.4] - 2026-11-27

### Added — a first-time user can actually follow the route (dry run on a fresh clone)

- asked whether somebody else could use the skill to fetch these PDFs, and dry-ran it as a first-time user on a fresh clone of the public repo. Triage worked out of the box. The clearance step stopped at "cfsolve binary not found" with no hint of where to get it, there was no Python dependency manifest, and nothing in the package could fetch the remaining URLs with the harvested clearance
- `scripts/cf_fetch_with_clearance.py` (new): fetch the other URLs of a zone with a clearance harvested by `cf_clearance_harvest.py`, over plain HTTP. The cookie and the User-Agent are read from the harvest file, bytes are written as read, a transport hiccup is retried, a URL from another host is refused (a clearance is issued per zone), and a challenge page stops the run with exit 3 instead of hammering the site
- `cf_clearance_harvest.py`: `--profile` is optional (defaults to the solver's bundled profile); `CFSOLVE_DIR` points the tool at a solver checkout once and it finds the binary and the profile from there; the missing-solver message gives the full acquisition steps instead of one line
- `requirements.txt`: the Python dependency (`curl_cffi`), until now mentioned only in prose
- `references/cf-gate-triage.md` now opens with a step-by-step recipe: triage → harvest → fetch → audit
- end to end on the fresh clone, using nothing but the exported package and a solver built from scratch inside that clone: triage → L2; solver build 161s; steps 2-3 under the audit → **PASS**, 98 samples over 30s (process tree `{bash, challenge, python3}`, external port 443 only); six PDFs fetched, byte-identical to the earlier runs

What this does not change: the solver is third-party and not bundled, it breaks each time Cloudflare ships a challenge build, a clearance only lasts as long as the site allows, and all of it was verified on macOS arm64 from a single network.

## [1.8.3] - 2026-11-27

### Added — the zero-browser claim gets its own audit

- `scripts/audit_browser_free.py`: run a command and report whether any local browser took part. It samples the subject's process tree (ps) and TCP table (lsof) for the command's whole lifetime and fails on a browser engine executable in the tree, browser-automation flags on a command line, or a loopback TCP connection (debug ports live on localhost). The report carries the sample count, duration and the subject's exit code; **a subject that exits non-zero is INCONCLUSIVE, never a pass** — a flow that never completed proves nothing about itself. `--report <file>` yields a machine-readable report, separate from the subject's own stderr
- 6 tests: a pure computation passes; an automation-flag child, a loopback connection, and a REAL headless Chrome started by the subject all fail; a failing subject is INCONCLUSIVE; empty usage is an error

### Fixed — the scripts catalog had never actually worked

- `audit_browser_free.py` did not show up in the catalog, which exposed three old defects in the generator: it only indexed `.js`; its matcher required the FILE to start with `//`, so the shebang on line 1 hid every header and all 148 entries read "(no header)"; and it listed five scripts the export skips while omitting all nine `.py` and eight `.sh`. Rewritten — js/py/sh indexed, shebang-aware, export skip list applied, `public/scripts` included: the catalog now equals what the bundle ships (161 entries)
- 66 entries carry a real description (it was zero): one-line headers added to the 12 `.py`/`.sh` scripts that had none and to the 25 scripts already described in the README quick-reference. **95 older `.js` scripts have no header and still read "(no header)"** — pinned by a unit test as a known list that can only shrink
- the public `make check` now fails when the catalog is stale
- why it went unnoticed: every release log printed "catalog regenerated" and the freshness gate only compared the file against the generator's own output — a generator producing an empty catalog passed, because both sides were equally empty. The new test checks content (coverage, described-entry count, the headerless list) instead

### Changed

- the production-site L2 run is now audited rather than merely asserted: **PASS**, 83 samples over 25s — process tree `{python3, challenge}`, no engine, no automation flag, no loopback peer, external peers on port 443 only. Three independent runs cleared the site and returned byte-identical PDFs each time
- attribution stated plainly in the reference: the challenge solver is the third-party cfsolve and its "real browser" answers are a recorded profile replayed by code; this repo contributes the triage, the harvest/replay tool, the binding-rule verification and the audit
- delivery principle (both SKILL.md versions): when a zero-browser claim carries weight, prove it with the audit instead of asserting it

## [1.8.2] - 2026-11-27

### Fixed — `cf_clearance_harvest.py` on its first production target; first L2 evidence from a production site

- fixed: `--json --replay` printed a status line into stdout after the JSON, so the output could not be parsed by a program (only spotted on first real use — the earlier check only eyeballed the tail); status text now goes to stderr
- fixed: `--replay` reported `len(resp.text)` as the body size, which is wrong for binary resources; it now reports raw bytes
- **first verified L2 on a production site**: an international court's site serving public judgment PDFs behind a path-scoped managed challenge with its own production sitekey. `cf_gate_triage.js` verdict L2 correct; cfsolve cleared it in 14-27s (5 of 7 attempts — two early attempts against the home page timed out and two later retries passed); the clearance replayed from plain-HTTP curl_cffi; 6 PDFs downloaded complete (85/44/44/163/3/3 pages, byte lengths equal to `content-length`, `qpdf --check` clean on five, two benign in-file stream warnings on the sixth)
- two lessons recorded: challenge rules can be **path-scoped** (on the proxy exit the home page was released while the file URLs stayed challenged), so clear against a URL that is actually challenged; and **solve with cfsolve, download with a normal HTTP client** — its CLI saves the cleared response decoded as text, and that copy of a PDF fails `qpdf --check`
- the standalone-Turnstile entry stays partial: the widget inside a production challenge page is now covered, but no production form-embedded widget has been tested

## [1.8.1] - 2026-11-27

### Changed — Cloudflare claims re-verified against live targets: one retraction, three downgrades, one broken path repaired

Asked "what can it actually solve on Cloudflare right now" and re-tested every claim instead of quoting the docs. Four of them did not survive:

- **RETRACTED — "`cf_clearance` is TLS-stack-bound" (published in 1.6.0).** It is false. Controlled re-test on the same target: no clearance → 403 challenge; clearance + the profile's exact User-Agent → 200 from curl_cffi with safari AND chrome fingerprints; same clearance from another exit IP → 403; clearance + a UA differing only in the version token → 403. The binding is **(exit IP, User-Agent)**. The 11-19 experiment had a hand-typed UA (`Version/26.0`; the profile says `Version/26.6.3`) — recorded as misdiagnosis **M15 (hand-transcribed inputs poison the conclusion)**, now first in the triage order. The wrong claim had also told users to "harvest on the solver's stack"; that is withdrawn — plain HTTP from any client works after acquisition
- `scripts/cf_clearance_harvest.py` (new): solves a challenge page with cfsolve and returns the clearance with the UA parsed from `profile.json`; `--replay` fetches the protected page over plain HTTP to prove the pair holds (live: collected, replayed 200)
- **L2 challenge page — the vendored solver was silently broken.** The binary built from the 11-17 upstream commit failed 0/2 today ("challenge did not complete after the interaction POST", on both direct and proxy exits; probes 40 → 38). Upstream pushed `3d2f67e fix for new build` on 11-26; a rebuild cleared **5/5** on two demo sites, plus two more runs through the shipped tools. Build drift is now an observed operating condition: run the verifier before relying on it, rebuild on CF build changes (~2.5 min)
- **L1 downgraded: no current success.** The single recorded pass (11-19) had drifted site-side within two days; today stockx and depop both still return 403 after the curl_cffi upgrade (0/2). The triage verdict remains accurate; the residential-IP rung is untested
- **L2b Turnstile downgraded to partial.** The tokens were issued on Cloudflare's official TEST sitekey (`3x00000000000000000000FF` = "Forces interactive challenge"). That proves the protocol handshake for the current build, not a production sitekey's scoring. No production widget has been tested
- `cf_gate_triage.js` no longer reports a 404 / origin error as "L0": such statuses are now `NON-GATE` (a missing demo page was being presented as "no gate"); route text for L2 corrected
- stale rows synced: hcaptcha passive (**not passed** — 4 of 5 legs live, the behavior scorer rejects), recaptcha v3 (token issued, **score never verified** — a token is not a passing score)
- capability-truth score re-graded against one standard (a gate counts only with server-acceptance evidence): gate coverage 100 → 68.8, **total 89.6 → 85.0**

## [1.8.0] - 2026-11-27

### Changed — hcaptcha passive: completion matrix exhausted, work order precise

- every quick path disproven by live test: SDK-solve-without-options, naive motionData, 280-point bezier motionData, and **href-bound `n`** (hsw called with the article's exact options shape) all receive the IDENTICAL `{"success": false, "error-codes": []}` scorer verdict — the rejection is invariant to everything except genuine vmdata, confirming the cross-check hypothesis
- verified no public project ships the parent-page executor (CircuitSavage = crypto only, zero postMessage modeling in its polyfill; QIN2DIM all tags = LLM/browser era; GitHub-wide = nothing) — the article's `parent-manifest.cjs` remains private
- the remaining work order is recorded precisely in `references/hcaptcha-passive-route.md`: jsdom + real login HTML + real api.js, model the iframe postMessage boundary (checkbox-ready → site-setup → checkbox-loaded → checkbox-selected `{action:"mouse"}` → capture `create-challenge.contents.{manifest,vmdata}`), feed vmdata to BOTH hsw and motionData — a dedicated-session build

## [1.7.9] - 2026-11-27

### Changed — hcaptcha passive: final leg bounded honestly (4/5 live; the wall is the behavior scorer)

- end-of-day status: transport, config, `n` (SDK, 0.5s), and wire encoding all live-verified; the passive pass itself NOT achieved — getcaptcha answers `{"success": false, "error-codes": []}`, and an EMPTY error-code failure is the scorer's "insufficient evidence" verdict (format/`n` faults return specific codes)
- two synthetic motionData attempts scored identically (6-point naive; 280-point bezier with jitter + real time distribution) — the grader checks deep consistency, most plausibly the **vmdata cross-check**: genuine vmdata feeds both `hsw()` (into `n`) and motionData; a matching pair we do not yet produce
- the recording-oracle walls are recorded too: the target's auth0 layer rejected the REAL browser while curl_cffi passes (inverted-fingerprint case), and a Fetch-injected hostpage rendered the widget but cross-origin iframe click routing never fired the flow
- remaining paths, in effort order: parent-page executor on the real api.js (genuine manifest/vmdata) → per-frame execution contexts for the injected oracle → stealth-browser HSW run as recorder

## [1.7.8] - 2026-11-27

### Added — HSW warm-up SOLVED: a usable project exists, and the chain now reaches the last mile

- the environment-warm-up blocker is solved by absorbing `CircuitSavage/hcaptcha-hsj-hsw-reversed`: a working HSW execution environment (preconfigured Node+jsdom runtime) plus the reversed crypto — n-token cipher solved as AES-256-CTR (`iv‖be32`), six build-static keys with a refresh workflow, documented wire formats, and an `HSWBridge` SDK
- hands-on: `HSWBridge.solve(fresh_c_req)` produced a **live 13k-char `n` in 0.5s** on a challenge we minted seconds earlier; our assembled getcaptcha (MessagePack `[cJSON, ExtType(18, encrypted)]`, article format) returned **HTTP 200 with a rotated challenge — not a format rejection**: wire encoding and `n` accepted
- the passive-pass remainder is now precisely one thing: **realistic motionData/vmdata** (the article's parent-page executor leg); alternatives recorded for it — the wasm deobfuscator for understanding, and running HSW in a stealth browser as a motionData-recording oracle

## [1.7.7] - 2026-11-27

### Changed — hcaptcha passive route: from documented (L1) to HALF-CHAIN LIVE-REPRODUCED

- hands-on reproduction against the live target: request ① login HTML with the documented container + sitekey ✓, request ② checksiteconfig exact config shape (`c.type=hsw`, `enc_get_req`, JWT-shaped `c.req` with `l`/`i` claims) ✓, request ③ 1.63MB HSW download whose SHA-256→SRI matched `claims.i` **byte-for-byte** ✓ — the article's protocol claims are real (those legs now evidence level 3)
- execution leg partial: the original HSW injects into iv8, `window.hsw` is callable and returns a Promise, and the debug access log shows the PoW wasm actively decoding (1400+ atob calls, WebAssembly instantiation, probes on permissions/connection/devicePixelRatio/plugins) — but `n` did not resolve: the HSW waits on environment warm-up state (incl. the recorded canvas-trace consumption) that we have not built. Remaining work scoped honestly: parent-page executor (motionData/vmdata) + warm-up build + getcaptcha submission

## [1.7.6] - 2026-11-27

### Changed — hcaptcha reclassified: the passive route is a protocol gate (our blocked premise was wrong)

- a full-chain field walkthrough (no-image flow on a large airline login) corrects our own family table: hcaptcha is NOT uniformly a perception gate. The **passive/no-task flow is request-replay + verbatim HSW execution** — five requests on one curl_cffi session: authorize→login-HTML, checksiteconfig (`c.req` JWT carrying HSW path+SRI), SRI-verified HSW+api.js fetch, three local engine calls (parent-page executor → motionData/vmdata; `hsw(c.req,opts)` → proof `n`; MessagePack + `hsw(1,bytes)` encryption), getcaptcha with `[cJSON, ExtType(18,encrypted)]` body → `pass:true` + `P1_` token (120s TTL). No CV, no paid service
- absorbed as `references/hcaptcha-passive-route.md` (protocol structure, success predicates, mapping onto our verbatim/two-shell/page-truth doctrines, and where pyv8c/iv8 slot in — iv8's API-access logging is the natural tool to discover HSW's env dependencies); family table splits hcaptcha into passive (protocol) vs image-task (perception); evidence matrix updated — level 1, honestly not yet reproduced
- incidental: WeChat article walls (environment-anomaly interstitial) yield to a real-Chrome CDP fetch — the article about bypassing gates was itself behind one

## [1.7.5] - 2026-11-27

### Changed — the new engines are now WEAPONIZED on a real obfuscated target (and one claim corrected)

- iv8 debug-mode ran the recorded spiderbuf corpus file (obfuscator-v4 + site second-layer) end-to-end with an offline-injected contract: **one run auto-produced what previously took webcrack + manual source reading** — the target's full probe sequence (navigator.webdriver x40, plugins, mimeTypes, languages) grepped straight from 435k API-access log lines, and the complete POST contract (`{p: <token>}`) captured by netLog; the offline replay loop closed with resources-injected responses
- honest correction: pyv8c's "V8 Inspector from Python" was our hands-on claim — the Inspector exists in the pyv8 native layer (documented), but the sync_api exposes no debugger entry, so debugger-in-sandbox for pyv8c is downgraded to documented-not-verified; iv8's debug-mode access logging is the verified in-sandbox observability today

## [1.7.4] - 2026-11-27

### Added — iv8 absorbed: the reverse-workflow execution engine (third option, live-probed)

- iv8 (C++-native BOM/DOM on V8, pip wheel py3.9-3.14) passes the same full calibration card as pyv8c (document.all [[IsHTMLDDA]], native-masked constructors, eval-this, plugins 5/mimeTypes 2, Worker/WebSocket) — and adds the reverse-workflow weapons pyv8c lacks, all verified hands-on: **debug-mode API-access chain logging** (the M-family environment-probe diagnosis, built in — 207KB access log from a five-line probe snippet), **logical time** (sleep(5000) completes instantly), `debugger;` neutralized, `netLog` intercepted-request inspection (request-contract capture built in), `hookNative`/`wrapNative`, offline-by-default XHR/fetch with `add_resource` replay injection, per-Isolate threading with GIL released
- execution-surface ladder is now a two-engine rung with a recorded selection guide: pyv8c (standard Inspector debugging, newer IDL, active) vs iv8 (probe-hunting, logical-time determinism, offline contract replay, threading); caveats noted — community/Pro split, quiet since 2026-10-13, macOS author-untested

## [1.7.3] - 2026-11-27

### Added — pyv8c absorbed as execution rung #3 (live-probed with our calibration cards)

- pyv8c (real V8, Chromium-154 IDL baseline, deterministic Python BOM/DOM, pip single wheel incl. V8, CPython 3.12+) evaluated hands-on: **every recorded jsdom gap probe passed in one shot** — document.all [[IsHTMLDDA]] correct, constructors native-masked (M5), eval-this===window (M4), plugins=5/mimeTypes=2, Worker+WebSocket native — the full M4/M5/M5b family that jsdom stubs for
- bonus capabilities recorded: **V8 Inspector from Python** (breakpoints inside the delivery sandbox — closes the debug-in-Chrome/deliver-in-Node context gap), deterministic frame clock (M1/M3/M6 discrimination), local-Chrome reference tooling matching our calibration-oracle recipe
- execution-surface ladder updated in env-rebuild-recipes: Node vm → jsdom → **pyv8c** → real-Chrome-oracle; caveats noted (younger project, interfaces-present ≠ implemented, env-profile/IDL mismatch warning expected)

## [1.7.2] - 2026-11-22

### Changed — comparator set to 15: reverse-skill category and the obfuscator ecosystem now represented

- added five (anonymized T1-K..T1-O): the broad-spectrum security/RE skill router (45k★, same shape as us — 44 routing rules, 45 modules, 221 claimed regression cases), an app-clone reverse skill pack (10k★), a game-modding reverse suite (9.8k★, very active), an Android APK-RE skill (8.8k★, adjacent domain we explicitly exclude), and the JavaScript obfuscator itself (16k★, protection-side head included as the difficulty yardstick with an explicit category-mismatch note)
- the reading moved where it should: the 45k★ same-shape router takes the top-comparator spot at **33.4** (its 221 claimed regression cases score fully on self-regression) — evidence the rubric rewards genuine strength, not just our own shape; SELF stays 89.6, best comparator now 33.4
- ob-ecosystem exclusions recorded for cause: webcrack/kuizuo absorbed as dependencies (conflict), synchrony/ben-sb below head threshold, de4js not a repo ecosystem

## [1.7.1] - 2026-11-22

### Changed — comparator set expanded to 10 true head projects

- added five head comparators across the adjacent categories that matter to users choosing a tool: LLM-era crawling infrastructure (206k★), open-source LLM crawler (87k★), web-scraping framework (26k★), stealth browser build (12k★), classic stealth driver (13k★, unmaintained) — anonymized as T1-F..T1-J
- reading unchanged in shape: SELF 89.6 vs best comparator 32.1 (the single-family request-level CF solver); the new heads land at 13.5-22.6 — highest on adoption and freshness (they are the most-used and best-maintained projects in the space), lowest on solve record / failure knowledge / self-regression (none publish verifiable target-solving evidence or capability regression)
- rejected for cause: tls-client (2k★) and synchrony (1.3k★) below head threshold; PyPasser excluded as an absorbed dependency (conflict of interest)

## [1.7.0] - 2026-11-22

### Added — capability TRUTH scorecard: capability measured by evidence, not repo completeness

- the completeness scorecard (structure) happily prints 100/100 and says nothing about skill; the new truth scorecard scores **what was actually done**: 10 capability-weighted dimensions (solve record 25%, gate coverage 15%, pure delivery, failure knowledge, blind self-regression, evidence integrity, engineering safety, absorption, adoption at a deliberate 5%, freshness)
- every point traces to an evidence entry with a **level** (live-verified / corpus-verified / doc-claimed / none) — comparators score on the same rubric from their public record, plus our hands-on evaluation where marked (comparator IDs anonymized in the public bundle; corrections welcome via issues with verifiable evidence)
- **evidence decays**: live gate evidence loses a level per 30 days without re-verification (corpora at half rate; the 2-day site-side expiry of a recorded L1 case is encoded as an explicit invalidation that scores 0 but stays listed — negative results are part of the truth)
- first reading: SELF 89.6 vs best comparator 32.1 — with SELF scoring BELOW every major comparator on adoption (43 vs 85), because stars are not skills and the weights say so
- `node scripts/generate_capability_truth_scorecard.js [--json] [--markdown out.md]`; 4 unit tests pin the model schema, decay math, doc-claim scoring caps, and public anonymization

## [1.6.3] - 2026-11-21

### Changed — dependency-health round: three live-verified negative/positive facts

- **Node has no L1-capable impersonation client (yet)**: got-scraping (apify, header-generator + http2 fingerprint) live-tested against both recorded L1 targets — 403 on each. The L1 bar is TLS-level; the matrix now says so explicitly (stay on curl_cffi for L1)
- **curl_cffi 0.13 → 0.17 verified chain-identical**: the recorded c14 three-gate chain reproduced CPC 34.14 on both versions; rolled the main env back to 0.13 because yfinance pins <0.14 — upgrade when that pin moves
- **L1 evidence is time-bound**: stockx accepted the 0.13 chrome impersonation on 2026-11-19 and rejected the identical client two days later (site-side tightening, confirmed on both versions) — the matrix gains a drift rule: re-triage before reusing any L1 verdict
- toolchain: js-deobfuscator (kuizuo, 1191★) recorded as the SECOND-OPINION deobfuscator — same-sample parity with webcrack on the recorded v4 corpus file (both recover the main logic)

## [1.6.2] - 2026-11-21

### Changed — ecosystem re-scan absorbed, two gate classifications corrected by live tests

- **PyPasser absorbed and live-verified** (631★, MIT): GeeTest v4 **wire solver** cleared the official adaptive demo in 2.6s over pure HTTP (full lot/pass_token/captcha_output tuple), and the reCAPTCHA **v3 anchor forge** produced a real response token in 0.9s. Two family-table classifications are corrected by these tests: reCAPTCHA v3 is a **score gate** (protocol-forgeable, NOT a perception gate — only v2 image grids are), and GeeTest v4 is a **protocol gate** (wire-solvable; the client-side-judgment prior now applies to gt3/legacy variants only)
- live evidence matrix +2 rows; toolchain gains the PyPasser entry (with the numpy/pillow import-time trap)
- ecosystem notes: playwright-captcha (365★) evaluated WEAKER than the current stack (turnstile via stealth clicking vs request-level cfsolve; reCAPTCHA via paid APIs only vs own CV) — no absorption; cfsolve grew 791→864★ since evaluation
- operational hardening: verified solver assets moved out of /tmp into a persistent vendor/ (cfsolve binary+profiles, recaptcha solver+models, arm64 chromedriver), `verify_cf_solve_capability.sh` defaults to the vendor path (live re-verified post-move; the path-resolution fix is itself recorded)

## [1.6.1] - 2026-11-19

### Added — L2b turnstile acquisition live-verified; the ladder gets a one-command re-verifier

- **Turnstile widget solve live-tested**: cfsolve three-pass protocol (POST → interaction/proof-worker → complete) against a live widget via HTTP proxy — real `1.<token>` issued; a wrong sitekey is rejected HTTP 400 at the widget route (sitekey is part of the route). The CF acquisition family is now fully live-verified: L2 challenge page AND L2b widget
- `scripts/verify_cf_solve_capability.sh`: one-command capability re-verifier for both acquisition modes — asserts "Cleared the challenge" or a token pattern, prints the artifact, and carries the recorded traps in its header (brew-rust build notes, proxy requirement, exact-sitekey rule, and the TLS-stack-binding discovery). Self-tested against the live turnstile demo (second token proves repeatability)
- live evidence matrix consolidated at the top of `references/cf-gate-triage.md`: every gate × result × date × re-verify command — including the honest gaps (depop partial, hcaptcha blocked on a service key)

## [1.6.0] - 2026-11-19

### Added — the whole CF ladder is now live-verified, plus one real discovery

- **cfsolve built and live-tested** (mac arm64: brew rust 1.100 ignores the pinned 1.98, ~10min build incl. BoringSSL): solved a live L2 challenge page through an HTTP proxy with the shipped Safari/iOS profile — challenge cleared, protected page fetched in-stack, `cf_clearance` issued. The maintainer-retirement risk had NOT materialized against the current CF build at test time
- **discovery: `cf_clearance` is TLS-stack-bound** — replaying a solver-issued clearance through curl_cffi's safari fingerprint (identical proxy exit + UA) was rejected with a fresh 403 challenge, while the solving stack kept passing. The clearance lifecycle discipline is corrected accordingly: pool key must include the client STACK, or harvest on the solver's stack
- **L1 closed end-to-end**: stockx.com triaged L1 by the plain-Node probe (403, no challenge markers) → documented upgrade route (curl_cffi chrome, direct) returned the full page 200 ✓; depop.com triaged L1 but stayed 403 after upgrade — next rung (clean residential IP) untested, recorded as partial
- README capability surface refreshed to v1.5.x reality: gym 11 flavors, the anti-gate triage row in the capability matrix, the five new tools in the quick-reference, the pure-delivery principle and the live-verified reCAPTCHA rung

## [1.5.1] - 2026-11-19

### Added — the reCAPTCHA rung is now live-verified end-to-end

- `scripts/verify_recaptcha_capability.py`: capability verifier that solves a REAL reCAPTCHA v2 (official demo) and confirms the outcome from the PAGE — real `g-recaptcha-response` token, never the solver's own return value. Header records the three mac-arm64 traps that each cost a failed run: undetected_chromedriver's auto-download fetching the wrong arch (errno 86), Gatekeeper SIGKILL (-9) on unsigned drivers (xattr -cr + ad-hoc codesign), and selenium 4's `Service()` API
- live result recorded in toolchain + family table: **3/4 on the official demo, 7-10s per passing round, real 2.5KB token** — including one challenge class (buildings) that exercised the OIV7 fallback detector, proving the two-stage classifier→detector design works as claimed

## [1.5.0] - 2026-11-19

### Added — captcha-family triage: the full human-verification gate map

- `cf_gate_triage.js` gains a `captcha_family` dimension, orthogonal to the CF ladder (verdict = can you FETCH; family = what guards the SUBMIT): turnstile / recaptcha / hcaptcha / geetest / named-slider families from component-level markers scanned over the full body. Live-tested — the first live pass found two real issues, both fixed: a bare-word `geetest` marker false-positived on marketing copy (a captcha-service demo page), and single-family reporting hid genuine multi-widget pages (now an honest array; the same demo page really embeds recaptcha + hcaptcha)
- `references/cf-gate-triage.md`: human-verification widget family table — perception gates (recaptcha/hcaptcha) are not pure-algorithmable by nature and route to the external CV rung (recaptcha_ia_solver: fine-tuned YOLOv8s-cls, 9-10/10 official demo) or captcha services; geetest/slider route to client-side-judgment priors (extract embedded data FIRST — recorded corpus cases never needed the drag)
- `references/browser-hooks.md`: five interaction-robustness rules absorbed from a production reCAPTCHA solver — iframe anchors on `@src` not localized `@title`, deadline-bounded wait loops, stale-element re-anchoring (the recorded silent "looks-solved" failure), confidence floors under asymmetric error cost (wrong submissions escalate difficulty), and `requestSubmit()` to beat the z-index overlay race
- toolchain: recaptcha_ia_solver entry (optional perception-gate acquisition)

## [1.4.1] - 2026-11-17

### Fixed — live-tested the triage tool against real Cloudflare targets

- `cf_gate_triage.js` shipped mock-tested only; live verification against real targets found one real bug: a 200 page with an embedded Turnstile widget (the typical L2b form) was misjudged L0 by a naive `200 → L0` shortcut. Classification order fixed — intercept state (cf-mitigated / 503 / challenge markers on non-200) outranks the widget check; the widget alone on a loadable page is L2b
- live results recorded in `references/cf-gate-triage.md`: challenge page → L2 ✓, turnstile form → L2b ✓, clean CF-CDN 200 → L0 ✓, unreachable → UNKNOWN ✓ (honest route); L1 documented as corpus-evidenced (no live sample this round)

## [1.4.0] - 2026-11-17

### Added — Cloudflare capability: diagnose in-skill, solve by ladder

- `scripts/cf_gate_triage.js`: escalating two-stage probe (thin headers → full Chrome header set) that classifies a blocked URL into L0 / L1 / L2 challenge / L2b Turnstile from the reliable markers (`cf-mitigated` header, challenge-page body markers, turnstile markers, `__cf_bm`) and prints the per-level route. Unit-tested against a local mock server impersonating each level plus the unreachable path
- `references/cf-gate-triage.md`: the full L0-L3 ladder — signal table, cf_clearance lifecycle discipline (pin IP+UA, pool by (host, proxy session), ~20min TTL, invalidate on `cf-mitigated`), the behavior-telemetry record/materialize/replay pattern (check dimensions observed in the wild: engine/transport/timeline/intervals/orchestrator/interaction/resource_timing), and external-solver notes (cfsolve: request-based acquisition with sudden-death caveats — maintainer retired, `Error::Unsupported` on new CF builds)
- client matrix extended with the Cloudflare ladder row; toolchain adds curl_cffi (L1) and cfsolve (L2/L2b acquisition) entries
- gym flavor **behavior_telemetry** (11 flavors): a CF-style telemetry gate that accepts only real asynchronous timer chains with natural jitter — synchronous uniform forgeries stay decoy; the existing generic decision tree (M3 timer-wait) solves it blind with zero new flavor-specific code
- Task Router / Start Here route Cloudflare-gated targets through the triage tool first

## [1.3.4] - 2026-11-09

### Fixed — export integrity (found by the 3-pass review)

- `references/header-fingerprint-tokens.md` was announced in 1.3.1 but never actually exported: a mis-parenthesized ternary in a manifest patch reported success while leaving the entry out. The file ships now (three-gate model, error-string bisection, client pass matrix)
- new link-integrity gate (`tests/unit/dist-link-integrity.test.js`): every `references/*.md` route that the exported SKILL.md names (markdown links AND backtick routes) must exist in the bundle; README/playbooks relative md links checked too. This class of silent gap cannot ship again
- public SKILL.md no longer routes to the internal skill-comparison note (deliberately private; the dead route read as a missing file)

## [1.3.3] - 2026-11-09

### Added — two tools, one principle, two patterns, one gym flavor

- `scripts/decode_string_array_runtime.js`: the M13 recipe as a tool — executes the target's own string-array machinery (array + rotation IIFE + lookup) in a stubbed Node vm and returns index→value mappings. Immune to obfuscator.io v4 proxy variants that blind the static `recover_string_table.js`; the two are complementary (static-fast vs runtime-proof). Unit-tested against synthetic v4 fixtures and the recorded misspelled-field case
- `scripts/scaffold_wasm_verbatim.js`: generates a ready-to-fill Node harness for wasm signers — enumerates every func import as a stub placeholder, auto-calls init exports, ships a call-convention probe (identified `(inPtr, inLen, outPtr)` on the recorded topic-31 module out of the box) and an M12 bruteStub recovery helper. The embedded VM is never reversed
- **pure-algorithm-default** core principle + Task Router row: delivery is zero-browser by default (Node verbatim / wasm verbatim / pure-HTTP); browsers are for sampling and cross-validation, not delivery
- **misdiagnosis M14 (aggregation-target mismatch)**: pipeline verified but verify rejects → enumerate the answer space (column × filter × sum/mean × client-rendered derived) instead of re-touching the pipeline; quick-list order now M10 → M13 → M14 → M2b → M12 → M5 → M11 → M8
- client pass matrix in `references/header-fingerprint-tokens.md`: measured plain-curl / Node-undici / curl_cffi results across the header-set, data-API, and token-registration gates
- gym flavor **m13** (fallback-data gate, 10 flavors now): wrong contract → 200 + static decoy; the generic solver learned ONE new generic move (decoy outputs → sweep adjacent decode/hint/lookup oracles → retry with recovered strings) and still solves all flavors blind

## [1.3.2] - 2026-11-09

### Added — M13: fallback-data gates, and the external corpus at 39/39 zero-browser

- **misdiagnosis M13 (fallback-data gates)**: lenient gated APIs answer invalid signatures with HTTP 200 + static decoy data — status-code checking passes, aggregation fails, verify rejects everything. Disproof: fingerprint the payload across signature variants (byte-identical = decoy). The real contract is often a deliberately misspelled field name or hidden separator (recorded: `signture`, md5 sep `spiderbuf`), recoverable by runtime-evaluating the obfuscator.io v4 string array in a Node vm (truncate-at-lookup + balanced-brace location + stub rotation IIFE — recipe in the pattern)
- triage-order quick list added to the misdiagnosis reference (M10 → M13 → M2b → M12 → M5 → M11 → M8)
- external corpus round 2: 13/14 spiderbuf challenges re-closed pure-HTTP with exact-match answers (c10 jsl_clearance two-round, c11 dual-signature worker contract, c12 double-layer AES, c13 range-chain); one partial recorded honestly as a server-side dataset/verify desync

## [1.3.1] - 2026-11-09

### Added — header-fingerprint-bound tokens: the pure-HTTP route

- `references/header-fingerprint-tokens.md`: three-gate model (header-set gate → decoy-token registration gate → header-fingerprint binding) with the one-request error-string bisection (`Invalid Token` fixes the GET, `Invalid Fingerprint` fixes the POST). Measured fingerprint contents: `sec-ch-ua-full-version-list` (high-entropy client hint) is the decisive header; analytics cookies participate by presence AND timestamp freshness (synthesizable — no real analytics round-trip needed); TLS JA3 did not. Closed a browser-detection challenge pure-HTTP with zero browser after its 2026-09 browser-assisted delivery; the external corpus is now 39/39 zero-browser
- `header_fingerprint_bound_token` outcome pattern registered (4 applications, all solved)
- SKILL.md Start Here routing updated for the new failure signature

## [1.3.0] - 2026-11-09

### Added — M12: hook self-poisoning, and the observer-free sampler

- **misdiagnosis M12 (hook self-poisoning)**: offline token matches the browser byte-for-byte yet the server 403s — because wrapping `WebAssembly.instantiate` (or any global) to sample import stubs is detectable, and the loader routes to a decoy key schedule. Diagnosis fingerprint: compare CBC block-1 token prefixes across sampling methods; recovery: brute-force the single suspect stub against one genuine (plaintext, token) pair. Full symptom → disproof → cause → fix record in `references/misdiagnosis-patterns.md`
- `scripts/sample_via_fetch_injection.js`: observer-free CALL-trace sampler — injects tracing INSIDE the target's own JSVMP interpreter by rewriting its script response via CDP Fetch-domain interception. Zero globals touched, so loader-side hook detection cannot fire (the technique that made M12 solvable)
- M11 resolution note: the WASM-embedded-VM family does NOT require VM reversal — verbatim Node execution with reconstructed import stubs (`encrypt(inPtr,inLen,outPtr)` contract) closed a triple-layer target (JSVMP → WASM VM → addition-only AES-CBC) with zero browser; `wasm_embedded_vm` fingerprint updated accordingly
- two new evidence-backed outcome patterns: `fetch_domain_in_target_trace` and `wasm_verbatim_stub_replay`

## [1.2.2] - 2026-11-06

### Changed

- merged community PRs #1 (replay_scaffold md5→sha256) and #2 (function_diff sha1-truncated→sha256) — first external contributions; synced back to the private workspace (single source of truth preserved)
- INTENTIONAL-WEAK-CRYPTO disclaimers added to gym files (challenge material uses md5/sha1 by design; automated scanners please do not flag) and dedup-key notes on content-hashing call sites
- new issue template: capability questions (guides "can this solve X" asks toward fingerprint-ready descriptions)

## [1.2.1] - 2026-09-20

### Added

- `scripts/make_release.sh`: atomic release pipeline — nine short-circuit gates (preflight → tests → catalog/changelog → export leak-gate → dist check → dist release-scan → commit → tag → optional push). Makes the recorded operator mistake ("export failed but a half-updated state was pushed") structurally impossible; negative-tested (missing changelog entry aborts at step 3 with zero git operations)

## [1.2.0] - 2026-09-15

### Changed — scientific-rigor hardening

- **generic gym solver** (`scripts/gym_generic_solver.js`): ONE recipe decision tree (boot → entrypoint discovery → M3 timer-wait → stub-tier escalation → frozen-randomness retest → standard digest enumeration), ZERO per-flavor code paths, solves all 9 challenges blind — breaking the author-equals-solver circularity of the per-flavor runners. Acceptance constants live in challenge fixtures (data), not solution code; the anti-circularity rule is now documented and enforced in `references/gym-challenge-format.md`, which also opens third-party challenge contribution
- `scripts/generate_scripts_catalog.js`: the scripts catalog is now auto-generated from script headers (`--check` mode for CI) — hand-maintained drift eliminated (143 scripts indexed)
- telemetry v2: every outcome record carries a `source` label (`organic` at-solve vs `backfilled` historical) so ranking weights can weigh evidence honestly

### Added

- performance regression layer (`tests/performance/perf-smoke.test.js`): budgeted hot-path assertions for the interactive tools, closing the four-layer test gap (unit/property/integration/performance)

## [1.1.0] - 2026-09-15

### Added — capability expansion (intake, session, supply, wasm)

- `scripts/scaffold_signer_service.js`: turn a solved signer into a long-running local signing service (zero-dep HTTP wrapper: POST /sign, /health, /stats; realm rules honored; fail-fast calibration hook) — production supply for crawlers instead of one-shot collectors
- `scripts/har_to_bundle.js`: import devtools/burp HAR captures into runtime-summary bundles (candidate protected requests by url/header signish markers, cookie-write timeline, full requests.jsonl)
- `scripts/session_snapshot.js`: dump/restore cookies + localStorage + sessionStorage from a debug Chrome tab — reusable login state without re-doing auth flows
- `scripts/wasm_triage.js`: zero-dependency wasm binary reconnaissance (native section parser: imports/exports/classification into crypto-ish / time-dependent / randomness / signer-shaped; wabt optional for wat output)
- three new integration tests (real HTTP round-trip for the signing service; synthetic HAR; synthetic wasm module with time import + sign export) — caught a real CommonJS `exports` shadowing bug in wasm_triage on first run

## [1.0.2] - 2026-09-15

### Fixed

- embedded-font-mapping pattern: added shorter generic signals so woff-blob queries route correctly; regression case added to the public benchmarks (50 cases now)

## [1.0.1] - 2026-09-15

### Fixed

- pattern index now routes to ALL 19 playbooks (10 were unreachable dead assets): added patterns for hidden-DOM scrambling, decoy token gates, embedded font mapping, seeded-signer ladders, grid challenges, script-warmup chains, verify/data gate splits, mobile-shell pivots, patched digest branches, and prior-round stateful replay

### Added

- battle telemetry backfilled from real solved targets (15 recorded solves across five patterns) — ranking weights now reflect the full solved history from day one
- obfuscation fingerprint library extended to 9 families (+ Huffman-window tokens, RSA-chained tokens, webpack module bundles)

## [1.0.0] - 2026-09-07

Stability milestone: capability, testing, and distribution surfaces are complete.

### Added

- **level-2 composite gym challenge** (`combo_all`): one target stacking an env-gated IV, timer self-check, random-IV tail, and helper decoy — the standard recipes must be applied in combination; 9/9 gym challenges green
- **TUTORIAL.md**: zero-to-first-solve walkthrough (~5 min) using gym targets as safe teaching material — every code sample is executed and verified, including the control experiment

### Changed

- SKILL.md compressed to 475 lines (within the official <500 guidance) by linking out sections duplicated in references

### Why 1.0.0 now

- capability: 9 gym challenges, 8 misdiagnosis patterns, 6-family fingerprint library, 19 playbooks, 130+ scripts
- testing: three test layers + 49 routing benchmarks + 24 trigger evals + leak-gate blocking test, all in `make check` and CI
- distribution: plugin marketplace, npx-skills, git-clone paths; bilingual README + tutorial; 40 tagged releases

## [0.1.40] - 2026-09-07

### Changed

- README (zh + en): full capability-positioning rewrite — differentiation and the unique-in-class capabilities (capability gym, divergence auto-triage, JSVMP catch hook, family fingerprints, three test layers, release safety gate, zero-dependency execution surface) stated as capability claims without naming any specific external project
- changelog history entries neutralized (no project names / star counts); the internal skill-comparison research doc is no longer part of the public export; adapter-map descriptions stay adapter-factual

## [0.1.39] - 2026-09-07

### Added

- **reverse gym** (first of its kind in this tool class): `scripts/gym_generate_targets.js` synthesizes one self-contained challenge per misdiagnosis pattern M1-M8; `scripts/gym_run.js` solves each end-to-end with the standard recipes only (verbatim vm realm, real timers, native-masked classes, controlled require surface) and asserts the control groups — the wrong approach must fail exactly as documented. 8/8 green, wired into `make check` and CI
- **obfuscation family fingerprints**: `assets/obfuscation-family-signatures.json` (6 families: jsvmpzl VM, eval-packer, opaque-predicate bloat, string-array rotation, env-gated constants, timer-selfcheck shells) + `scripts/detect_obfuscation_family.js` — validated against two real solved targets (exact family hits, score 6 and 5)
- **learning-loop harvester**: `scripts/harvest_pattern_case.js` turns a solved/failed real target into telemetry + a sanitized benchmark draft (review-gated, never auto-committed)

### Learned

- gym construction surfaced a portable pitfall: Math members are non-enumerable, so `{...Math}` copies nothing — now asserted in the m6 solver with an inline note

## [0.1.38] - 2026-09-07

### Added

- three-layer test suite on Node's built-in `node:test` (zero dependencies), closing the engineering gap to the strongest community MCP repos:
  - `tests/unit/`: leak-scanner flagging, router scoring, indirect-eval detection on synthetic samples (exporter-dependent cases skip gracefully in the public bundle)
  - `tests/property/`: randomized-parameter iron-rule invariants — every valid harness-generator combination must compile and carry the rules; invalid ones must be rejected; the interpreter-catch hook may only grow its input
  - `tests/integration/`: the export leak gate BLOCKS planted banned tokens end-to-end on isolated copies; playbook runs emit the complete artifact set; benchmarks/trigger evals stay green
- `make tests` wired into `make check`; CI runs unit+property layers
- the suite caught a real doc-code drift on its first run (M8 missing from the playbook checklist) and a scanner-by-design tension (test fixtures must assemble banned tokens at runtime)

## [0.1.37] - 2026-09-06

### Added

- live validation of the community reverse-MCP pairing (against a real target): handshake via a hand-rolled stdio probe, 24-tool enumeration, page control, in-page triggered token-request capture, XHR-breakpoint hit confirmation; findings folded into the adapter map
- misdiagnosis pattern M8: execution-surface fingerprints — stealth (Patchright-style) navigation can itself be probed by VM shells, silently suppressing the protected request; plain-CDP comparison is the fast disproof

## [0.1.36] - 2026-09-06

### Added

- market-research-backed MCP pairing: `mcp-server-adapter-map.json` now documents the actual JS-reverse MCP leaders (community CDP reverse-engineering MCP servers — minified-safe breakpoints, XHR breakpoints with paused-frame inspection, logpoint tracing, stealth/anti-detection modes, browser takeover) plus a new `parameter_blueprint_mcp` family (knowledge-base MCPs with verified pure-Node parameter blueprints)
- `references/mcp-playbooks.md`: pairing section defining division of labor — market MCPs pull triggers, this skill owns stage gates, misdiagnosis triage, verification, and delivery; `cdp_minibrowser.js` remains the zero-dependency fallback

## [0.1.35] - 2026-09-06

### Added

- `Makefile` mirroring every CI job (`make check` = benchmarks + trigger evals + syntax + release checks), Trail-of-Bits style: local signal must stay trustworthy
- `AGENTS.md` contributor guide: official doc references, external complexity-ladder examples, development loop, and authoring conventions (evidence labels, catalog registration, sanitized-language rule, telemetry recording)
- SKILL.md "When NOT to Use" section (positive + negative trigger boundaries, gold-standard pattern)
- `plugin.json` author block

### Benchmarked against the actual market leaders (research, not shipped code)

- skills.sh top-installed leaderboard: zero reverse-engineering skills (the niche is open)
- gold-standard security skill collections: monorepo plugin structure, Makefile-as-CI-mirror, validator self-tests, contributor ladder — patterns absorbed above
- closest community JS-RE skill packs are prompt-only; their slash-command UX was absorbed in 0.1.34

## [0.1.34] - 2026-09-06

### Added

- slash-command thin entries (`commands/jsro-triage|jsro-sign-crack|jsro-deobfuscate|jsro-env-rebuild.md`) with `argument-hint` frontmatter — scene-direct entrypoints for Claude Code users that route into the full skill, closing the UX gap observed in the closest community competitor (prompt-only skill packs)

## [0.1.33] - 2026-09-06

### Added

- **Agent Skills spec alignment**: SKILL.md frontmatter now carries `license` / `compatibility` / `allowed-tools` / `metadata` per the official anthropics/skills convention, plus a negative clause in the description (no crawler-writing, no general frontend dev, no binary/APK RE) for trigger accuracy
- **trigger evals** (`assets/skill-trigger-evals.json` + `scripts/run_trigger_evals.js`): 24 should-trigger / should-not-trigger user queries with a lexical smoke runner (word-boundary matching, out-of-scope target detection) — the eval already caught and fixed a `design`-matches-`sign` false positive; wired into CI
- **distribution**: `.claude-plugin/marketplace.json` + `plugin.json` (installable via `/plugin marketplace add DQmyth/js-reverse-ops`), bilingual README install sections covering the three install paths (plugin marketplace, `npx -y skills add`, plain git clone)
- `README.en.md` restored into the public source tree (was previously dist-only and lost to an export overwrite)

### Changed

- `references/external-corpus-manifest.json`: 14 absolute workspace paths replaced with a `${SKILL_ROOT}` placeholder for portability

## [0.1.32] - 2026-09-06

### Added

- `scripts/cdp_minibrowser.js`: minimal zero-dependency CDP client (`list` / `new` / `eval` / `capture`) — the minimal trigger-pulling surface for runtime-truth capture without a full MCP setup
- `scripts/scaffold_env_prelude.js` + the `chrome-verbatim-sandbox` anti-detection profile: pick a profile, emit the verified environment-alignment prelude (UA/cookie shape/plugins/chrome keys/viewport/rects/...) for jsdom verbatim harnesses
- capability scorecard: new `battle_tested_outcomes` dimension driven by `pattern-outcome-stats.json` — with no telemetry recorded the completeness score is capped at 0.2 (self-report guard); recorded solve-rate scales it honestly

### Changed

- practice solution shells now record pattern outcomes back into `pattern-outcome-stats.json` after submission (solved on code 1/2, failed otherwise), closing the telemetry loop end to end

## [0.1.31] - 2026-09-06

### Added

- `references/stage-gates.md`: hard entry/exit evidence conditions per stage (Locate/Runtime/Recover/Replay), stage time-boxes with continue-vs-stop rule, and the ordered fallback chain for stuck stages — closes the "replay before runtime truth" class of failures recorded in the practice corpus
- `references/decision-handoff.md`: delta-only handoff protocol (`decision_delta` + `carry_forward_refs`) between stages and sessions, plus the user-instruction feasibility gate (obey goals, not step orders; explicit evidence-quality labels like `unreadable`/`expired`/`fake-data`)

## [0.1.30] - 2026-09-06

### Added

- runnable gate demo in `examples/`: `sample-env-gated-signer.js` (a mini signer with a native-print IV gate and a per-byte encoding branch) + `sample-verbatim-harness.js` (browser-like vs host-flavored sandboxes, calibration assertions) — demonstrates in one file why verbatim execution with precise stubs beats hand-porting, and surfaces the cross-realm array-comparison pitfall on the way
- `README.en.md` linked from the Chinese README; public README gained a latest-capabilities section

## [0.1.29] - 2026-09-06

### Fixed

- removed compiled `__pycache__` artifacts (some were previously tracked in the public bundle) from both the workspace and the export; export policy now also ignores `__pycache__/`
- refreshed the hand-curated scripts catalog (counts and the six divergence-triage / harness tools)
- public SKILL.md now indexes the sanitized case walkthroughs

### Changed

- SKILL.md: folded the Scripts Catalog section into Tooling Guidance (489 lines, was 565 at v0.1.22)

## [0.1.28] - 2026-09-06

### Added

- private workspace now version-controlled (git); tmp_cases validation corpus archived out of the tree
- `run_playbook.js`: `--playbook <path>` override and per-run recommended-scripts list parsed from the selected playbook's own references (zero-maintenance: playbook edits update recommendations automatically)
- `detect_env_divergence.js`: `--plan` mode prints ordered control-experiment plans (what to re-capture, what to observe, which misdiagnosis each outcome confirms) for empty-later-tokens / key-differs / total-unstable symptoms
- public README: English overview (`README.en.md`)

## [0.1.27] - 2026-09-06

### Added

- outcome telemetry loop: `map_case_to_pattern.js` reads `assets/pattern-outcome-stats.json` and biases pattern ranking by solve rate (0.8x all-failed .. 1.2x all-solved)
- stage references (`replay`, `recover`) now link `references/misdiagnosis-patterns.md` for "almost works" flows
- public README: latest-capabilities section (recipe cards, misdiagnosis patterns, divergence triage, case walkthroughs)

## [0.1.26] - 2026-09-06

### Added

- `scripts/detect_env_divergence.js`: executable misdiagnosis triage — feed run captures (`{clock, keys[]}`) and get a verdict classifying random-IV vs time-derived-key vs timer-selfcheck vs environment-gate divergence (patterns M6/M1/M3)
- `scripts/hook_vm_interpreter_catch.js`: runtime-patches JSVMP interpreter catch clauses to log bytecode-swallowed exceptions to a global, separating exceptions from silent branches (patterns M3/M4); canonical + bracket-variant patterns with custom override
- `scripts/detect_indirect_eval_scope.js`: static heuristic flagging indirect-eval / Function-constructor bootstraps and printing the sandbox rule they impose (pattern M4)
- `scripts/update_pattern_index_stats.js` + `assets/pattern-outcome-stats.json`: pattern outcome telemetry (applied/solved/failed) kept out of the benchmark schema
- `scripts/test_scaffold_verbatim_harness.js`: regression tests for the harness generator (compilation, verified-rule presence, invalid-combination rejection)
- 7 misdiagnosis regression benchmark cases (M1-M7) with matching pattern-index signals; router now recognizes timer-self-check, host-eval leak, fake-data maze, and class-leak scenarios
## [0.1.25] - 2026-09-06

### Added

- two sanitized case walkthroughs in `examples/`: combinatorial environment gates (why hand-porting fails, verbatim execution + calibration oracles) and timer self-checks / time-derived keys / the 200-fake-data maze (why stable totals are the only honest success metric)
- the verbatim-harness generator is now distributable: auth-cookie names are parameterized instead of hard-coded

## [0.1.24] - 2026-09-06

### Added

- `run_playbook.js` now emits `misdiagnosis-checklist.json` and an Operator Review quick-check section re-surfacing the seven recurring wrong attributions from `references/misdiagnosis-patterns.md`
- `references/env-rebuild-recipes.md` cards are now directly actionable: the private workspace also ships a parameterized verbatim-execution harness generator built on the same rules

### Changed

- `SKILL.md`: new Harness Scaffolding section documenting the generator and its verified rules; Playbook Runner section lists the misdiagnosis checklist artifact

## [0.1.23] - 2026-09-06

### Added

- `references/env-rebuild-recipes.md`: 10 verbatim-execution recipe cards distilled from practice-set topics 22-29/24 (native-masked classes, class-tag probes, no-host-builtins rule, real timers, getter-only redefinition, fresh-context-per-page, inline proxy, calibration oracles)
- `references/misdiagnosis-patterns.md`: 7 recurring wrong attributions with decoy symptom, fast disproof test, and real cause (time-derived data mistaken for env gates, 200-with-fake-data mazes, timer-driven self-checks, host-eval scope leaks, class-source leakage, random-IV vs gate classification)
- `references/toolchain-bootstrap.md`: dependency health, harness conventions (exit/explicit timers/memory), and offline fallbacks in one page
- `references/standard-workflow-cookbook.md`: the full command-by-command standard workflow, loadable per stage

### Changed

- `SKILL.md`: added a Start Here quick-start block and a Default Sandbox Context statement; Standard Workflow slimmed into a stage-goal table pointing at the cookbook (565 -> 458 lines); Task Router now routes "environment rebuild" and "rebuild almost-works" cases to the new references

## [0.1.22] - 2026-09-06

### Added

- extend `env-gated-crypto-differential` with step 5e: time-derived key strings are not environment gates (re-diff captures minutes apart; frozen-clock sandboxes always differ from live browsers), and TTL/fingerprint mazes answer 200 with random plausible data — only a cross-run stable total is an honest success metric (verified against practice-set topic 24)

## [0.1.21] - 2026-09-06

### Added

- extend `env_gated_crypto_differential` pattern index with timer-self-check and indirect-eval signals plus verbatim-execution avoid rules (verified against public practice-set topics 26/28/29)

## [0.1.20] - 2026-09-06

### Added

- extend `env-gated-crypto-differential` playbook with three verified lessons: combinatorial gates (verbatim vm execution + in-process IV calibration instead of hand-transcribed constants), timer-driven environment self-checks inside `setTimeout`/`setInterval` callbacks (real timers required or later tokens silently go empty; deliberate probe throws escape via Promise microtasks), and never passing host `eval`/builtins into `vm.createContext` when the target uses indirect eval

## [0.1.19] - 2026-09-04

### Added

- new playbook `short-ttl-inline-proxy`: TTL boundary probing (immediate vs delayed replay) and zero-loss delivery by proxying the real request from inside the token-computing harness interceptor, with per-page user-agent switching in the proxy

## [0.1.18] - 2026-09-04

### Added

- new playbook `jsdom-native-vm-differential`: running VM-protected pages natively in a DOM implementation, multi-level runtime diffs (instructions, decoded constants), randomness-versus-gate classification, and the Function-shim / getter-only-global pitfalls

## [0.1.17] - 2026-09-04

### Added

- new playbook `browser-assisted-token-replay`: replay-tolerance probe as the delivery-mode decision gate for stateful VM signers, ordered browser capture across the page set, protocol-level user-agent override for last-page gates

## [0.1.16] - 2026-09-04

### Added

- env-gated crypto playbook: global-class `instanceof` probes and page-DOM signer inputs as known gates, plus a minimal-alignment order (satisfy the gate, then source-level literal patch, then global redefinition)
- anti-analysis classes for Function-constructor escapes (guarded realm-faithful shim) and class-probe alignment

## [0.1.15] - 2026-09-04

### Added

- new playbook `env-gated-crypto-differential`: bisecting crypto primitives that take different branches in real browsers versus local sandboxes (source -> tables -> behavior -> encoder inputs), with the known environment gates list
- hardened-sandbox checklist for replaying browserified bundles in `local-rebuild` guidance
- anti-analysis pattern entries for global-configurability probes (`delete window`) and environment-keyed crypto constants

## 2026-04-30 (0.1.14)

### Added

- `references/scripts-catalog.md` and `references/scripts-catalog.json` as generated indexes for the private script directory, including public-export status and stage grouping
- a manifest-driven public export contract so the published bundle is copied from one explicit allowlist instead of a hard-coded mix of file and directory rules

### Changed

- playbook routing snippets in README, AGENTS, AI usage, SKILL, and repo-map now derive from one shared route configuration instead of being hand-maintained in multiple files
- public release checks now scan the full public repository tree and include broader generic secret markers
- bumped public repository version from `0.1.13` to `0.1.14`

## 2026-04-30 (0.1.13)

### Added

- `playbooks/decoy-page-request-hidden-token-gate.md` as a dedicated operator guide for targets where the page advertises one simple request or helper field, but real acceptance depends on a second hidden token contract
- generic family-library guidance for decoy request surfaces, host-object mutation checks, and hidden token gates that only appear after the easiest route

### Changed

- README, AGENTS, AI usage, SKILL, and repo-map now route decoy-request hidden-token targets into a dedicated playbook instead of collapsing them into generic VM or transport work
- bumped public repository version from `0.1.12` to `0.1.13`

## 2026-04-28 (0.1.12)

### Added

- `playbooks/same-page-prior-round-signer-replay.md` as a dedicated operator guide for targets where round one is reproducible but later rounds require prior-round replay inside the same page-state timeline
- expanded generic family-library guidance for host-object drift inside minimal local JS helpers, including destructive-looking dynamic global assignments
- generic family-library guidance for stateful signers that only regain parity after replaying earlier rounds in order

### Changed

- README now calls out stateful same-page multi-round signers as a first-class reverse pattern and links the new playbook in the reading order
- the fresh-reload step-key ladder playbook now explicitly tells operators to test prior-round replay and browser-like interception of destructive dynamic global assignments before rewriting downstream crypto
- evidence rules now explicitly require retiring disproved theories and preserving browser-known parity pairs plus replay-negative evidence
- bumped public repository version from `0.1.11` to `0.1.12`

## 2026-03-26 (0.1.11)

### Added

- `playbooks/patched-runtime-digest-branch.md` for targets where a familiar digest helper name such as `sm3Digest` or `md5` actually resolves to a browser-specific patched runtime branch instead of a standard library primitive
- generic family-library guidance for proving browser-known digest input/output pairs, isolating patch points such as IV or round constants, and promoting a minimal local JS helper instead of full-page emulation

### Changed

- README, AGENTS, AI usage, SKILL, and repo-map now route patched-runtime digest targets into a dedicated playbook instead of collapsing them into generic signer or transport failures
- bumped public repository version from `0.1.10` to `0.1.11`

## 2026-03-26 (0.1.10)

### Added

- `playbooks/grid-challenge-template-matching.md` for fixed small-grid click challenges where target glyphs or symbols must be mapped onto cells before submission
- generic family-library guidance for grid-based challenge matching instead of collapsing these targets into generic signer or OCR work

### Changed

- README, AGENTS, AI usage, SKILL, and repo-map now route fixed-grid challenge targets into a dedicated template-matching playbook
- bumped public repository version from `0.1.9` to `0.1.10`

## 2026-03-26 (0.1.9)

### Added

- `playbooks/server-time-gated-wasm-signer.md` for targets where one server-issued time value gates a wasm or module-backed signer
- `playbooks/runtime-bundle-signer-extraction.md` for extracting one minimal runtime helper from a large bundle instead of emulating the full page
- `playbooks/transport-profile-ladder.md` for targets where acceptance diverges by HTTP client profile or protocol stack
- `playbooks/lenient-verify-data-gate.md` for challenge chains where verify responses are noisy but the downstream data endpoint is the real acceptance oracle
- generic family-library guidance for server-time-gated wasm signers, runtime bundle signer extraction, transport-profile-gated direct fetches, and lenient verify/data split targets

### Changed

- README, AGENTS, AI usage, SKILL, and repo-map now route these four newer reverse patterns into dedicated playbooks instead of collapsing them into generic signer or transport failures
- bumped public repository version from `0.1.8` to `0.1.9`

## 2026-03-25 (0.1.8)

### Added

- `playbooks/iterative-script-warmup-same-endpoint.md` as a dedicated operator guide for targets where one stable endpoint returns script first and real data only after replaying the same path with one newly emitted cookie or field
- generic family-library guidance for same-endpoint iterative warmup chains that would otherwise be mistaken for stale or missing second endpoints

### Changed

- README, AGENTS, AI usage, and repo-map now route same-endpoint script-then-data targets into a dedicated iterative warmup playbook instead of collapsing them into generic cookie or transport failures
- bumped public repository version from `0.1.7` to `0.1.8`

## 2026-03-25 (0.1.7)

### Added

- `playbooks/embedded-runtime-font-mapping.md` as a dedicated operator guide for accepted-response targets that encode values through one page-local embedded font
- generic family-library guidance for response-decoding targets that require per-page glyph enumeration and one-to-one glyph mapping

### Changed

- README, AGENTS, AI usage, SKILL, and repo-map now route accepted-response font-encoding targets into a dedicated embedded-font decode path instead of collapsing them into generic OCR or signer work
- bumped public repository version from `0.1.6` to `0.1.7`

## 2026-03-23 (0.1.6)

### Added

- `playbooks/bootstrap-digest-ladder.md` as a dedicated operator guide for bootstrap-time multi-digest token chains that later emit a wrapped cookie
- generic family-library guidance for replay targets that depend on transitional digest writes plus one wrapped-cookie contract

### Changed

- README, AGENTS, AI usage, SKILL, repo-map, and release checks now treat staged bootstrap token chains as a first-class reverse family instead of collapsing them into generic signer failures
- bumped public repository version from `0.1.5` to `0.1.6`

## 2026-03-20 (0.1.5)

### Added

- `playbooks/accepted-response-hidden-dom.md` as a dedicated operator guide for accepted-response targets that still hide, filter, or reorder browser-visible DOM

### Changed

- README, AGENTS, AI usage, SKILL, and repo-map entries now route accepted-response presentation-decode work into the dedicated playbook
- bumped public repository version from `0.1.4` to `0.1.5`

## 2026-03-20 (0.1.4)

### Added

- repo-map routing entry for accepted-response targets that still require DOM-side hidden-layer or reorder analysis

### Changed

- AGENTS and SKILL guidance now treat post-response DOM suppression and reflow as a first-class reverse task instead of a transport failure
- bumped public repository version from `0.1.3` to `0.1.4`

## 2026-03-20 (0.1.3)

### Added

- family-library guidance for response-presentation targets that suppress one DOM layer from response metadata and require post-hide reflow-aware ordering

### Changed

- README now calls out DOM-side filtering, style-noise suppression, and visible-layer reordering as first-class `js-reverse-ops` strengths
- AI usage notes now tell operators to inspect post-response render code before escalating accepted-response targets into fake signer theories
- bumped public repository version from `0.1.2` to `0.1.3`

## 2026-03-20 (0.1.2)

### Added

- family-library guidance for cookie-writer helper responses that arrive as raw JavaScript snippets instead of JSON seeds

### Changed

- clarify that cookie-family captures should preserve first-replay rejection evidence when runtime prerequisites are still incomplete
- bumped public repository version from `0.1.1` to `0.1.2`

## 2026-03-20 (0.1.1)

### Added

- generic family-library entries for direct question fetch targets
- generic family-library entries for page-derived lightweight query signers
- generic family-library entries for response-presentation-noise targets

### Changed

- bumped public repository version from `0.1.0` to `0.1.1`

## 2026-03-20

### Added

- `VERSION` 文件，明确公开版版本号
- `RELEASE.md`，明确版本策略和 tag 流程
- 初始公开仓库导出链路
- 中文 README 与项目摘要
- `CONTRIBUTING.md`
- `SECURITY.md`
- `LICENSE`
- `CHECKLIST.md`
- `scripts/check_public_release.sh`
- GitHub Actions 公开版检查工作流
- issue / PR 模板
- README 常用脚本索引与命令速查
- README 新手路径与推荐阅读顺序

### Changed

- 公开导出器改为保留 `.git`
- 文档去站点化，避免公开仓库暴露私有测试语料
