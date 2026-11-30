# Runtime Stage

Use this stage when the target request, cookie, or signature depends on browser execution.

## Goals

- capture the real request
- correlate hooks, paused frames, and network truth
- preserve runtime artifacts that can feed provenance and replay

## Preferred Tools

- browser preflight and bridge health checks
- `analyze_target`
- request listing and initiator tracing
- function hooks and preload scripts
- paused-frame capture and normalization
- the root task files, written to the contract of `references/output-contract.md` (their one-step generator from a runtime summary is in the private workspace only)

## Exit Criteria

- runtime request is captured or runtime-first failure is documented
- request method, path, and field set are durable on disk
- runtime artifacts are sufficient for provenance or replay scaffolding
