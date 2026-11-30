---
description: Make browser-only JS run locally (Node sandbox stubs, timers, probes, calibration)
argument-hint: [challenge.js or page dir]
allowed-tools: Bash, Read, Write, Edit, Glob, Grep
---

Route through js-reverse-ops environment rebuild: read
references/env-rebuild-recipes.md (10 verified cards) before writing any stub.
Write the collector from those cards: this bundle has no generator for it
(the one that writes a collector belongs to the full edition, which is not
this repository).
Never pass host eval/Function/builtins into vm contexts (card 3); arm real
timers with microtask-exception no-ops (card 4); calibrate against an in-process
oracle before trusting tokens (card 10).
