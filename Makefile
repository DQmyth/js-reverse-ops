# Every target here mirrors a CI job. If `make check` passes and CI does not,
# that is a bug in this file — fix it here rather than working around it.
.DEFAULT_GOAL := check
.PHONY: check benchmarks trigger-evals syntax validate release-scan tests gym help

check: tests gym benchmarks trigger-evals syntax validate
	@echo ""
	@echo "✓ check passed — mirrors the CI workflow"

tests:
	node --test tests/unit/*.test.js tests/property/*.test.js tests/performance/*.test.js
	@if [ -d tests/integration ] && [ -f scripts/export_public_skill.js ] && [ -f assets/public-export-manifest.json ]; then \
	  node --test tests/integration/*.test.js; \
	else echo '(integration layer requires the private workspace layout — skipped)'; fi

gym:
	node scripts/gym_generate_targets.js --out gym-targets >/dev/null
	node scripts/gym_run.js --targets gym-targets
	node scripts/gym_generic_solver.js --targets gym-targets
	rm -rf gym-targets

benchmarks:
	node scripts/run_public_benchmarks.js

trigger-evals:
	node scripts/run_trigger_evals.js

syntax:
	@for f in scripts/*.js; do node --check "$$f" || exit 1; done
	@node scripts/generate_scripts_catalog.js --check
	@echo "syntax OK"

validate:
	bash scripts/check_public_release.sh

# What this target looks for is what everyone knows (credentials, home paths, token shapes): the
# words that name anything particular are not written in this tree — not whole, and not in
# pieces, as four of them were here until v1.9.9. They are in the list the export is made with,
# and reach this scan as a file when the pipeline that exports runs it (JSRO_BANNED_PATTERNS_FILE;
# see scripts/check_public_release.sh).
release-scan:
	@bash scripts/check_public_release.sh --scan-only

help:
	@echo 'targets: check (default) | benchmarks | trigger-evals | syntax | validate | release-scan'
