"""Bounded, read-only discovery probe for the public UWr USOS API."""

import argparse
import json
import os
import time
from datetime import datetime, timezone
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode, urljoin
from urllib.request import Request, urlopen


DEFAULT_BASE_URL = "https://usosapps.uni.wroc.pl"
DEFAULT_TIMEOUT_SECONDS = 10
MAX_PAGE_SIZE = 20
MAX_RESULTS_PER_QUERY = 100
REQUEST_DELAY_SECONDS = 0.25
TARGET_FACULTIES = (
    "Instytut Matematyczny",
    "Instytut Informatyki",
)


def get_json(base_url, path, params, timeout=DEFAULT_TIMEOUT_SECONDS, opener=None):
    """Issue one anonymous GET and return its status and decoded JSON body."""
    query = urlencode(params, doseq=True)
    url = urljoin(base_url.rstrip("/") + "/", path.lstrip("/"))
    if query:
        url = f"{url}?{query}"

    request = Request(
        url,
        headers={
            "Accept": "application/json",
            "User-Agent": "PlanerISIM-USOS-discovery/0.1 (read-only probe)",
        },
        method="GET",
    )
    open_url = opener or urlopen

    try:
        with open_url(request, timeout=timeout) as response:
            body = response.read().decode("utf-8")
            return {"http_status": response.getcode(), "data": json.loads(body)}
    except HTTPError as error:
        return {"http_status": error.code, "error": error.read().decode("utf-8", "replace")}
    except (URLError, OSError, ValueError) as error:
        return {"http_status": None, "error": str(error)}


def collect_course_search(search_page, max_results=MAX_RESULTS_PER_QUERY):
    """Collect at most 100 results and explicitly report pagination saturation."""
    if max_results < 1 or max_results > MAX_RESULTS_PER_QUERY:
        raise ValueError("max_results must be between 1 and 100")

    items = []
    starts = []
    seen_ids = set()
    duplicate_ids = []
    duplicate_set = set()
    next_page = False
    start = 0

    while start < max_results:
        starts.append(start)
        page = search_page(start)
        page_items = page.get("items", [])
        if not isinstance(page_items, list):
            page_items = []
        items.extend(page_items)

        for item in page_items:
            course_id = item.get("course_id") if isinstance(item, dict) else None
            if course_id is None:
                continue
            key = str(course_id)
            if key in seen_ids and key not in duplicate_set:
                duplicate_ids.append(key)
                duplicate_set.add(key)
            seen_ids.add(key)

        next_page = bool(page.get("next_page"))
        if not next_page:
            break
        if start + MAX_PAGE_SIZE >= max_results:
            break
        start += MAX_PAGE_SIZE

    return {
        "starts": starts,
        "result_count": len(items),
        "unique_course_count": len(seen_ids),
        "duplicate_course_ids": duplicate_ids,
        "next_page": next_page,
        "query_limit_reached": next_page and bool(starts) and starts[-1] + MAX_PAGE_SIZE >= max_results,
        "items": items,
    }


def _name_text(value):
    if isinstance(value, str):
        return value
    if isinstance(value, dict):
        return value.get("pl") or value.get("en") or next(
            (item for item in value.values() if isinstance(item, str)), ""
        )
    return ""


class ProbeClient:
    def __init__(self, base_url, timeout, request_fn=get_json, sleep_fn=time.sleep):
        self.base_url = base_url.rstrip("/")
        self.timeout = timeout
        self.request_fn = request_fn
        self.sleep_fn = sleep_fn
        self.requests = []
        self.last_request_at = None

    def get(self, path, params):
        if self.last_request_at is not None:
            elapsed = time.monotonic() - self.last_request_at
            delay = REQUEST_DELAY_SECONDS - elapsed
            if delay > 0:
                self.sleep_fn(delay)
        self.last_request_at = time.monotonic()

        result = self.request_fn(
            self.base_url, path, params, timeout=self.timeout
        )
        self.requests.append({
            "path": path,
            "params": params,
            "http_status": result.get("http_status"),
            "error": result.get("error"),
        })
        return result.get("data") if result.get("http_status") == 200 else None


def run_probe(
    base_url=DEFAULT_BASE_URL,
    timeout=DEFAULT_TIMEOUT_SECONDS,
    request_fn=get_json,
    sleep_fn=time.sleep,
):
    client = ProbeClient(base_url, timeout, request_fn, sleep_fn)
    faculty_results = []
    course_queries = []

    for query in TARGET_FACULTIES:
        data = client.get("/services/fac/search", {
            "lang": "pl",
            "query": query,
            "fields": "id|name|match",
            "num": MAX_PAGE_SIZE,
            "start": 0,
        })
        items = data.get("items", []) if isinstance(data, dict) else []
        matches = [
            {"id": str(item.get("id")), "name": _name_text(item.get("name")), "match": item.get("match")}
            for item in items if isinstance(item, dict) and item.get("id") is not None
        ]
        exact = [
            item for item in matches
            if item["name"].strip().casefold() == query.casefold()
        ]
        faculty_results.append({
            "query": query,
            "http_status": client.requests[-1]["http_status"],
            "item_count": len(items),
            "next_page": data.get("next_page") if isinstance(data, dict) else None,
            "matches": matches,
            "exact_name_candidates": exact,
            "candidate_is_unambiguous": len(exact) == 1,
        })

        # A non-unique or approximate name match must not silently select a
        # faculty ID. Keep the candidate list in the report for manual review.
        for faculty in exact if len(exact) == 1 else []:
            faculty_id = faculty["id"]
            details = client.get("/services/fac/faculty", {
                "fac_id": faculty_id,
                "fields": "id|name|stats[course_count]",
            })
            descendants = client.get("/services/fac/subfaculties_deep", {
                "fac_id": faculty_id,
            })
            descendant_ids = descendants if isinstance(descendants, list) else []
            stats = details.get("stats") if isinstance(details, dict) else None

            def search_page(start):
                page = client.get("/services/courses/search", {
                    "lang": "pl",
                    "fac_id": faculty_id,
                    "fac_deep": "true",
                    "fields": "course_id|match",
                    "num": MAX_PAGE_SIZE,
                    "start": start,
                })
                return page if isinstance(page, dict) else {"items": [], "next_page": False}

            collected = collect_course_search(search_page)
            course_queries.append({
                "faculty_id": faculty_id,
                "faculty_name": faculty["name"],
                "faculty_stats_course_count": stats.get("course_count") if isinstance(stats, dict) else None,
                "descendant_ids": descendant_ids,
                "descendant_count": len(descendant_ids),
                **collected,
            })

    terms = client.get("/services/terms/terms_index", {
        "term_type": "semester",
        "active_only": "false",
    })
    terms = terms if isinstance(terms, list) else []

    sample_course_id = next(
        (item.get("course_id") for query in course_queries for item in query["items"]
         if isinstance(item, dict) and item.get("course_id") is not None),
        None,
    )
    sample_term_id = next(
        (term.get("id") for term in terms if isinstance(term, dict) and term.get("id") is not None),
        None,
    )
    samples = {}
    if sample_course_id is not None:
        samples["course"] = client.get("/services/courses/course", {
            "course_id": str(sample_course_id),
            "fields": "id|name|profile_url|fac_id|ects_credits_simplified",
        })
        if sample_term_id is not None:
            samples["course_edition"] = client.get("/services/courses/course_edition", {
                "course_id": str(sample_course_id),
                "term_id": str(sample_term_id),
                "fields": "course|term",
            })

    for query in course_queries:
        # USOS documents faculty course_count statistics as approximate. Even a
        # matching count therefore cannot establish a complete catalog snapshot.
        query["completeness"] = "partial" if query["query_limit_reached"] else "unknown"
        query["completeness_reason"] = (
            "The search reached its documented 100-result ceiling while next_page remained true."
            if query["query_limit_reached"] else
            "No independent exact catalogue count is available to prove completeness."
        )

    return {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "base_url": client.base_url,
        "request_count": len(client.requests),
        "requests": client.requests,
        "faculty_searches": faculty_results,
        "course_queries": course_queries,
        "terms_index_count": len(terms),
        "sample_detail_requests": samples,
        "catalog_completeness": "unknown",
        "catalog_completeness_reason": (
            "This probe has no authoritative exact count for courses searchable at a faculty scope."
        ),
    }


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--base-url",
        default=os.environ.get("USOS_API_BASE_URL", DEFAULT_BASE_URL),
        help="USOS installation base URL (default: UWr public installation)",
    )
    parser.add_argument(
        "--timeout",
        type=float,
        default=DEFAULT_TIMEOUT_SECONDS,
        help="per-request timeout in seconds (default: 10)",
    )
    args = parser.parse_args(argv)
    report = run_probe(args.base_url, args.timeout)
    print(json.dumps(report, ensure_ascii=False, indent=2))
    if not report["requests"] or all(item["error"] for item in report["requests"]):
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
