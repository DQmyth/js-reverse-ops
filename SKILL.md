---
name: js-reverse-ops
description: Execute advanced JavaScript reverse-engineering workflows for modern web applications, including signature recovery, runtime instrumentation, deobfuscation, bundle analysis, anti-debug bypass, environment rebuild, and replay validation. Use when an agent needs to analyze obfuscated or minified frontend code, trace request-signing logic, recover crypto flows, hook browser runtime behavior, rebuild browser-only logic in Node/Python, or produce evidence-backed reverse-engineering reports. Do not use it for writing new crawlers from scratch, general frontend development, or binary/APK reverse engineering.
license: MIT
compatibility: Requires a filesystem-based coding agent or CLI with shell access, Node.js >= 18, and Python 3 with requests for delivery shells. A debug Chrome (CDP port 9222) is optional and only needed for runtime-truth capture.
allowed-tools: Bash Read Write Edit Glob Grep Task WebFetch WebSearch
metadata:
  user-invocable: "true"
  version: "0.1.32"
---

# JS Reverse Ops

Use this skill as a structured reverse-engineering workflow, not an ad hoc debugging session.

## When NOT to Use

Do NOT use this skill for:

- writing new crawlers or scrapers from scratch (no reverse-engineering objective)
- general frontend development, framework debugging, or performance tuning
- binary / APK / iOS / firmware reverse engineering (use a binary-RE skill)
- log/disk forensics or standalone crypto challenges (unless reversing the implementation is the actual blocker)
- pure network-protocol analysis without a JavaScript component

When in doubt, triage first (`node scripts/js_reverse_ops.js <target> --json`)
and let the router say whether this skill owns the task.

## Start Here

1. `NOW`: classify the request (signature recovery, offline deobfuscation, runtime tracing, environment rebuild, pure-HTTP delivery, ...) and load only the referenced files for that task type.
2. `NOW`: if the work involves running browser JS locally, read `references/env-rebuild-recipes.md` first — 10 recipe cards (native-masked classes, class-tag probes, no-host-builtins, real timers, inline proxy, calibration oracles) that prevent the most expensive sandbox mistakes.
3. `NOW`: if dependencies or tooling are in doubt, follow `references/toolchain-bootstrap.md` before writing probes. An execution engine (pyv8c, iv8, ruyijs) is carded before it is trusted: `python3 scripts/verify_execution_engine.py --engine <name>` runs the card in it and prints what a browser answers where it does not.
4. `NEXT`: if a rebuilt flow "almost works" (valid first token, later failures, 200-but-wrong-answers, unexplained key divergence), stop probing and read `references/misdiagnosis-patterns.md`.
5. `NEXT`: if a page-issued token is rejected with distinct error strings (`Invalid Token` vs `Invalid Fingerprint`), the API is header-fingerprint-bound — read `references/header-fingerprint-tokens.md` for the pure-HTTP route (no TLS spoofing required).
6. `NEXT`: if the target sits behind Cloudflare (403/503, `Just a moment`, Turnstile, `cf-mitigated: challenge`), run `node scripts/cf_gate_triage.js <url> --json` for the level verdict, then follow `references/cf-gate-triage.md` (L0-L3 ladder, cf_clearance lifecycle, behavior-telemetry record/materialize/replay) — it opens with the full recipe: triage, harvest the clearance, fetch every URL.
7. `ACT`: enter the matching stage of the Core Workflow and execute — do not stop at confirmation.

## Delivery Principle

Pure-algorithm delivery is the default goal: run the target's code verbatim in
Node (`vm`/jsdom), run wasm modules verbatim with reconstructed import stubs
(`node scripts/scaffold_wasm_verbatim.js <module.wasm>` — never reverse the
module's embedded VM), or drive pure-HTTP clients
(`references/header-fingerprint-tokens.md`). Browsers are for SAMPLING
(plaintext formats, stub values, genuine token pairs) and cross-validation —
not for the delivery path itself. Escalate to browser-assisted delivery only
after the pure route is disproven, and record why.

When a zero-browser claim carries weight, prove it instead of asserting it:
`python3 scripts/audit_browser_free.py --json --report <file> -- <command>` watches a
whole run (process tree, automation flags on command lines, loopback TCP peers)
and reports PASS only when the subject completed with no local browser evidence.

## Scope

This public release keeps:

- stage-based routing for `Locate`, `Runtime`, `Recover`, and `Replay`
- reusable scripts for extraction, runtime capture normalization, replay scaffolding, and artifact generation
- generic references, rules, and templates for browser-driven JavaScript reverse engineering

This public release intentionally excludes:

- private or site-specific case libraries
- captured test fixtures and validation corpora
- concrete benchmark targets, credentials, and replay notes tied to named sites

## Core Workflow

Start from the smallest reliable context:

- unknown target: run `node scripts/js_reverse_ops.js <target-url-or-file> [--json]`
- existing notes, hook logs, or failure summaries: run `node scripts/map_case_to_pattern.js <notes.md>` and pass `--notes <notes.md>` to `scripts/js_reverse_ops.js`
- actionable playbook run: run `node scripts/run_playbook.js <target> --notes <notes.md> --out runs/current` to emit a runbook, route plan, bootstrap claim/provenance/risk/replay artifacts, and hook scaffold
- next operator command: run `node scripts/recommend_next_action.js runs/current --json` when a run directory exists but runtime, replay, or readiness blockers make the next step unclear
- local JS or HTML target: run `scripts/triage_js.sh <path>` and then the smallest extractor that matches the target family
- browser-backed target: verify browser and bridge health before collecting runtime evidence
- anti-analysis symptoms: run `node scripts/select_anti_detection_profile.js --symptoms "<symptoms>"` before changing hook or browser strategy; profile selection changes observation strategy only and must still be followed by runtime/replay verification
- public quality check: run `node scripts/run_public_benchmarks.js` before publishing or after changing router, pattern memory, examples, or playbooks
- public release risk audit: run `node scripts/explain_public_release_risk.js --json --strict` to explain tracked-file, secret, path, capture, and generated-artifact risk before pushing
- public capability summary: run `node scripts/generate_capability_scorecard.js` when comparing this skill against other reverse-engineering packages
- market-gap summary: run `node scripts/generate_market_gap_scorecard.js` when deciding how to improve this skill against advanced reverse-engineering skills and MCP toolchains
- external regression matrix: run `node scripts/compare_external_skill_matrix.js --json` to compare this skill against browser MCP, static decompiler, agentic JS reverse, and cross-domain RE profiles
- browser MCP smoke planning: run `node scripts/plan_browser_mcp_smoke.js --server-family chrome_devtools_mcp --json` before executing adapter-specific browser smoke checks
- browser MCP smoke verification: run `node scripts/verify_browser_mcp_smoke_record.js --record <mcp-execution.json> --json` before claiming adapter smoke observations
- browser MCP delivery loop: run `node scripts/run_mcp_delivery_loop.js <target> --record <mcp-execution.json> --out runs/current --json` to scaffold, verify, promote, validate, and assess readiness in one pass
- replay failure diagnosis: run `node scripts/diagnose_replay_failure.js --run-dir runs/current --json` or pass `--replay-record <record.json>` before changing signer code
- replay client generation: run `node scripts/generate_replay_delivery_client.js --record <accepted-replay.json> --out runs/current/replay-client --json` to produce sanitized Node and Python replay clients
- replay client validation: run `node scripts/validate_replay_delivery_client.js runs/current/replay-client --json` before treating generated clients as handoff artifacts
- static truth gate: run `node scripts/assess_static_recovery_truth.js --original <input.js> --recovered <output.js> --json` before promoting readable static output
- source-map-first static planning: if a bundle has `sourceMappingURL`, `sourceURL`, inline maps, or `X-SourceMap` notes, run `node scripts/plan_static_toolchain.js <bundle.js> --json` before AST cleanup
- domain handoff validation: run `node scripts/validate_domain_handoff_record.js --record <handoff-record.json> --json --strict` before merging WASM, packet, mobile, native, or debugger findings back into JS evidence
- CLI wrapper: use `node scripts/jsro.js <command>` or the `jsro` package bin for route, run, validate, next, benchmark, scorecard, marketgap, releaserisk, externalmatrix, mcpsmoke, mcpsmokeverify, mcploop, replaydiagnose, replayclient, replayclientcheck, statictruth, handoff, handoffcheck, install, and publish commands
- one-command install or release: use `bash scripts/install_local.sh` and `bash scripts/publish_release.sh`
<!-- BEGIN PLAYBOOK_CORE_WORKFLOW -->
- accepted response plus confusing browser-visible values: inspect page-side render and suppression logic before escalating into signer recovery, and use `playbooks/accepted-response-hidden-dom.md`
- accepted response plus page-local embedded font or glyph entities: extract the current response font, solve the glyph map at page scope, and use `playbooks/embedded-runtime-font-mapping.md`
- replay still fails even after one accepted digest is recovered: inspect bootstrap-time cookie write order, digest collectors, and wrapped-cookie assembly, then use `playbooks/bootstrap-digest-ladder.md`
- one endpoint keeps returning JavaScript first and only returns arrays after the script is executed and replayed against the same path: treat it as an iterative warmup chain instead of hunting for a second hidden endpoint, and use `playbooks/iterative-script-warmup-same-endpoint.md`
- signer depends on one server-issued time and one wasm or module helper: freeze the time source, prove the exact signer input shape, and use `playbooks/server-time-gated-wasm-signer.md`
- digest helper name looks standard, but browser output diverges from both the standard library and the raw local helper: isolate the smallest runtime patch surface first, and use `playbooks/patched-runtime-digest-branch.md`
- one large bundle hides a tiny runtime helper you actually need for replay: extract that helper first instead of emulating the whole page, and use `playbooks/runtime-bundle-signer-extraction.md`
- global token helpers are absent or misleading, but `XMLHttpRequest.open` rewrites the protected URL with the signer field: treat the rewritten URL as the signer output, preserve script order and runtime state, and use `playbooks/xhr-open-url-rewrite-runtime-replay.md`
- visible request contract is stable but different HTTP clients diverge: escalate through a transport ladder before inventing more signer state, and use `playbooks/transport-profile-ladder.md`
- verify response looks noisy or pessimistic while data requests still succeed: treat the data endpoint as the acceptance oracle, and use `playbooks/lenient-verify-data-gate.md`
- page exposes one simple request or one helper field, but later pages fail with a token-shaped gate: prove whether the visible request is a decoy before widening into full VM recovery, and use `playbooks/decoy-page-request-hidden-token-gate.md`
- one challenge image is a fixed small grid with one glyph or symbol per cell: solve the grid-assignment path first, and use `playbooks/grid-challenge-template-matching.md`
- multi-stage challenge needs fresh reload, one seeded signer proof, and then uses one accepted stage value as the next key: validate the first baseline request before solving downstream decrypts, and use `playbooks/fresh-reload-seeded-signer-step-key-ladder.md`
- one replay path works for round one, but later rounds only regain parity after prior-round replay: preserve the explicit same-page round ladder, and use `playbooks/same-page-prior-round-signer-replay.md`
- desktop HTML is unstable but a mobile or app request profile lands on a shell page with later JSON hydration: recover the shell request wrapper and route map first, then use `playbooks/mobile-shell-api-pivot.md`
- For bundled crypto libraries whose primitives are environment-gated (browser versus sandbox branches, modified base64 alphabets or hash constants, sandbox tokens rejected while browser tokens pass), route to `playbooks/env-gated-crypto-differential.md`.
- For stateful VM signers whose captured token URLs replay successfully, route to `playbooks/browser-assisted-token-replay.md` before attempting VM semantic recovery.
- For custom-VM signers that need a browser-free local oracle, route to `playbooks/jsdom-native-vm-differential.md` and diff instruction and constant streams against one instrumented browser ground truth.
- For short-TTL tokens, route to `playbooks/short-ttl-inline-proxy.md`: send the real request from inside the token-computing harness via a Promise-based resource interceptor.
<!-- END PLAYBOOK_CORE_WORKFLOW -->
- packed or VM-like code: preserve the original artifact, recover structure incrementally, and label verified semantics
- replay handoff: export a stable artifact bundle before writing Node or Python delivery code

## Best-Tool Baseline

Use built-in scripts for routing, evidence, artifacts, and repeatability. Use specialist tools only for the narrow job they are good at:

- source maps or original modules first, before any deobfuscation pass
- `scripts/recover_string_table.js` for obfuscator.io string tables — webcrack as its engine, an optional dependency (`npm install`; Node 22 or 24); exit 1 and no output file when it could not
- `scripts/decode_string_array_runtime.js` for plain or base64 tables without webcrack, on any Node
- `scripts/decode_eval_wrapper.js` for the classic `eval(function(p,a,c,k,e,d){…})` packer shell (verified on a rebuilt payload)
- `scripts/unbundle.js` for webpack (4 / 5) output and browserify bundles: one file per module, moved verbatim, and a `runtime.js` that does what the inputs did (`runtime.mjs` when the bundle is an ES module). Enter the bundle alone when every module is in it; enter the bundle and the chunk files it loads — `node scripts/unbundle.js main.js <chunk.js> … --out <dir>`, the file with the bootstrap first (with `runtimeChunk` that is the runtime file) — and all of them go into one tree; enter one chunk file to read it. A webpack bundle inside another bundler's module wrapper (esbuild's, bun's) is cut too, the wrapper kept. (verified: webpack 4.47 and 5.113 in production, development, as ES module, with lazy chunks, a shared chunk, runtimeChunk; browserify 17; esbuild 0.27 around one bundle; one bundle nobody here built: esprima's distribution file)
- a bundle that loads chunks, handed over alone, is refused: exit 1, nothing written, the message says which chunks it asks for. Chunk files it asks for that are not given are named, and the tree fails with a reason when one of them is needed
- `scripts/run_ast_pipeline.js` for the step after the string table: fold constants, prune dead branches, split sequences, inline string arrays / object maps / one-line functions, unroll switch loops — on the syntax of current code (`?.`, `??`, class fields, BigInt; v1.9.4, acorn + astring). For reading; each pass keeps behaviour, and it refuses to write a file whose printed text does not read back as the tree it printed — and never writes over its input. (v1.9.7: the edges a review found are samples now — what a removed branch declares, a `"use strict"` that must not become a directive, the order arguments are evaluated in — plus a property test that cleans random programs and compares.) A file that still has its string table is refused; `--force` runs anyway and says the result is for reading only. (verified: every pass has a sample; the modern-syntax bundles; the chunk-loading sets with their chunk files; nine bundles from installed packages answer the same before and after — parse trees, obfuscation output, validation results, a command-line status line —, among them a 3.2 MB ES module)
- start with `scripts/inspect_obfuscation_family.js`: it names which of the lines above applies (`next_tools`)
- the Evidence column of references/scripts-catalog.md says what the tests prove about each script: 12 are run on real tool output, 47 only on plain input, 106 are only asked for their usage (started as `--help` and never given an input — that says they load; not what they do), and 0 are never started by a test
- every script under `scripts/` answers `--help` with its usage on stdout and exit 0, and nothing else of it runs (v1.9.10): ask before guessing at an argument. "usage only" in the Evidence column means just that — the script was started for its usage line, and no test ever gave it an input
- a script with "usage only" or "not from a tool" in that column is not held to anything on real tool output: what it says about a real target is its own reading, to be checked; the scripts with real-sample evidence are the ones a test holds to what the real tools wrote
- no third-party unbundler is verified here for webpack: on bundles built for the 1.8.7 review webcrack 2.16 unpacked a browserify one and returned no bundle for webpack 5
- `wakaru` for modern minified output where syntax normalization and readability matter more than runtime truth
- `ast-grep`, Babel, or `recast` for small targeted structural transforms
- `humanify` or another LLM renamer only after sanitizing code and only when identifier recovery is worth sending snippets outside the workspace

Do not let external deobfuscators replace evidence. Every recovered field, cookie, signer input, or replay helper still needs a verified browser observation or a local replay artifact.

For broader comparison against adjacent reverse-engineering skills and tools, see the internal comparison notes (not part of the public export).

## Publication Safety Gate

Before publishing this public skill, run `bash scripts/check_public_release.sh` from the public repository root. The public package must not contain:

- private site notes, live captures, credentials, cookies, tokens, or customer-specific paths
- generated `tmp/`, cache, `__pycache__`, `.pyc`, or local benchmark output tracked by git
- absolute local user paths, bearer tokens, GitHub tokens, cloud keys, JWTs, or private keys
- unsanitized snippets that identify a live target beyond generic examples

Keep private corpora and local validation bundles in the private workspace. Publish only generic playbooks, scripts, templates, and sanitized examples.

## Primary References

- `references/env-rebuild-recipes.md`
- `references/misdiagnosis-patterns.md`
- `references/header-fingerprint-tokens.md`
- `references/toolchain-bootstrap.md`
- `references/standard-workflow-cookbook.md`
- `references/stage-gates.md` — hard entry/exit conditions, time-boxes, fallback chain
- `references/decision-handoff.md` — delta-only handoff protocol between stages/sessions
- `references/task-types.md`
- `examples/case-walkthrough-combinatorial-gates.md` — sanitized narrative: combinatorial env gates + calibration oracles
- `examples/case-walkthrough-timer-selfcheck-and-fake-200s.md` — sanitized narrative: timer self-checks, time-derived keys, 200-fake-data maze

Note: the verbatim-harness scaffolding generator referenced in the full
edition is distributed with the private workspace only; this public package
documents the equivalent rules in `references/env-rebuild-recipes.md`.
- `references/stages/locate.md`
- `references/stages/runtime.md`
- `references/stages/recover.md`
- `references/stages/replay.md`
- `references/rules/evidence-rules.md`
- `references/rules/runtime-first.md`
- `references/rules/routing-rules.md`
- `references/rules/replay-rules.md`

## Publishing Note

This public variant is intended for sharing as a reusable skill package. Keep private fixtures, live captures, and customer- or site-specific notes in a separate private workspace or repository.
