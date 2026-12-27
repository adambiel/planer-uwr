# Implementation status

This file records observed repository state and command output. A roadmap item is
not complete until the relevant checks have actually run and their result is
recorded here.

## PR roadmap

| PR | Branch | Status |
|---:|---|---|
| 001 | `chore/baseline-ci-and-status` | Merged locally as `16e9401`; not pushed |
| 002 | `spike/usos-api-discovery` | Accepted and merged locally; API host unconfirmed, completeness unknown |
| 002a | `spike/usosweb-html-discovery` | Accepted and merged locally; public HTML probe returned two pages, catalog completeness unknown |
| 002b | `spike/usosweb-full-enumeration` | Accepted locally; 41 pages, 20,209 unique codes; user confirmed completeness for the observed 2026-12-20 catalog |
| 003 | `feat/catalog-domain-v2` | Accepted and merged locally as `5ffc98b`; not pushed |
| 004 | `feat/ii-catalog-adapter-v2` | Accepted and merged locally as `178a78f`; not pushed; 18 offline tests and build checks pass; live scraper output unavailable |
| 005 | `feat/usosweb-html-scraper` | Accepted and merged locally as `0444696`; not pushed; 28 Python tests and build checks pass; full 261-detail run recorded below |
| 006 | `feat/catalog-import-pipeline` | Accepted and merged locally as `1881a52`. |
| 007 | `feat/plan-schema-v2` | Accepted and merged locally as `4d5c514`. |
| 010 | `feat/catalog-multisource-ui` | Accepted and merged locally as `8dd36ae`. |
| 008 | `feat/program-requirement-engine` | Accepted and merged locally as `d7818ac`. |
| 008a | `feat/course-prerequisites` | Accepted and merged locally as `c6619aa`. |
| 008b | `feat/required-course-deadline` | Accepted and merged locally as `7e858bf`. Plan merged as `2c36c08`. |
| 009 | `feat/isim-program-v1` | Accepted and merged as `6b44119`, pushed with `2e957b5`. Both programs are drafts. |
| 011 | `feat/isim-requirements-ui` | Accepted and merged locally as `4c9e748`. |
| 011a | `feat/manual-requirement-confirmations` | Accepted and merged locally as `015417a`. |
| 012 | `test/isim-e2e-and-docs` | Local verification passed. Awaiting acceptance. |
| 013 | `chore/runtime-modernization-spike` | Not started |

## Baseline environment

- Runtime selected for this repository: Meteor release 2.16, installed through
  npm package `meteor@2.16.0` as in the Dockerfile.
- Docker builder/runtime image: Node 14.17-slim; MongoDB service: 4.4.
- Scraper requires Python `~=3.10.0` and Scrapy. The scraper was not run during
  baseline checks because it performs external requests.

## Commands and observed results

| Command | Result |
|---|---|
| `docker compose --env-file .env.example config -q` | Passed (exit 0). |
| `docker build --check .` | Passed: “Check complete, no warnings found.” |
| `docker build --target builder --tag planer-uwr-webapp:pr001-test .` | First attempt failed because `METEOR@2.16.0` is not a valid release identifier. After correcting it to `METEOR@2.16`, the same command passed. The resolver upgraded package selections inside the build container; the repository lock file was not regenerated. |
| `docker build --tag planer-uwr-webapp:pr001 .` | Passed; full runtime image built successfully. |
| `python3 -m unittest discover -s planer-uwr-scraping -p 'test_*.py' -v` | Passed: 1 offline test. Before adding the CLI guard to `fixects.py`, the new test failed on import because the module executed its command-line path. |
| `python3 -c 'import ast,pathlib; files=list(pathlib.Path("planer-uwr-scraping").rglob("*.py")); [ast.parse(p.read_text(), filename=str(p)) for p in files]; print(f"parsed {len(files)} Python files")'` | Passed: parsed 6 Python files using Python 3.12.3. |
| `npm test --prefix planer-uwr-webapp` | Blocked (exit 127): `npm: command not found`. `meteor` is also unavailable on the host. |
| `docker run --rm --workdir /home/appuser/planer-uwr-webapp --entrypoint /home/appuser/.meteor/meteor planer-uwr-webapp:pr001-test test --once --driver-package meteortesting:mocha` | Blocked: the Node 14 slim image lacks `ps`; the local Mongo test service was unavailable (`ECONNREFUSED 127.0.0.1:3001`), so no test results were produced. |
| Attempt to install `procps` in the Node 14 slim test image | Blocked: its Debian Stretch package sources return 404; tests did not start in that attempt. |

The host `npm test` suite could not be run in this environment. The GitHub
Actions workflow added in PR 001 runs it on Ubuntu 22.04 with Meteor release
2.16. The workflow also runs the full Docker build without publishing an image.

Independent read-only review completed with no remaining blockers. The reviewer
confirmed that the Python test uses an isolated temporary file, verifies the
updated record and preservation of unmatched data, and is discovered by CI.

## PR 002: USOS API discovery

- Official API documentation confirms anonymous `fac/search`, `courses/search`,
  `courses/course`, and `terms_index` calls; `courses/search` is limited to 20
  results per page and 100 per query. Faculty `course_count` is approximate, so
  it cannot prove full-catalog completeness by itself.
- One manual curl GET failed before HTTP with DNS error `Could not resolve host:
  usosapps.uni.wroc.pl` (exit 6). Running `python3 -m usos_probe.probe` from
  `planer-uwr-scraping/` made three sequential public GETs (two faculty searches
  and `terms_index`); all failed DNS before HTTP and the probe exited 1. No
  `fac_id`, HTTP status, result counts, or course responses were obtained.
  Catalog completeness remains `unknown`.
- After the user confirmed that `usosweb.uwr.edu.pl` resolves to
  `lb.uni.wroc.pl` / `156.17.93.137`, a single GET to
  `https://usosweb.uwr.edu.pl/services/fac/search` returned HTTP 404 from nginx.
  The web host is reachable but is not confirmed as the API base URL; do not
  switch the probe configuration to it.
- `python3 -m unittest discover -s planer-uwr-scraping -p 'test_*.py' -v`:
  passed, 6 tests; `python3 -m compileall -q planer-uwr-scraping`: passed.
- The scraper and live probe were not run against other services. The probe is
  read-only, sequential, rate-limited, capped at 100 course results per query,
  and emits a report to stdout without importing data into the application.
- Independent read-only review found no blockers. It verified the GET-only
  behavior, request bounds, unknown/partial completeness handling, and offline
  coverage for pagination, duplicate IDs, DNS errors, ambiguous unit matches,
  and absence of OAuth parameters.

## PR 002a: public USOSweb HTML discovery

- Added `planer-uwr-scraping/usos_probe/html_probe.py`, a GET-only probe with a
  maximum of three pages, a 10-second default timeout, and a 250 ms delay
  between requests. It extracts course codes, visible names, the HTML-declared
  element count, and the next-page URL. Duplicate detail links for a code are
  counted and collapsed.
- The first public page returned HTTP 200 and declared 20,209 elements, with
  30 elements per page and an explicit next-page URL. A two-page run returned
  HTTP 200 for both requests, parsed 60 unique course codes, observed 60
  secondary duplicate links, and found more pages. Completeness is therefore
  `partial`; no full-catalog claim is made.
- The live run was:
  `python3 -c 'from usos_probe.html_probe import run_probe; r=run_probe(max_pages=2); print({k:r[k] for k in ("request_count","declared_elements_count","parsed_course_count","unique_course_count","duplicate_course_link_count","duplicate_course_codes","has_more_pages","catalog_completeness")}); print("http_statuses:", [x["http_status"] for x in r["requests"]]); print("errors:", [x["error"] for x in r["requests"]])'`
  from `planer-uwr-scraping/`; result: 2 requests, statuses `[200, 200]`,
  declared count 20,209, unique count 60, `has_more_pages: true`,
  `catalog_completeness: partial`.
- `python3 -m unittest discover -s . -p 'test_*.py' -v` from
  `planer-uwr-scraping/`: passed, 10 tests. `python3 -m compileall -q .` and
  `git diff --check`: passed.
- `docker compose --env-file .env.example config -q`: passed;
  `docker build --check .`: passed with no warnings;
  `docker build --tag planer-uwr-webapp:pr002a-test .`: passed.
- Independent review identified that the HTML-declared count cannot prove
  completeness by itself. The probe was changed to report `partial` when
  another page is indicated and `unknown` after the visible pagination ends;
  an offline test now verifies it never promotes the HTML count to `complete`.
- Reviewer re-review: no remaining blockers.
- This probe is only a discovery spike. The public page’s HTML count and
  pagination have not been independently reconciled; do not treat it as a
  complete catalog or use it for production import.

## PR 002b: full visible USOSweb HTML enumeration

- Added `planer-uwr-scraping/usos_probe/html_enumerate.py`. It requests 500
  catalog items per page sequentially, allows at most 100 pages, waits at least
  one second between GETs by default, uses a 30-second timeout, requires HTTPS,
  blocks cross-origin/non-HTTPS redirects, and validates same-host pagination
  offsets before following them. It keeps course codes in memory and prints a
  summary plus a SHA-256 digest; it does not save descriptions or a catalog.
- First checked the site's 500-item option with one anonymous GET: HTTP 200,
  5,948,055 HTML bytes, 500 unique codes, and a next-page URL at offset 500.
- Full command from `planer-uwr-scraping/`: `python3 -m
  usos_probe.html_enumerate`. Result: 41 GETs, all HTTP 200; the terminal page
  had no next-page URL; declared count 20,209; 20,209 unique course codes;
  20,209 repeated secondary course links; no duplicate codes across pages;
  count matched the declared value. Course-code SHA-256:
  `a17712f83c8cdb2fd6195fc944dc3bf4e687523ed63caa84c7322e95fd3ee0d8`.
  `enumeration_status` is `pagination_exhausted`; `catalog_completeness`
  remains `unknown` because the HTML count is not independent verification.
- `python3 -m unittest discover -s . -p 'test_*.py' -v` from
  `planer-uwr-scraping/`: passed, 14 tests. `python3 -m compileall -q .` and
  `git diff --check`: passed.
- `docker compose --env-file .env.example config -q`, `docker build --check .`,
  and `docker build --tag planer-uwr-webapp:pr002b-test .`: passed.
- After reviewing the full enumeration summary (41 HTTP 200 pages, terminal
  pagination reached, 20,209 unique codes matching the declared count, no
  cross-page duplicates), the user explicitly confirmed catalog completeness
  on 2026-12-20. This is a human acceptance of the observed snapshot. The
  probe itself remains conservative and reports `catalog_completeness: unknown`
  without that human decision; future catalog changes require a new run.

## PR 003: catalog domain v2

- Added pure TypeScript/Zod schemas in `imports/domain/catalog/` for
  source-qualified course, course edition, academic term, ECTS state, import
  manifest, and snapshot. `parseCatalogSnapshot` checks global UID
  uniqueness, manifest counts/provider, and course/term references.
- Added `imports/api/catalog-compat.ts` to map the existing Informatics
  `Course` type to the new course/edition records. The existing schema,
  Mongo collection/index, plan storage, and UI contract are unchanged.
- Added server test cases for namespaced IDs, ECTS unknown/estimated handling,
  partial snapshot parsing, manifest count/reference errors, and legacy mapping.
- `npm test --prefix planer-uwr-webapp`: blocked on host because `npm` is not
  installed. The first container attempt also failed because the test
  container had no MongoDB at `127.0.0.1:3001`. With an ephemeral local Mongo
  replica set on port 3001, this Meteor test command passed: 9 server tests.
  The volume supplies the final test source to the builder image:

  ```bash
  docker run --rm --network host \
    --volume /home/adameczek/git/adamek/planer-uwr/planer-uwr-webapp/tests/main.ts:/home/appuser/planer-uwr-webapp/tests/main.ts:ro \
    --workdir /home/appuser/planer-uwr-webapp \
    --entrypoint /home/appuser/.meteor/meteor \
    planer-uwr-webapp:pr003-builder test --once --driver-package meteortesting:mocha
  ```

  Meteor emitted a non-fatal warning that `ps` is unavailable; the client
  tests require a browser driver and were not run.
- `docker compose --env-file .env.example config -q`, `docker build --check .`,
  `docker build --tag planer-uwr-webapp:pr003-test .`, and `git diff --check`:
  passed.
- Independent read-only review: no blockers. Reviewer confirmed global UID
  uniqueness, reference/count checks, unknown ECTS semantics, and legacy
  adapter compatibility.

## PR 004: Informatics Scrapy catalog adapter

- Added `planer-uwr-scraping/catalog_adapter.py`, a standard-library-only,
  offline adapter for existing `courses.json` and `offer.json`. It emits a
  catalog v2 snapshot plus separate `localClassifications` and `legacyMetadata`
  arrays. Source semester labels remain unchanged; no normalized academic term
  is fabricated. Missing ECTS is `unknown`/`null`, and snapshot completeness
  remains `unknown` because the Scrapy outputs do not carry a completeness
  manifest.
- The fixtures use two source-backed examples observed through bounded public
  GETs on 2026-12-20: `courses` ID 4496 (ECTS 1) and `offer` ID 2500 (ECTS 6).
  An intentionally malformed fixture tests rejected rows. No full scraper was
  run. Local `output/courses.json` and `output/offer.json` are absent and
  ignored by Git.
- The same limited source checks found the current detail pages use
  `.table-infobox`; existing spiders still query `#table-info`. This PR does
  not change spiders, so a fresh full Scrapy run remains unverified and may
  fail at those selectors.
- `python3 -m unittest discover -s planer-uwr-scraping -p 'test_*.py' -v`:
  passed, 18 tests. `python3 -m compileall -q planer-uwr-scraping`: passed.
- `docker compose --env-file .env.example config -q`, `docker build --check .`,
  `docker build --tag planer-uwr-webapp:pr004-test .`, and `git diff --check`:
  passed. Docker check reported no warnings.
- `python3 catalog_adapter.py --courses fixtures/courses.json --offer
  fixtures/offer.json` from `planer-uwr-scraping/`: passed; emitted 2 courses,
  2 editions, 0 fabricated academic terms, ECTS values 1 and 6, and an
  `unknown` completeness manifest.
- Independent read-only review: no blockers. Reviewer confirmed source-backed
  fixture fidelity, deterministic source/semester edition IDs, preserved
  classification/legacy metadata, and conservative completeness/ECTS handling.

## Decision update: USOS ingestion source

- User-directed project decision: use the public USOSweb HTML catalog as the USOS ingestion source, following the pagination tested in PR002b. The earlier API discovery remains historical evidence and is not the basis for PR005.
- Evidence: the 2026-12-20 enumeration made 41 sequential GET requests (all HTTP 200), reached the terminal listing page, and collected 20,209 unique codes without cross-page duplicates. The user confirmed completeness for that observed snapshot only.
- PR005 verified current detail selectors on a bounded Mathematics Institute sample and implemented separate list/detail completeness reporting. A full 261-item detail run was later performed on 2026-12-26; results and field assessment are recorded below.
- The roadmap branch was renamed from `feat/usos-api-importer` to `feat/usosweb-html-scraper`; implementation is on that branch.

## PR 005: USOSweb Mathematics Institute scraper

- User clarified the HTML fields to use: the listing row's short description and its separate “Strona przedmiotu” link; this compatibility applies only to Instytut Matematyczny. Other units are excluded.
- Read-only discovery identified unit code `2812` and action `method=faculty_organized&jed_org_kod=2812`. On 2026-12-20 the listing declared 261 items, served 30 per page, and used a dynamic `tabef26_offset`/`tabef26_limit` continuation URL.
- Bounded online CLI command from `planer-uwr-scraping/`: `python3 -m usosweb.scrape --max-pages 1 --max-details 2 --output /tmp/usosweb-pr005-smoke.json --cache-dir /tmp/usosweb-pr005-cache`. It returned HTTP 200 for one list page and two details; output had 30 courses, 4 editions, no errors, and manifest `partial` because only one of the list pages was requested. Canonical ECTS stayed `unknown`; source metadata retained observed raw ECTS text and term/hours/assessment fields.
- Bounded list-only command from `planer-uwr-scraping/`: `python3 -m usosweb.scrape --max-pages 20 --max-details 0 --output /tmp/usosweb-pr005-math-list.json --cache-dir /tmp/usosweb-pr005-cache`. Result: 9 pages total (first page from cache, 8 network GETs), all HTTP 200; 261 unique codes matched the source's declared count, terminal page reached, no errors. Completeness remains `unknown` because the count is from the same source.
- Added `planer-uwr-scraping/usosweb/parser.py` and `scrape.py`: same-origin HTTPS, sequential requests, at least one-second inter-request delay, bounded retry/backoff, local persistent page cache, explicit detail limit, conservative manifest, atomic JSON output. Detail extraction keeps ECTS as raw conditional metadata and emits canonical ECTS as `unknown`.
- Added small source-backed fixtures and ten offline tests in `planer-uwr-scraping/test_usosweb.py`. Full Python suite: `python3 -m unittest discover -s planer-uwr-scraping -p 'test_*.py' -v` passed, 28 tests. `--max-details` rejects values above 261.
- Validation: `python3 -m compileall -q planer-uwr-scraping` passed; `docker compose --env-file .env.example config -q` passed; `docker build --check .` passed with no warnings; `docker build --tag planer-uwr-webapp:pr005-test .` passed; `git diff --check` passed.
- Independent read-only review: no blockers after adding the hard 261-detail limit and exact unit-code matching. The full detail run for all 261 items was performed on 2026-12-26; see the result section below.


## PR005 full detail run and field assessment (2026-12-26)

- Command: `python3 -m usosweb.scrape --max-pages 20 --max-details 261 --output /tmp/usosweb-pr005-full-20261226.json --cache-dir /tmp/usosweb-pr005-full-cache-20261226` from `planer-uwr-scraping/`. The first run was interrupted by a server restart after 191 cached HTML pages; rerun reused cache and exited 0.
- Result: 9/9 listing responses and 261/261 detail responses HTTP 200; terminal listing reached; 261 unique codes matched declared count; 261/261 detail pages parsed; 660 editions emitted; zero parser/request errors. Overall manifest remained `unknown` because the declared listing count is not independent evidence. JSON and cache are stored under `/tmp`, outside Git.
- Assessment: all 261 course details had raw ECTS text, but 32 reported `(brak)` and some values were conditional variants (for example `0 LUB 5.00 LUB 11.00`). All 660 canonical ECTS values remain `unknown`. All 660 edition entries had cycle, date period, hours, and assessment text. Listing short descriptions were present for 164 courses and missing for 97; detail short descriptions are used as fallback when available.


## User decision: ECTS variants and plan-entry selection (2026-12-26)

- User proposed that ECTS be variant-based and that the student choose the applicable value while planning. Recorded as a product decision in `ROADMAP.md` and `AGENTS.md`.
- Source ECTS alternatives and their raw labels/provenance belong to the relevant `CourseEdition`. No source alternative is automatically mapped to ISIM, Informatics, or another program.
- A student's choice belongs to an individual plan entry and may select a source option or hold a manually entered value. It does not modify the shared catalog; different plan entries for the same course may have different selections.
- No selection means `unknown`, never zero. Evaluator/sums must use only explicit plan-entry selections. PR007 owns schema, migration, and export/import; PR008 evaluator semantics; PR010 UI.
- Legacy v1 plan migration must preserve entries and must not guess a variant mapping. Old items with no safe per-entry mapping remain unselected/unknown; explicitly user-entered custom-course ECTS may be preserved as a manual per-entry selection.
- This is a documented design decision only. No application behavior has been implemented or verified in this change.


## Scope decision after PR005

The user dropped backward compatibility. This supersedes the earlier v1 migration requirement. The MVP uses separate v2 storage and a common rules format. The next steps in ROADMAP §9 are 006 → 007 → 010 → 008 → 009 → 011 → 012. This is a planning change.

## PR006 catalog import pipeline

The server seeds rules at startup. The catalog is loaded explicitly from the complete JSON envelope of either adapter. Run these commands from `planer-uwr-webapp/` with development dependencies installed. The CLI uses the database named by `MONGO_URL`.

- `node .meteor/local/catalog/server/imports/cli.js --check tests/fixtures/im.json` validates without a database and prints the provider, completeness, revision and record count.
- `node .meteor/local/catalog/server/imports/cli.js --test tests/fixtures/ii.json` writes to isolated test collections. The live IM file and the II adapter output both report `unknown`.
- `npm run catalog:import -- --active FILE APPROVED_REVISION` requires a complete manifest and the exact revision independently confirmed by the operator. Partial inputs and reported errors are rejected in every mode.
- Each provider has a single published revision. Records are staged in batches, verified on readback and published by replacing one header. Previous revisions remain available to existing readers. The Meteor subscription `catalog.active` pins the active revisions until resubscription. Test collections are server-only. PR010 owns the UI.
- The full IM file from PR005 was copied to an isolated Docker workspace as `full.json`. `npm run catalog:import -- --test full.json` returned `unknown`, 921 records (261 courses, 660 editions). Of the editions, 102 had multiple source options, 162 had missing ECTS and 396 had one option. No unparsed ECTS remained. No option was assigned to a program.
- `CATALOG_TEST_IM_PATH=full.json npm run catalog:test` passed with Node 14.17.6 and an isolated MongoDB 4.4 instance. Tests used both adapter fixtures and interrupted the full import after 100 writes. The prior version stayed readable. Retry and replay returned the same 921 records. The test activated only a synthetic complete II manifest in a disposable database. No live II snapshot was available.
- `python3 -m unittest discover -s planer-uwr-scraping -p 'test_*.py'` passed 28 tests. `python3 -m compileall -q planer-uwr-scraping`, `docker compose --env-file .env.example config -q` and `docker build --check .` passed. Host `npm test --prefix planer-uwr-webapp` failed with `npm: command not found`.
- Independent review identified a stale subscription header, insufficient URL and edition checks and a single-batch interruption test. The changes pin the header, reject invalid metadata and exercise recovery with the full IM file.
- Parallel document research identified the [WMI student page](https://wmi.uwr.edu.pl/isim-studenci/), [2022 program](https://wmi.uwr.edu.pl/wp-content/uploads/sites/288/2024/04/program_isim_2022.pdf) and [October 2024 commentary](https://wmi.uwr.edu.pl/wp-content/uploads/sites/288/2024/10/komentarz-ISIM-10.2024-1.pdf). Later resolutions for the 2025 cohort still need verification before PR009.
- `docker build --tag planer-uwr-webapp:pr006-final .` and `docker build --target builder --tag planer-uwr-webapp:pr006-builder-final .` passed. `docker run --rm --network host --workdir /home/appuser/planer-uwr-webapp --entrypoint /home/appuser/.meteor/meteor planer-uwr-webapp:pr006-builder-final test --once --driver-package meteortesting:mocha` passed 9 server tests with a temporary local replica set on port 3001. The image lacked `ps` and emitted a warning. Browser tests require a browser driver and were not run.
- A local WebSocket smoke check (`node ddp.js` in the isolated Docker workspace) subscribed to `catalog.active` on the built image. It received one active II header and four matching records, no test IM data, and retained the same revision through replacement. The final independent review found no blockers. `git diff --check` and `git diff --cached --check` passed. CI includes the small-fixture integration checks. The optional full import check requires `CATALOG_TEST_IM_PATH`.

## PR007 plan schema v2

- PR006 was accepted and merged with `git merge --ff-only feat/catalog-import-pipeline` on local `main`. PR007 uses `feat/plan-schema-v2`.
- Plans use `planer-uwr:plans:v2` and an independent UUID per plan and entry. A plan can start without a program version. The UI accepts 1–30 semesters and optional manual ECTS from 0 to 100. Source options retain their value, ID and provenance. Missing selections contribute no credit and are counted separately.
- The storage layer validates the entire file before writing, blocks saving after failed reads, and rejects writes over a changed local copy. Imports skip identical plans, preserve local versions on ID conflicts and report missing references. v1 data is outside the new storage key.
- `node_modules/.bin/tsc --skipLibCheck --target es2018 --module commonjs --strict --types node,mocha --esModuleInterop --outDir /work/.meteor/local/plan-tests tests/plans.ts` followed by `npx -p mocha@9.2.2 mocha .meteor/local/plan-tests/tests/plans.js` passed 6 focused tests in a Node 14.17.6 container.
- Host `npm test --prefix planer-uwr-webapp` was blocked by missing npm. A temporary MongoDB 4.4 replica set on port 3001 and the PR006 builder with PR007 sources supplied via `docker cp -a planer-uwr-webapp/. pr007-suite:/home/appuser/planer-uwr-webapp/` ran `meteor test --once --driver-package meteortesting:mocha` via `docker start -a pr007-suite`. The initial copy without `-a` caused EACCES on `.meteor/versions`. The corrected run passed 14 server tests. The image emitted a non-fatal missing `ps` warning.
- `node_modules/.bin/tsc --noEmit --skipLibCheck --incremental false --pretty false` reported 12 existing TS7015 errors in `RuleEntry.tsx`, also present on `main`. No errors in changed files. `python3 -m unittest discover -s planer-uwr-scraping -p 'test_*.py'` passed 28 tests. `docker compose --env-file .env.example config -q` and `docker build --check .` passed.
- Independent review found missing edition warnings and numeric display edge cases. Implemented shared reference checks, bounded ECTS and localized formatting. Added tests for II edition references, moving and removing entries and duplicate IDs. Follow-up review found no blockers.
- `docker build --tag planer-uwr-webapp:pr007-final .` passed. `python3 /tmp/planer-pr007-ui.py` against the final image on loopback port 3077 used Firefox 157 and geckodriver 0.37.1 with a temporary profile. It created a three-semester plan, saved a manual course at 2.5 ECTS, reloaded, imported a second plan, inspected the exported JSON and reimported it without duplicates. An invalid v2 value triggered a visible error and stayed intact. `git diff --check` and `git diff --cached --check` passed.

## PR010 catalog and ECTS interface

- PR007 was merged locally with `git merge --ff-only feat/plan-schema-v2`. PR010 uses `feat/catalog-multisource-ui`.
- The planner reads catalog editions from Meteor. Search covers names and codes. Filters use source, term, discipline where explicitly indicated, II type and tags, exam and source ECTS. The list displays 40 editions at a time. The plan stores a source option, a manual number or no selection per entry.
- Test data require the server setting `METEOR_SETTINGS={"public":{"catalogMode":"test"}}`. The app shows a warning and subscribes only to `catalog.test`. The default subscription is `catalog.active` for confirmed revisions. Use an isolated test server for the test setting.
- With temporary MongoDB 4.4 on port 3001 and database `pr010`, `node .meteor/local/catalog/server/imports/cli.js --test full.json` imported 921 IM records from the PR005 file. The same command with `tests/fixtures/ii.json` imported 4 II records. Both manifests remained `unknown`. This yields 662 editions, including two II examples.
- `CATALOG_TEST_MONGO_URL=mongodb://127.0.0.1:3001 CATALOG_TEST_IM_PATH=full.json npm run catalog:test` passed, including recovery after 100 writes on the full IM dataset. `docker cp -a planer-uwr-webapp/. pr010-suite:/home/appuser/planer-uwr-webapp/` followed by `docker start -a pr010-suite` ran `meteor test --once --driver-package meteortesting:mocha` with 16 server tests passing. The missing `ps` warning was non-fatal. Host npm was unavailable.
- `python3 -m unittest discover -s planer-uwr-scraping -p 'test_*.py'` passed 28 tests. `docker compose --env-file .env.example config -q` and `docker build --check .` passed. `node_modules/.bin/tsc --noEmit --skipLibCheck --incremental false --pretty false` reported the same 12 TS7015 errors in `RuleEntry.tsx` as PR007.
- Independent review led to a single scroll container for semesters, a total count of missing choices, discipline and tag filters and a guard for source credits outside the plan range. Follow-up review found no blockers.
- `docker build --tag planer-uwr-webapp:pr010-final .` passed. Firefox with geckodriver on port 4447 tested the local app on port 3077. `python3 /tmp/planer-pr010-ui.py` verified 662 editions, loading more results, II tag and IM term filters, adding both sources, choosing zero, clearing, entering 2.5 manually and choosing 11 ECTS. It verified reload, keyboard drag from semester 2 to 3, export and reimport with the selection intact. The initial search expectation was corrected because the code prefix also matched Analiza matematyczna 1 (AI).
- `python3 /tmp/planer-pr010-active.py` against the same image and database without test settings showed zero editions and no test banner. `git diff --check` and `git diff --cached --check` passed.

## PR008 program requirement engine

- PR010 was accepted and merged locally with `git merge --ff-only feat/catalog-multisource-ui`. PR008 uses `feat/program-requirement-engine`.
- The pure TypeScript evaluator handles the eight rule kinds in ROADMAP §6. It reads plan selections, edition exam flags, classifications and manual decisions. The rules and classifications reference the document registry using `documentId:location`. Each cohort must have a required rule. A manual decision is scoped to the plan, program version and cohort.
- Repeated course UIDs count once. Missing or conflicting credits and exam flags yield `unknown` for affected rules. A missing classification affects category and variant checks. Advisory checks do not change the overall status. Tests use synthetic rules only. Official program data and the requirements UI belong to PR009 and PR011.
- `node_modules/.bin/tsc --skipLibCheck --target es2018 --module commonjs --strict --types node,mocha --esModuleInterop --outDir .meteor/local/program-tests tests/programs.ts` followed by `npx -p mocha@9.2.2 mocha .meteor/local/program-tests/tests/programs.js` passed 6 focused tests in Node 14.17.6.
- Host `npm test --prefix planer-uwr-webapp` failed because npm is unavailable. With a temporary MongoDB 4.4 replica set on port 3001, `docker cp -a planer-uwr-webapp/. pr008-suite:/home/appuser/planer-uwr-webapp/` and `docker start -a pr008-suite` ran `meteor test --once --driver-package meteortesting:mocha` using the PR006 builder. The first run failed 6 tests because Meteor translated BigInt exponentiation to Math.pow. Scaling decimal digits before conversion fixed this. The repeated run passed 22 server tests. The image emitted a non-fatal missing ps warning.
- `python3 -m unittest discover -s planer-uwr-scraping -p 'test_*.py'` passed 28 tests. `docker compose --env-file .env.example config -q` and `docker build --check .` passed. `node_modules/.bin/tsc --noEmit --skipLibCheck --incremental false --pretty false` reported 12 existing TS7015 errors in RuleEntry.tsx.
- Independent review led to checking classification references, binding manual decisions to their context and rejecting cohorts without required rules. Follow-up review found no blockers.
- `docker build --tag planer-uwr-webapp:pr008-final .` passed. `git diff --check` and `git diff --cached --check` passed.

## PR008a course prerequisites

- The accepted plan was merged locally with `git merge --ff-only docs/plan-course-prerequisites` at `24e8828`. PR008a adds `prerequisite` to the evaluator and validates the dependency graph per cohort.
- Each occurrence of the target course requires the prerequisite in an earlier plan semester. Results include both UIDs, semester lists and violations. A missing target gives `not-applicable`. When no required check applies, the overall result is `unknown`.
- `node_modules/.bin/tsc --skipLibCheck --target es2018 --module commonjs --strict --types node,mocha --esModuleInterop --outDir .meteor/local/program-tests tests/programs.ts` followed by `npx -p mocha@9.2.2 mocha .meteor/local/program-tests/tests/programs.js` passed 10 tests in Node 14.17.6 after restoring dependencies with `npm ci --no-optional --ignore-scripts --no-audit`. Four new tests cover the planned scenarios, moving entries, independent ECTS results, invalid identifiers and cycles.
- `python3 -m unittest discover -s planer-uwr-scraping -p 'test_*.py'` passed 28 tests. `docker compose --env-file .env.example config -q` and `docker build --check .` passed. Host `npm test --prefix planer-uwr-webapp` was blocked by missing npm. The container check `node_modules/.bin/tsc --noEmit --skipLibCheck --incremental false --pretty false` reported the same 12 existing errors in RuleEntry.tsx.
- Independent read-only review found no blockers. The tests use synthetic dependencies. Actual program mappings require source verification in PR009.
- With a temporary MongoDB 4.4 replica set on port 3001, `docker cp -a planer-uwr-webapp/. pr008a-suite:/home/appuser/planer-uwr-webapp/` and `docker start -a pr008a-suite` ran `meteor test --once --driver-package meteortesting:mocha` using the PR006 builder. All 26 server tests passed. The missing `ps` warning was non-fatal.
- `docker build --tag planer-uwr-webapp:pr008a-test .` and `git diff --check` passed.

## PR008b required course deadline

- Local `main` received PR008a via `git merge --ff-only feat/course-prerequisites` and the approved plan via `git merge --no-edit docs/plan-required-course-deadline`. PR008b uses `feat/required-course-deadline`.
- Optional `maxSemester` shares the plan's integer range of 1–30. The first occurrence determines whether the course is scheduled on time. The result includes the limit and first semester, or null for a missing course. A late or absent course returns `not-fulfilled`. Rules without a limit still check presence alone.
- `node_modules/.bin/tsc --skipLibCheck --target es2018 --module commonjs --strict --types node,mocha --esModuleInterop --outDir .meteor/local/program-tests tests/programs.ts` initially reported the missing deadline result field. After implementation, compilation and `npx -p mocha@9.2.2 mocha .meteor/local/program-tests/tests/programs.js` passed 13 tests, including three new deadline tests.
- Host `npm test --prefix planer-uwr-webapp` was blocked by missing npm. With an isolated MongoDB 4.4 replica set on port 3001, `docker cp -a planer-uwr-webapp/. pr008b-suite:/home/appuser/planer-uwr-webapp/` and `docker start -a pr008b-suite` ran `meteor test --once --driver-package meteortesting:mocha` using the PR006 builder. All 29 server tests passed despite a missing ps warning.
- `python3 -m unittest discover -s planer-uwr-scraping -p 'test_*.py'` passed 28 tests. `docker compose --env-file .env.example config -q` and `docker build --check .` passed. The container check `node_modules/.bin/tsc --noEmit --skipLibCheck --incremental false --pretty false` reported the same 12 existing errors in RuleEntry.tsx.
- Independent read-only review found no blockers. Tests use synthetic rules. PR009 covers program-specific deadlines and PR011 covers their display.
- `docker build --tag planer-uwr-webapp:pr008b-test .` and `git diff --check` passed. The build reported 81 dependency vulnerabilities in the runtime bundle, including 3 critical, as in PR010.

## PR009 program drafts for the 2025 cohort

- Branch `feat/isim-program-v1` from `main` at `009ed35`. The two [ISIM](programs/isim/source-register.md) and [engineering](programs/informatyka-inzynierska/source-register.md) registers link to the JSON files bundled under `imports/domain/programs/data`. Both versions are drafts. No GUI changes.
- Read the three user PDFs with `pdftotext -layout` and checked SHA-256 with `sha256sum programs_docs/*.pdf`. Retrieved the II programme, classification and public offer with `curl -fsSL`. Checked IM course identities using `docker exec planer-pr010-db mongo --quiet planer` and a read-only query on the PR005 test records. A Python check compared every mapped UID and name with the source records and checked registered references. ISIM has 50 rules and 39 mappings. Engineering has 43 rules and 198 mappings. Zero rules lack a source reference.
- The ISIM draft requires IM probability 1 R by semester 4 and measure and integration in an earlier semester. The user instruction for 2025 differs from the 2026 commentary on withdrawal date and alternatives. Actual completion and exceptions require confirmation. The engineering programme uses annex 1 of resolution 163/2023.
- Added equivalents for required courses and prerequisites, including cycle validation, and cumulative planned ECTS through a semester. No ECTS values are assigned by the rules. The last semester total is advisory. The required diploma review checks 200 ECTS before adding the diploma credits. A manual check covers the entire 182 ECTS ISIM pool, including additional courses outside the mapping.
- Focused compilation initially failed before the drafts were exported. The first run exposed an unknown result for an elective plan containing the separate WEPPO course. Explicit course sets fixed this. After review, `node_modules/.bin/tsc --skipLibCheck --target es2018 --module commonjs --strict --resolveJsonModule --types node,mocha --esModuleInterop --outDir .meteor/local/program-tests tests/programs.ts tests/program-data.ts` and `npx -p mocha@9.2.2 mocha .meteor/local/program-tests/tests/program*.js` passed 21 tests in Node 14.17.6.
- Host `npm test --prefix planer-uwr-webapp` failed because npm is unavailable. With an isolated MongoDB 4.4 replica set on port 3001, `docker cp -a planer-uwr-webapp/. pr009-final:/home/appuser/planer-uwr-webapp/` and `docker start -a pr009-final` ran `meteor test --once --driver-package meteortesting:mocha` using the PR006 builder. All 37 server tests passed. The missing ps warning was non-fatal. The runner requires a browser or TEST_BROWSER_DRIVER for client tests.
- `python3 -m unittest discover -s planer-uwr-scraping -p "test_*.py"` passed 28 tests. `docker compose --env-file .env.example config -q` and `docker build --check .` passed. The container check `node_modules/.bin/tsc --noEmit --skipLibCheck --incremental false --pretty false` reported the same 12 existing TS7015 errors in RuleEntry.tsx.
- Independent read-only review identified the 182 ECTS scope, diploma credit overlap and unsupported variant label for numerical analysis. The follow-up review found no blockers for draft status. The scope of the L limit, course equivalences, thematic tags and the ISIM withdrawal exception still require human approval.
- `docker build --tag planer-uwr-webapp:pr009-test .`, `git diff --check` and `git diff --cached --check` passed.
- The user accepted PR009. `git switch main` and `git merge --ff-only feat/isim-program-v1` advanced local main from `009ed35` to `6b44119`. Acceptance covers the implementation. Both programmes remain drafts pending review of the individual requirements.

## PR011 program requirements UI

- Branch `feat/isim-requirements-ui` from `2e957b5`. The plan page saves the selected program version via `savePlan`. The expandable panel shows the cohort, draft status, all five outcomes, deadlines, prerequisites, contributing courses, missing data and source references. An unavailable version remains visible. A duration mismatch displays a warning.
- `npm ci --no-optional --ignore-scripts --no-audit` restored the dependencies in the Node 14 container. The initial type check saw a stale copy of RuleEntry.tsx after copying over an existing directory. On a fresh mount, `node_modules/.bin/tsc --noEmit --skipLibCheck --incremental false --pretty false` passed.
- `node_modules/.bin/tsc --skipLibCheck --target es2018 --module commonjs --strict --resolveJsonModule --jsx react --types node,mocha --esModuleInterop --outDir .meteor/local/ui-tests tests/requirements-ui.tsx` followed by `npx -p mocha@9.2.2 mocha .meteor/local/ui-tests/tests/requirements-ui.js` passed two tests. With isolated MongoDB 4.4 on port 3001, `docker start -a pr011-final-suite` ran `meteor test --once --driver-package meteortesting:mocha` with 39 passing server tests. The builder emitted a non-fatal missing ps warning.
- `python3 -m unittest discover -s planer-uwr-scraping -p "test_*.py"` passed 28 tests. `docker compose --env-file .env.example config -q`, `docker build --check .`, `docker build --tag planer-uwr-webapp:pr011-final .`, `git diff --check` and `git diff --cached --check` passed. The runtime install reported 81 dependency vulnerabilities, including 3 critical.
- `PYTHONPATH=/tmp/pr011-browser PLAYWRIGHT_BROWSERS_PATH=/tmp/pr011-browsers python3 /tmp/pr011-check.py` passed against the final image at 127.0.0.1:3081. Chromium checked program selection, reload, filtering, missing credits, manual review, import, mouse drag from semester 3 to 4, prerequisite re-evaluation and 390 px viewport width. The isolated preview uses an empty catalog and a local test plan.
- Independent review prompted clearer late-course text, immediate prerequisite feedback, row-level assertions and a minimum height for the plan. Follow-up review found no blockers.

## PR011a manual requirement confirmations

- The user accepted PR011 and requested PR011a. On local main, `git merge --ff-only feat/isim-requirements-ui` advanced to `4c9e748`. `git merge --no-edit docs/plan-manual-requirements` included the approved plan in `e394654`. Implementation uses `feat/manual-requirement-confirmations`.
- Each plan can store optional `manualConfirmations` for a program version, cohort and rule. Only applicable manual modules receive decisions. Confirmation and undo use the existing v2 save path. A failed save leaves the displayed decision intact. Existing plans without this field load normally.
- Focused compilation first reported missing confirmation APIs, then required the project's ESNext library definitions for Object.fromEntries. `node_modules/.bin/tsc --skipLibCheck --target es2018 --lib esnext,dom --module commonjs --strict --resolveJsonModule --jsx react --types node,mocha --esModuleInterop --outDir .meteor/local/confirmation-tests tests/plans.ts tests/program-data.ts tests/requirements-ui.tsx` followed by `npx -p mocha@9.2.2 mocha .meteor/local/confirmation-tests/tests/*.js` passed 19 tests. `node_modules/.bin/tsc --noEmit --skipLibCheck --incremental false --pretty false` passed.
- With the isolated PR011 MongoDB 4.4 replica set on port 3001, `docker start -a pr011a-final-suite` ran `meteor test --once --driver-package meteortesting:mocha` with 42 passing server tests. The missing ps warning was non-fatal. `python3 -m unittest discover -s planer-uwr-scraping -p "test_*.py"` passed 28 tests. `docker compose --env-file .env.example config -q` and `docker build --check .` passed.
- Independent review identified a change in confirmation order on repeated saves and a panel message that could persist across plans. Both were fixed. Follow-up review found no blockers.
- `docker build --tag planer-uwr-webapp:pr011a-final .` passed. The runtime install reported 81 dependency vulnerabilities, including 3 critical. `PYTHONPATH=/tmp/pr011-browser PLAYWRIGHT_BROWSERS_PATH=/tmp/pr011-browsers python3 /tmp/pr011a-check.py` passed in Chromium on the final image at 127.0.0.1:3082. The isolated preview uses an empty catalog. The test imported a plan, confirmed the measure course, checked filtering, reload and program switching, moved the course into semester 4, verified the independent prerequisite failure, revoked the confirmation and simulated a stale tab. The UI showed a storage error and retained the previous status.
- `git diff --check` and `git diff --cached --check` passed.

## PR012 browser acceptance and documentation

- Branch `test/isim-e2e-and-docs` from `015417a`. The [README](../README.md) describes the local preview, Compose, catalog import, JSON exchange and classification review. The CI Docker job runs the same browser scenario as the local script. The GitHub workflow was parsed locally and has yet to run on GitHub.
- `git worktree add --detach /tmp/planer-pr012-validation 2d357c3` created a clean checkout of the implementation. From there `PYTHONPATH=/tmp/pr011-browser PLAYWRIGHT_BROWSERS_PATH=/tmp/pr011-browsers bash planer-uwr-webapp/tests/e2e/run.sh` exited 0 with Python 3.12.3, Playwright 1.66.1, Chromium and Docker 29.10.0. The script ran `docker build --tag planer-uwr-webapp:e2e .` using cached layers. The checkout stayed clean and the temporary network was removed.
- The isolated MongoDB 4.4 instance received the existing fixtures through the real CLI with `--test`. IM imported 2 records and II imported 4, both `unknown`, yielding 3 editions. A first run encountered a connection reset during startup. The readiness check now retries. A second run exposed an ambiguous drag handle and button selector, fixed by using the button label.
- Chromium created an ISIM plan, added a mathematics course and an II course, checked missing credits, selected 11 source ECTS and entered 3.5 manually, confirmed a requirement and reloaded. It exported v2 JSON and imported it in a fresh browser context, checked 14.5 ECTS and the confirmation, revoked it and switched to engineering. The test values are user choices in the scenario.
- `docker compose --env-file .env.example -p planer-pr012 up --build -d` served the default catalog on port 7777. The README import command using `planer-pr012_default` and the test server on port 7778 showed one IM edition with the test warning. The default instance showed zero editions. The test containers were stopped.
- `python3 -m unittest discover -s planer-uwr-scraping -p "test_*.py"` passed 28 tests. `docker start -a pr012-suite` ran `meteor test --once --driver-package meteortesting:mocha` with 42 passing server tests and the existing missing ps warning. In the Node 14.17.6 container, `npm run catalog:test` passed validation, isolation, replay and interruption recovery with a disposable database. `node_modules/.bin/tsc --noEmit --skipLibCheck --incremental false --pretty false`, `docker build --check .`, `docker compose --env-file .env.example config -q`, `bash -n planer-uwr-webapp/tests/e2e/run.sh` and `git diff --check main..HEAD` passed.
- Independent review prompted limiting the importer input files, handling cleanup errors separately and documenting the Compose network. Follow-up review found no blockers. The browser test uses fixtures only. The live catalog completeness and the [ISIM](programs/isim/source-register.md) and [engineering](programs/informatyka-inzynierska/source-register.md) source reviews remain open.

## II scraper and catalog v2

- Follow-up to PR012 on `feat/ii-scraper-catalog-v2` from `1a93a0c`. Both Scrapy spiders were present. The live detail pages use `table.table-infobox`, Polish exam values and two different hour layouts. The old selectors used `#table-info` and row positions. The scraper now reads field labels and passes both sources through `adapt_records` to produce the v2 bundle. The existing offline adapter remains available.
- The original empty project name prevented `uv sync --frozen` from parsing pyproject.toml. After correcting the name in both project files, the command installed Python 3.10.22 and Scrapy 2.5.1 from the existing lock. The initial focused test failed on missing bundle functions. After implementation and review, `uv run --project planer-uwr-scraping --frozen python -m unittest discover -s planer-uwr-scraping -p 'test_*.py'` passed 33 tests. `python3 -m compileall -q planer-uwr-scraping` passed.
- In an isolated working directory, `/tmp/pr012a-venv/bin/python /home/adameczek/git/adamek/planer-uwr/planer-uwr-scraping/scrap.py --max-details 1` made 7 requests including robots checks, with a configured one-second delay per spider. The five listing/detail responses returned HTTP 200. One course from each source produced two editions, zero errors and a `partial` manifest. The second run reused five cached responses. No full crawl was run.
- Offline replay of those cached details returned course 4496 with 1 ECTS and no exam, and offer 2500 with 6 ECTS and an exam. The importer command `node .meteor/local/catalog/server/imports/cli.js --check` rejected the partial sample and validated a separate two-course schema test with status `unknown` and four records. No sample was imported. `npm run catalog:test` passed on isolated MongoDB 4.4.
- Independent review prompted stricter URL checks, handling failed initialization and tests for publication and sample limits. Follow-up review found no blockers. `docker compose --env-file .env.example config -q`, `docker build --check .`, `docker build --tag planer-uwr-webapp:ii-scraper-test .`, `git diff --check` and `git diff --cached --check` passed. Full catalog coverage remains unverified.

## Local catalog launcher

- The user accepted the II scraper. `git merge --ff-only feat/ii-scraper-catalog-v2` advanced local main to `8744a8f`. The launcher uses `feat/local-catalog-launcher`.
- `/tmp/pr012a-venv/bin/python -u planer-uwr-scraping/scrap.py --full --output /home/adameczek/planer-ii/ii.json` finished with 396/396 semester details and 664/664 offer details, 403 and 666 requests respectively, no cache hits and no manifest errors. An offline comparison of the cached lists against the exported course IDs, terms and URLs found an exact match for all 1060 entries. The five semester lists span winter 2024/25 through winter 2026/27. The snapshot remains `unknown`.
- A read-only MongoDB export from `planer-pr010-db` restored the 261 IM courses and 660 editions to `~/planer-ii/im.json`. The original observation timestamp is absent from the stored header, so the file uses the extraction time. The importer reproduced the original revision `6aa2dca80b32c19c7f853849dd2914e2c7e8a178c52cff6c54bd0ab8f580ddb5`. No new IM crawl was needed.
- `./start.sh` and `PLANER_CATALOG_DIR=../../../planer-ii ./start.sh` built the application, checked both catalogs and imported them into isolated test collections. The initial relative path test exposed a tar directory change and was fixed. Missing files stopped startup. Repeated launches retained the same revisions and counts. The readiness check retried an initial HTTP connection reset and succeeded. MongoDB showed 921 IM and 2120 II records for the selected revisions and no active catalog heads.
- Chromium at `http://localhost:3077/` showed 1720 editions, 660 IM and 1060 II. The browser test added a course from each provider, selected ECTS, opened the 50 ISIM and 43 engineering rules and verified the selected program after reload.
- `bash -n start.sh`, `docker compose -p planer-local -f compose.local.yml config -q`, `docker build --check .`, `git diff --check` and `git diff --cached --check` passed. `/tmp/pr012a-venv/bin/python -m unittest discover -s planer-uwr-scraping -p "test_*.py"` passed 33 tests. Independent review found no blockers and prompted clarification of the IM detail limit and the relative path check.

## II semester editions in program requirements · 2026-12-27

- `git merge --ff-only feat/local-catalog-launcher` advanced local main to `7cdf4e6`. The fix is on `fix/ii-semester-course-requirements`.
- The two programs matched offer IDs 254 and 281. The local II catalog uses separate IDs on semester lists. Compared the course data in `~/planer-ii/ii.json` and added the verified IDs to the rules and classifications. The source registers document the mappings, including advanced Logic for ISIM.
- The new regression tests reproduced the failure before the fix. In `/tmp/pr011-lock`, `node_modules/.bin/tsc --noEmit --skipLibCheck --incremental false --pretty false` passed. The focused compilation of `tests/program-data.ts` and `tests/requirements-ui.tsx` followed by `npx -p mocha@9.2.2 mocha .meteor/local/ii-check/tests/*.js` gave 13 passes and one 2-second timeout. With `--timeout 10000` all 14 passed. `docker start -a ii-req-suite` ran `meteor test --once --driver-package meteortesting:mocha` with 44 server tests passing. The missing `ps` warning was followed by successful MongoDB startup.
- `/tmp/pr012a-venv/bin/python -m unittest discover -s planer-uwr-scraping -p "test_*.py"` passed 33 tests. `docker build --check .`, `docker compose -p planer-local -f compose.local.yml config -q` and `./start.sh` succeeded. The readiness check retried a connection reset. The build reported dependency warnings including 81 npm audit findings.
- Chromium via Playwright at `http://localhost:3077/` showed “Brak w planie” on the old container. After replacement, adding winter 2026/27 Logic to semester 1 and summer 2025/26 Programming Methods to semester 2 showed “Spełnione” for both in each program.
- Independent review confirmed all eight IDs and found no blockers. The reviewer flagged a separate risk of counting ECTS twice when a plan includes both the offer and semester versions. `git diff --check` and `git diff --cached --check` passed.
