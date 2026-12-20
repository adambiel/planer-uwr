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
| 005 | `feat/usosweb-html-scraper` | Blocked before implementation: bounded detail-page smoke test returned no parseable course fields; PR002b list pagination still responds |
| 006 | `feat/catalog-import-pipeline` | Not started |
| 007 | `feat/plan-schema-v2` | Not started |
| 008 | `feat/program-requirement-engine` | Not started |
| 009 | `feat/isim-program-v1` | Not started |
| 010 | `feat/catalog-multisource-ui` | Not started |
| 011 | `feat/isim-requirements-ui` | Not started |
| 012 | `test/isim-e2e-and-docs` | Not started |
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
- Remaining evidence gap: detail pages and their current selectors have not been comprehensively crawled. PR005 must use a bounded online smoke test first and report list/detail completeness separately. A full detail crawl is not part of this documentation change.
- Roadmap branch name changed from `feat/usos-api-importer` to `feat/usosweb-html-scraper` to match the user-approved scope; no implementation branch has been created for PR005.

## PR 005 preflight: current USOSweb detail markup

- Branch `feat/usosweb-html-scraper` was created from current local `main`. No scraper implementation was started because the required bounded smoke test hit the stop condition in `AGENTS.md`.
- Read-only smoke test on 2026-12-20 made six HTTPS GETs total: two listing pages and four detail-page requests, with a one-second pause before detail requests. All returned HTTP 200 on `usosweb.uwr.edu.pl`. No full listing enumeration or high-volume detail crawl was run.
- The first listing page with `tab0350_limit=500` was 5,937,803 bytes and yielded a public detail URL. The detail response was about 39.5 KB and had a course-specific `<h1>`, but no `<table>`, `.table-infobox`, or `#table-info`; the word “ECTS” appeared only in the embedded catalog help text. No course ECTS/semester/exam value was established.
- The detail page therefore does not match the previously assumed static table markup. Do not emit a complete catalog or infer missing fields from course codes. PR005 is blocked until a public, stable detail representation is identified and verified with a small sample.
- Request sequence and observed results: (1) listing GET with `tab0350_offset=0&tab0350_limit=500&tab0350_order=2a1a`: HTTP 200, 5,937,803 bytes; (2) first returned detail URL for `prz_kod=26-FF-z1-e6-Hca`: HTTP 200, 39,547 bytes; (3) repeat listing GET with offset 0/limit 500/order 2a1a: HTTP 200; (4–6) three GETs to `https://usosweb.uwr.edu.pl/kontroler.php?_action=katalog2%2Fprzedmioty%2FpokazPrzedmiot&prz_kod=26-FF-z1-e6-Hca`: HTTP 200 each. The smoke used inline Python `urllib`, `Accept: text/html`, User-Agent `PlanerISIM-USOSweb-smoke/0.1 (read-only)`, and a 20-second timeout; it did not save or print full HTML.
