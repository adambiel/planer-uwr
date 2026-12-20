"""Scrape the public Mathematics Institute offer from UWr USOSweb."""

import argparse
import hashlib
import json
import os
import tempfile
import time
from datetime import datetime, timezone
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import parse_qs, quote, urlencode, urljoin, urlparse
from urllib.request import HTTPRedirectHandler, Request, build_opener

from usosweb.parser import parse_detail_page, parse_listing_page


BASE_URL = "https://usosweb.uwr.edu.pl"
UNIT_CODE = "2812"
UNIT_NAME = "Instytut Matematyczny"
PAGE_SIZE = 30
MAX_PAGES = 100
MAX_DETAIL_REQUESTS = 261
REQUEST_DELAY_SECONDS = 1.0
TIMEOUT_SECONDS = 20
RETRIES = 2


class SameOriginRedirectHandler(HTTPRedirectHandler):
    def redirect_request(self, request, response, code, message, headers, new_url):
        old = urlparse(request.full_url)
        new = urlparse(new_url)
        if old.scheme != "https" or new.scheme != "https" or old.netloc != new.netloc:
            raise HTTPError(new_url, code, "cross-origin or non-HTTPS redirect blocked", headers, response)
        return super().redirect_request(request, response, code, message, headers, new_url)


def initial_listing_url(base_url=BASE_URL, unit_code=UNIT_CODE):
    parsed = urlparse(base_url)
    if parsed.scheme != "https" or not parsed.netloc:
        raise ValueError("base_url must be an HTTPS origin")
    params = {
        "_action": "katalog2/przedmioty/szukajPrzedmiotu",
        "jed_org_kod": unit_code,
        "method": "faculty_organized",
        "tab0350_offset": "0",
        "tab0350_limit": "500",
        "tab0350_order": "2a1a",
        "cp_showDescriptions": "1",
        "cp_showGroupsColumn": "1",
        "cp_cdydsDisplayLevel": "2",
        "f_tylkoWRejestracji": "0",
        "f_obcojezyczne": "0",
        "kierujNaPlanyGrupy": "0",
    }
    return urljoin(base_url.rstrip("/") + "/", "kontroler.php") + "?" + urlencode(params)


def _read_url(url, timeout=TIMEOUT_SECONDS):
    opener = build_opener(SameOriginRedirectHandler())
    request = Request(url, headers={
        "Accept": "text/html",
        "User-Agent": "PlanerISIM-USOSweb/0.1 (read-only catalog scraper)",
    }, method="GET")
    with opener.open(request, timeout=timeout) as response:
        return response.getcode(), response.geturl(), response.read().decode("utf-8", "replace")


def _fetch(url, request_fn=_read_url, sleep_fn=time.sleep, attempts=RETRIES):
    last_error = None
    for attempt in range(attempts + 1):
        try:
            status, final_url, body = request_fn(url)
            if status == 200:
                return {"status": status, "url": final_url, "html": body, "error": None}
            last_error = "HTTP {}".format(status)
        except (HTTPError, URLError, OSError, TimeoutError) as error:
            last_error = str(error)
        if attempt < attempts:
            sleep_fn(min(2 ** attempt, 8))
    return {"status": None, "url": url, "html": "", "error": last_error or "request failed"}


def _next_offset(url):
    query = parse_qs(urlparse(url).query)
    candidates = []
    for key, values in query.items():
        if key.endswith("_offset"):
            try:
                candidates.append((int(values[0]), key))
            except (ValueError, IndexError):
                pass
    return max(candidates)[0] if candidates else None


def _valid_next_url(url, base_url, expected_offset):
    target = urlparse(url)
    origin = urlparse(base_url)
    if target.scheme != "https" or target.netloc != origin.netloc or target.path != "/kontroler.php":
        return False
    query = parse_qs(target.query)
    offset_keys = [key for key in query if key.endswith("_offset")]
    limits = []
    for key in offset_keys:
        prefix = key[:-len("_offset")]
        try:
            offset = int(query[key][0])
            limit = int(query[prefix + "_limit"][0])
        except (KeyError, ValueError, IndexError):
            continue
        if offset == expected_offset and limit > 0:
            limits.append((offset, limit))
    return bool(limits)


def _atomic_json(path, value):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    descriptor, temporary = tempfile.mkstemp(prefix=path.name + ".", suffix=".tmp", dir=str(path.parent))
    try:
        with os.fdopen(descriptor, "w", encoding="utf-8") as output:
            json.dump(value, output, ensure_ascii=False, indent=2, sort_keys=True)
            output.write("\n")
        os.replace(temporary, path)
    except Exception:
        try:
            os.unlink(temporary)
        except OSError:
            pass
        raise


def _atomic_text(path, value):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    descriptor, temporary = tempfile.mkstemp(prefix=path.name + ".", suffix=".tmp", dir=str(path.parent))
    try:
        with os.fdopen(descriptor, "w", encoding="utf-8") as output:
            output.write(value)
        os.replace(temporary, path)
    except Exception:
        try:
            os.unlink(temporary)
        except OSError:
            pass
        raise


def run_scrape(
    base_url=BASE_URL,
    unit_code=UNIT_CODE,
    unit_name=UNIT_NAME,
    max_pages=MAX_PAGES,
    max_details=0,
    delay_seconds=REQUEST_DELAY_SECONDS,
    request_fn=_read_url,
    sleep_fn=time.sleep,
    cache_dir=None,
    refresh_cache=False,
):
    """Fetch the unit listing and, optionally, a bounded number of details.

    Detail requests are opt-in via ``max_details``. Zero means listing-only.
    Completeness is never inferred from the HTML-declared count alone.
    """
    if not 1 <= max_pages <= MAX_PAGES:
        raise ValueError("max_pages must be between 1 and {}".format(MAX_PAGES))
    if not 0 <= max_details <= MAX_DETAIL_REQUESTS:
        raise ValueError("max_details must be between 0 and {}".format(MAX_DETAIL_REQUESTS))
    if delay_seconds < 1:
        raise ValueError("delay_seconds must be at least 1 second")

    cache_dir = Path(cache_dir) if cache_dir else None
    memory_cache = {}

    def cached_request(url):
        if not refresh_cache and url in memory_cache:
            return 200, url, memory_cache[url]
        cache_path = cache_dir / (hashlib.sha256(url.encode("utf-8")).hexdigest() + ".html") if cache_dir else None
        if cache_path and not refresh_cache and cache_path.exists():
            body = cache_path.read_text(encoding="utf-8")
            memory_cache[url] = body
            return 200, url, body
        response = request_fn(url)
        status, final_url, body = response
        if status == 200:
            memory_cache[url] = body
            if cache_path:
                _atomic_text(cache_path, body)
        return status, final_url, body

    current_url = initial_listing_url(base_url, unit_code)
    courses = {}
    listing_requests = []
    detail_requests = []
    errors = []
    declared_count = None
    terminal_page_reached = False
    listing_failed = False
    current_offset = 0

    for page_number in range(max_pages):
        if listing_requests:
            sleep_fn(delay_seconds)
        result = _fetch(current_url, cached_request, sleep_fn)
        listing_requests.append({"url": result["url"], "httpStatus": result["status"], "error": result["error"]})
        if result["status"] != 200:
            listing_failed = True
            errors.append("listing request failed: {}".format(result["error"]))
            break

        page = parse_listing_page(result["html"], result["url"], unit_code=unit_code, unit_name=unit_name)
        if page["declaredCount"] is None:
            listing_failed = True
            errors.append("listing page has no declared count")
            break
        if declared_count is None:
            declared_count = page["declaredCount"]
        elif page["declaredCount"] != declared_count:
            listing_failed = True
            errors.append("listing declared count changed during pagination")
            break

        for course in page["courses"]:
            existing = courses.get(course["externalId"])
            if existing and existing["name"] != course["name"]:
                errors.append("conflicting names for course {}".format(course["externalId"]))
                listing_failed = True
            elif existing:
                if not existing.get("description") and course.get("description"):
                    existing["description"] = course["description"]
            else:
                courses[course["externalId"]] = course

        next_url = page["nextPageUrl"]
        if not next_url:
            terminal_page_reached = True
            break
        expected_offset = current_offset + page["courseCount"]
        if not _valid_next_url(next_url, base_url, expected_offset):
            listing_failed = True
            errors.append("unexpected or non-monotonic listing URL")
            break
        if page_number + 1 >= max_pages:
            break
        current_offset = expected_offset
        current_url = next_url

    list_exhausted = terminal_page_reached and not listing_failed
    declared_matches = declared_count == len(courses) if declared_count is not None else False
    listing_completeness = "unknown"
    if listing_failed or (terminal_page_reached and not declared_matches):
        listing_completeness = "partial"
    elif list_exhausted and declared_matches:
        # Both values come from the same source; PR002b's confirmation is
        # specific to its 2026-12-20 snapshot and is not reusable here.
        listing_completeness = "unknown"
    else:
        listing_completeness = "partial"

    selected = list(courses.values())
    selected = selected[:max_details] if max_details else []
    details_by_code = {}
    for course in selected:
        if listing_requests or detail_requests:
            sleep_fn(delay_seconds)
        result = _fetch(course["sourceUrl"], cached_request, sleep_fn)
        detail_requests.append({"url": result["url"], "httpStatus": result["status"], "error": result["error"]})
        if result["status"] != 200:
            errors.append("detail request failed for {}: {}".format(course["externalId"], result["error"]))
            continue
        try:
            detail = parse_detail_page(result["html"], result["url"])
        except ValueError as error:
            errors.append("detail parse failed for {}: {}".format(course["externalId"], error))
            continue
        if detail.get("externalId") != course["externalId"] or detail.get("name") != course["name"]:
            errors.append("detail identity mismatch for {}".format(course["externalId"]))
            continue
        details_by_code[course["externalId"]] = detail

    editions = []
    source_metadata = []
    course_records = []
    for course in courses.values():
        uid = "uwr-usos:{}".format(course["externalId"])
        detail = details_by_code.get(course["externalId"])
        course_records.append({
            "uid": uid,
            "provider": "uwr-usos",
            "externalId": course["externalId"],
            "name": course["name"],
            "sourceUrl": course["sourceUrl"],
        })
        terms = detail["terms"] if detail else []
        for term in terms:
            edition_external = "{}:{}".format(course["externalId"], quote(term["termLabel"], safe=""))
            editions.append({
                "uid": "uwr-usos:{}".format(edition_external),
                "provider": "uwr-usos",
                "externalId": edition_external,
                "courseUid": uid,
                "academicTermUid": None,
                "termLabel": term["termLabel"],
                "ects": {"status": "unknown", "value": None},
            })
        source_metadata.append({
            "courseUid": uid,
            "unitCode": unit_code,
            "unitName": course["unitName"],
            "description": course.get("description") or (detail.get("shortDescription") if detail else None),
            "detailsFetched": detail is not None,
            "ectsRaw": detail.get("ectsRaw") if detail else None,
            "termMetadata": terms,
        })

    details_complete_for_listing = len(details_by_code) == len(courses) and len(selected) == len(courses)
    detail_completeness = "complete" if details_complete_for_listing else "partial" if details_by_code or detail_requests else "unknown"
    overall = "complete" if listing_completeness == "complete" and detail_completeness == "complete" else "partial" if listing_completeness == "partial" or detail_completeness == "partial" else "unknown"
    observed_at = datetime.now(timezone.utc).isoformat()
    count_data = {
        "courses": len(course_records),
        "courseEditions": len(editions),
        "academicTerms": 0,
    }
    canonical = {
        "manifest": {
            "provider": "uwr-usos",
            "snapshotId": hashlib.sha256(json.dumps({"courses": course_records, "editions": editions}, ensure_ascii=False, sort_keys=True).encode("utf-8")).hexdigest(),
            "observedAt": observed_at,
            "completeness": overall,
            "recordCounts": count_data,
            "errors": errors,
        },
        "courses": course_records,
        "courseEditions": editions,
        "academicTerms": [],
    }
    return {
        "snapshot": canonical,
        "sourceMetadata": source_metadata,
        "ingestion": {
            "unitCode": unit_code,
            "unitName": unit_name,
            "declaredListingCount": declared_count,
            "uniqueListingCount": len(courses),
            "listingCountMatchesDeclared": declared_matches,
            "listingCompleteness": listing_completeness,
            "detailCompleteness": detail_completeness,
            "detailsFetched": len(details_by_code),
            "listingRequests": listing_requests,
            "detailRequests": detail_requests,
            "listTerminalPageReached": terminal_page_reached,
            "errors": errors,
        },
    }


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base-url", default=BASE_URL)
    parser.add_argument("--unit-code", default=UNIT_CODE)
    parser.add_argument("--max-pages", type=int, default=MAX_PAGES)
    parser.add_argument("--max-details", type=int, default=0, help="detail GET cap; 0 skips all detail requests")
    parser.add_argument("--delay-seconds", type=float, default=REQUEST_DELAY_SECONDS)
    parser.add_argument("--output", default="output/usosweb-mathematics.json")
    parser.add_argument("--cache-dir", default="output/usosweb-cache")
    parser.add_argument("--refresh-cache", action="store_true")
    args = parser.parse_args(argv)
    result = run_scrape(
        base_url=args.base_url,
        unit_code=args.unit_code,
        max_pages=args.max_pages,
        max_details=args.max_details,
        delay_seconds=args.delay_seconds,
        cache_dir=args.cache_dir,
        refresh_cache=args.refresh_cache,
    )
    _atomic_json(args.output, result)
    print(json.dumps({
        "output": args.output,
        "manifest": result["snapshot"]["manifest"],
        "ingestion": result["ingestion"],
    }, ensure_ascii=False, indent=2))
    return 0 if result["snapshot"]["manifest"]["completeness"] != "partial" else 1


if __name__ == "__main__":
    raise SystemExit(main())
