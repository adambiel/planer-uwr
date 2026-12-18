# AGENTS.md — Planer ISIM

## Source of truth
- Read `ROADMAP.md` before implementation. It is the product and architecture plan.
- `docs/implementation-status.md` records observed progress only; do not mark a task done without command output/evidence.
- Current source code is authoritative for implementation details. The roadmap is not proof that a feature exists.

## Repository facts
- Monorepo: `planer-uwr-webapp/` (Meteor/React/TypeScript) and `planer-uwr-scraping/` (Python/Scrapy).
- Current project started as a no-login fork/snapshot. Confirm live Git history and working tree before creating branches.
- Keep existing Informatics behavior working while adding ISIM.

## Engineering rules
- No rewrite of the stack as part of the ISIM MVP.
- Keep source provider IDs namespaced (`provider:externalId`). Never assume numeric IDs are globally unique.
- Keep raw source data, normalized catalog data, program-specific classifications, and student plans as distinct layers.
- Treat USOS ECTS simplification as an estimate unless independently verified. Missing data is `unknown`, never 0.
- Do not silently drop catalog records because of API pagination limits. Record completeness and fail closed on partial snapshots.
- All import operations must be idempotent and preserve the last known-good catalog on failure.
- Keep the rule evaluator pure TypeScript: no Meteor, MongoDB, React, filesystem, or network dependencies.
- Version program requirements by cohort and record the official source for every rule. Draft rules are not official rules.
- Preserve local plans and provide schema-versioned migration/export/import.
- Keep all public API calls read-only, throttled, cached, and respectful of source terms.

## Agent coordination
- Read-only research may run concurrently.
- Do not run multiple write agents in the same checkout. Use separate Git worktrees/branches for parallel implementation.
- Each branch must implement one PR from `ROADMAP.md`; do not combine dependent PRs out of order.
- Main Codex is the orchestrator and integrator. Require a second review before merge.
- Do not push, merge to `main`, deploy, modify production data, or access secrets without explicit user authorization.

## Required workflow for each PR
1. Confirm current branch, clean/known working tree, and dependencies merged.
2. Read relevant code and tests; report a short implementation plan before editing.
3. Add/adjust tests first where practical.
4. Implement only the selected branch scope.
5. Run focused tests, then broader tests/build available in this repository.
6. Run `git diff --check`; inspect full diff for unintended changes.
7. Ask a read-only reviewer agent to inspect correctness, data-loss, security, and missing tests.
8. Fix findings, record exact commands/results in `docs/implementation-status.md`, and prepare a PR summary.
9. Stop. Do not start the next branch, push, merge, or deploy unless asked.

## Existing commands (verify before relying on them)
- Python scraper: from `planer-uwr-scraping/`, `python scrap.py` (requires Python 3.10 and Scrapy).
- Webapp test script: from `planer-uwr-webapp/`, `npm test` invokes `meteor test --once --driver-package meteortesting:mocha`.
- Docker: repo root `docker compose up --build`.
- `package.json` currently has no dedicated lint/typecheck/build scripts. Do not invent passing checks; add reliable checks in PR 001.

## Stop conditions
Stop and report rather than guess if:
- USOS cannot provide a provably complete catalog through supported public endpoints;
- the applicable ISIM curriculum version for the target cohort is ambiguous;
- an official rule cannot be mapped to a source document/page/table;
- a migration could lose a user plan;
- the build cannot be reproduced and no defensible fix is known;
- a task would require credentials, personal student data, bypassing access controls, or production writes.
