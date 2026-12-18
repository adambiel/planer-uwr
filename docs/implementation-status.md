# Implementation status

This file records observed repository state and command output. A roadmap item is
not complete until the relevant checks have actually run and their result is
recorded here.

## PR roadmap

| PR | Branch | Status |
|---:|---|---|
| 001 | `chore/baseline-ci-and-status` | Merged locally as `16e9401`; not pushed |
| 002 | `spike/usos-api-discovery` | Ready for review; API host unconfirmed, completeness unknown |
| 003 | `feat/catalog-domain-v2` | Not started |
| 004 | `feat/ii-catalog-adapter-v2` | Not started |
| 005 | `feat/usos-api-importer` | Not started |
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
