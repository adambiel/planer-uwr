"""Sequential, read-only attempt to enumerate every page of the UWr USOSweb catalog."""

import argparse
import hashlib
import json
import sys
import time
from datetime import datetime, timezone
from urllib.parse import parse_qs, urlencode, urljoin, urlparse
from urllib.error import HTTPError
from urllib.request import HTTPRedirectHandler, build_opener

from usos_probe.html_probe import DEFAULT_BASE_URL, get_html, parse_catalog_page


PAGE_SIZE = 500
MAX_PAGES = 100
DEFAULT_DELAY_SECONDS = 1.0
DEFAULT_TIMEOUT_SECONDS = 30


class SameOriginRedirectHandler(HTTPRedirectHandler):
    def redirect_request(self, request, response, code, message, headers, new_url):
        old = urlparse(request.full_url)
        new = urlparse(new_url)
        if old.scheme != "https" or new.scheme != "https" or old.netloc != new.netloc:
            raise HTTPError(new_url, code, "cross-origin or non-HTTPS redirect blocked", headers, response)
        return super().redirect_request(request, response, code, message, headers, new_url)


def get_html_same_origin(url, timeout=DEFAULT_TIMEOUT_SECONDS):
    opener = build_opener(SameOriginRedirectHandler())
    return get_html(url, timeout=timeout, opener=opener.open)


def _initial_url(base_url):
    parsed_base = urlparse(base_url)
    if parsed_base.scheme != "https" or not parsed_base.netloc:
        raise ValueError("base_url must be an HTTPS origin")
    params = {
        "_action": "katalog2/przedmioty/szukajPrzedmiotu",
        "cp_showDescriptions": "0",
        "cp_showGroupsColumn": "0",
        "cp_cdydsDisplayLevel": "2",
        "f_tylkoWRejestracji": "0",
        "f_obcojezyczne": "0",
        "method": "default",
        "kierujNaPlanyGrupy": "0",
        "pattern": "",
        "prz_kod_pattern": "",
        "tab0350_offset": "0",
        "tab0350_limit": str(PAGE_SIZE),
        "tab0350_order": "2a1a",
    }
    return urljoin(base_url.rstrip("/") + "/", "kontroler.php") + "?" + urlencode(params)


def _valid_next_url(url, base_url, expected_offset):
    candidate = urlparse(url)
    expected = urlparse(base_url)
    query = parse_qs(candidate.query)
    try:
        offset = int(query.get("tab0350_offset", [""])[0])
        limit = int(query.get("tab0350_limit", [""])[0])
    except ValueError:
        return False
    return (
        candidate.scheme == "https"
        and candidate.netloc == expected.netloc
        and candidate.path == "/kontroler.php"
        and offset == expected_offset
        and limit == PAGE_SIZE
    )


def run_enumeration(
    base_url=DEFAULT_BASE_URL,
    max_pages=MAX_PAGES,
    timeout=DEFAULT_TIMEOUT_SECONDS,
    delay_seconds=DEFAULT_DELAY_SECONDS,
    request_fn=get_html_same_origin,
    sleep_fn=time.sleep,
    progress_fn=None,
):
    if not 1 <= max_pages <= MAX_PAGES:
        raise ValueError(f"max_pages must be between 1 and {MAX_PAGES}")
    if delay_seconds < 0.25:
        raise ValueError("delay_seconds must be at least 0.25")

    current_url = _initial_url(base_url)
    requests = []
    seen_codes = set()
    duplicate_codes = set()
    duplicate_link_count = 0
    declared_count = None
    next_page_url = None
    terminal_page_reached = False
    failure = None

    for page_number in range(max_pages):
        if requests:
            sleep_fn(delay_seconds)
        result = request_fn(current_url, timeout=timeout)
        requests.append({
            "page": page_number + 1,
            "http_status": result.get("http_status"),
            "error": result.get("error"),
        })
        if result.get("http_status") != 200:
            failure = "http_or_network_error"
            break

        page = parse_catalog_page(result.get("html", ""), current_url)
        if page["elements_count"] is None:
            failure = "missing_declared_count"
            break
        if declared_count is None:
            declared_count = page["elements_count"]
        elif page["elements_count"] != declared_count:
            failure = "declared_count_changed"
            break

        duplicate_link_count += page["duplicate_course_link_count"]
        for course in page["courses"]:
            if course["code"] in seen_codes:
                duplicate_codes.add(course["code"])
            seen_codes.add(course["code"])

        next_page_url = page["next_page_url"]
        if progress_fn:
            progress_fn({
                "page": page_number + 1,
                "unique_course_count": len(seen_codes),
                "declared_elements_count": declared_count,
                "has_next_page": bool(next_page_url),
            })
        if not next_page_url:
            terminal_page_reached = True
            break
        if not _valid_next_url(next_page_url, base_url, (page_number + 1) * PAGE_SIZE):
            failure = "unexpected_pagination_url"
            break
        if page_number + 1 >= max_pages:
            break
        current_url = next_page_url

    exhausted = terminal_page_reached and failure is None
    codes_digest = hashlib.sha256("\n".join(sorted(seen_codes)).encode("utf-8")).hexdigest()
    return {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "base_url": base_url,
        "page_size": PAGE_SIZE,
        "request_count": len(requests),
        "requests": requests,
        "declared_elements_count": declared_count,
        "unique_course_count": len(seen_codes),
        "unique_count_matches_declared_count": declared_count == len(seen_codes),
        "duplicate_course_codes_across_pages": sorted(duplicate_codes),
        "duplicate_course_link_count": duplicate_link_count,
        "terminal_page_reached": terminal_page_reached,
        "enumeration_status": "pagination_exhausted" if exhausted else "partial" if seen_codes else "failed",
        "catalog_completeness": "unknown",
        "failure": failure,
        "course_codes_sha256": codes_digest,
        "first_codes": sorted(seen_codes)[:10],
        "last_codes": sorted(seen_codes)[-10:],
    }


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base-url", default=DEFAULT_BASE_URL)
    parser.add_argument("--max-pages", type=int, default=MAX_PAGES)
    parser.add_argument("--timeout", type=int, default=DEFAULT_TIMEOUT_SECONDS)
    parser.add_argument("--delay-seconds", type=float, default=DEFAULT_DELAY_SECONDS)
    args = parser.parse_args(argv)

    def report_progress(state):
        print(
            f"page {state['page']}: unique={state['unique_course_count']} / "
            f"declared={state['declared_elements_count']} next={state['has_next_page']}",
            file=sys.stderr,
            flush=True,
        )

    report = run_enumeration(
        base_url=args.base_url,
        max_pages=args.max_pages,
        timeout=args.timeout,
        delay_seconds=args.delay_seconds,
        progress_fn=report_progress,
    )
    print(json.dumps(report, ensure_ascii=False, indent=2))
    return 0 if report["enumeration_status"] == "pagination_exhausted" else 1


if __name__ == "__main__":
    raise SystemExit(main())
