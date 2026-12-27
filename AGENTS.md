# AGENTS.md — Planer ISIM

## Source of truth
- Read `ROADMAP.md` before implementation. It is the product and architecture plan.
- `docs/implementation-status.md` records observed progress only; do not mark a task done without command output/evidence.
- Current source code is authoritative for implementation details. The roadmap is not proof that a feature exists.

## Repository facts
- Monorepo: `planer-uwr-webapp/` (Meteor/React/TypeScript) and `planer-uwr-scraping/` (Python/Scrapy).
- Current project started as a no-login fork/snapshot. Confirm live Git history and working tree before creating branches.
- Use the new domain model for Informatics and ISIM. Backward compatibility with legacy catalogs, plans and rule formats is out of scope.

## Engineering rules
- No rewrite of the stack as part of the ISIM MVP.
- Keep source provider IDs namespaced (`provider:externalId`). Never assume numeric IDs are globally unique.
- Keep raw source data, normalized catalog data, program-specific classifications, and student plans as distinct layers.
- Treat USOS ECTS simplification as an estimate unless independently verified. Missing data is `unknown`, never 0.
- Preserve source-reported ECTS alternatives on the relevant `CourseEdition`, including raw labels, provenance and the original course or edition scope. Do not infer which alternative applies to ISIM, Informatics, or another program. A student's selected ECTS value belongs to that specific plan entry; missing selection remains `unknown` and contributes no numeric total.
- Scrape only the public USOSweb offer of Instytut Matematyczny for the USOS adapter (observed unit code `2812`). Other units have incompatible descriptions and must be excluded. Record listing/detail completeness separately and fail closed on partial snapshots. Do not treat historical API discovery as authorization to build an API client.
- All import operations must be idempotent and preserve the last known-good catalog on failure. Reject partial snapshots. Allow validated `unknown` snapshots only in an explicitly selected, isolated test catalog with visible status. Activate only confirmed snapshots per provider.
- Keep the rule evaluator pure TypeScript: no Meteor, MongoDB, React, filesystem, or network dependencies.
- Version program requirements by cohort and record the official source for every rule. Draft rules are not official rules.
- Use the separate `planer-uwr:plans:v2` key and versioned v2 export/import. Leave v1 data untouched. Suspend autosave after a failed read or validation.
- Keep public HTML scraping read-only, throttled, cached, same-origin, and respectful of source terms. Never bypass login, CAPTCHA, or access controls; do not launch a full high-volume detail crawl automatically.

## Agent coordination
- Read-only research may run concurrently.
- Do not run multiple write agents in the same checkout. Use separate Git worktrees/branches for parallel implementation.
- Follow the order in ROADMAP §9: 006 → 007 → 010 → 008 → 008a → 008b → 009 → 011 → 011a → 012. Keep one PR per branch. Research the 2025 cohort documents in parallel with PR006.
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
- The public HTML catalog structure/pagination changes or a requested scrape cannot establish a complete snapshot;
- the applicable ISIM curriculum version for the target cohort is ambiguous;
- an official rule cannot be mapped to a source document/page/table;
- a storage operation could lose a user plan;
- the build cannot be reproduced and no defensible fix is known;
- a task would require credentials, personal student data, bypassing access controls, or production writes.

## Current USOS ingestion decision
- Current implementation direction is the public HTML catalog at `https://usosweb.uwr.edu.pl`, based on the bounded/full-list evidence recorded for PR002b in `docs/data-sources/usos-uwr.md`.
- PR002 API research is historical context only. Do not implement API ingestion unless the user changes this decision.
- PR002b confirmed the whole visible catalog snapshot on 2026-12-20 (41 pages, 20,209 unique codes) after explicit user confirmation. PR005 is narrower: the public Mathematics Institute listing reported 261 courses on 2026-12-20, with 30 rows per page and dynamic offsets. This does not prove later snapshots.
- Before detail crawling, run a bounded smoke test and report its request count, delay, fields, and outcome. Never run a full detail crawl automatically in tests/CI. The scraper CLI defaults to listing-only; detail requests require an explicit `--max-details` value capped at the observed 261-item list.
- Preserve the exact source URL and observed values; unknown fields remain unknown.
