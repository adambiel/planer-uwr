"""Bounded, anonymous probe for the public UWr USOSweb course catalog."""

import argparse
import json
import re
import time
from datetime import datetime, timezone
from html.parser import HTMLParser
from urllib.error import HTTPError, URLError
from urllib.parse import urljoin
from urllib.request import Request, urlopen


DEFAULT_BASE_URL = "https://usosweb.uwr.edu.pl"
SEARCH_PATH = "/kontroler.php?_action=katalog2%2Fprzedmioty%2FszukajPrzedmiotu"
MAX_PAGES = 3
REQUEST_DELAY_SECONDS = 0.25


class CatalogParser(HTMLParser):
    """Extract public course links and pagination metadata from a catalog page."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.courses = []
        self.elements_count = None
        self.next_page_url = None
        self._course = None
        self._seen_codes = set()
        self.duplicate_course_link_count = 0

    def handle_starttag(self, tag, attrs):
        attributes = dict(attrs)
        if tag == "table-nav-bar":
            try:
                self.elements_count = int(attributes.get("elements-count", ""))
            except ValueError:
                self.elements_count = None
            self.next_page_url = attributes.get("next-page-url")
        if tag == "a":
            href = attributes.get("href", "")
            if "_action=katalog2/przedmioty/pokazPrzedmiot" not in href:
                return
            match = re.search(r"(?:[?&])prz_kod=([^&]+)", href)
            if match:
                self._course = {"code": match.group(1), "name_parts": []}

    def handle_data(self, data):
        if self._course is not None and data.strip():
            self._course["name_parts"].append(data.strip())

    def handle_endtag(self, tag):
        if tag == "a" and self._course is not None:
            name = " ".join(self._course.pop("name_parts")).strip()
            self._course["name"] = name
            if self._course["code"] in self._seen_codes:
                self.duplicate_course_link_count += 1
            else:
                self._seen_codes.add(self._course["code"])
                self.courses.append(self._course)
            self._course = None


def parse_catalog_page(html, page_url):
    parser = CatalogParser()
    parser.feed(html)
    next_page_url = urljoin(page_url, parser.next_page_url) if parser.next_page_url else None
    return {
        "courses": parser.courses,
        "elements_count": parser.elements_count,
        "next_page_url": next_page_url,
        "duplicate_course_link_count": parser.duplicate_course_link_count,
    }


def get_html(url, timeout=10, opener=None):
    request = Request(url, headers={
        "Accept": "text/html",
        "User-Agent": "PlanerISIM-USOSweb-discovery/0.1 (read-only probe)",
    }, method="GET")
    try:
        with (opener or urlopen)(request, timeout=timeout) as response:
            return {"http_status": response.getcode(), "html": response.read().decode("utf-8", "replace")}
    except HTTPError as error:
        return {"http_status": error.code, "error": str(error)}
    except (URLError, OSError) as error:
        return {"http_status": None, "error": str(error)}


def run_probe(base_url=DEFAULT_BASE_URL, max_pages=2, timeout=10, request_fn=get_html, sleep_fn=time.sleep):
    if not 1 <= max_pages <= MAX_PAGES:
        raise ValueError(f"max_pages must be between 1 and {MAX_PAGES}")
    current_url = urljoin(base_url.rstrip("/") + "/", SEARCH_PATH.lstrip("/"))
    requests = []
    courses = []
    seen_codes = set()
    duplicate_codes = []
    duplicate_link_count = 0
    total = None
    has_more = False

    for page_number in range(max_pages):
        if requests:
            sleep_fn(REQUEST_DELAY_SECONDS)
        result = request_fn(current_url, timeout=timeout)
        requests.append({"url": current_url, "http_status": result.get("http_status"), "error": result.get("error")})
        if result.get("http_status") != 200:
            break
        page = parse_catalog_page(result.get("html", ""), current_url)
        duplicate_link_count += page["duplicate_course_link_count"]
        if page_number == 0:
            total = page["elements_count"]
        for course in page["courses"]:
            if course["code"] in seen_codes:
                duplicate_codes.append(course["code"])
            seen_codes.add(course["code"])
            courses.append(course)
        next_url = page["next_page_url"]
        has_more = bool(next_url)
        if not next_url:
            break
        current_url = next_url

    return {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "base_url": base_url,
        "request_count": len(requests),
        "requests": requests,
        "declared_elements_count": total,
        "parsed_course_count": len(courses),
        "unique_course_count": len(seen_codes),
        "duplicate_course_codes": duplicate_codes,
        "duplicate_course_link_count": duplicate_link_count,
        "has_more_pages": has_more,
        # A count emitted by the same HTML source cannot independently prove
        # that pagination and parsing exposed every catalog item.
        "catalog_completeness": "partial" if has_more else "unknown",
        "courses": courses,
    }


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base-url", default=DEFAULT_BASE_URL)
    parser.add_argument("--max-pages", type=int, default=2, choices=range(1, MAX_PAGES + 1))
    parser.add_argument("--timeout", type=int, default=10)
    args = parser.parse_args(argv)
    report = run_probe(args.base_url, args.max_pages, args.timeout)
    print(json.dumps(report, ensure_ascii=False, indent=2))
    return 0 if report["request_count"] and all(r["http_status"] == 200 for r in report["requests"]) else 1


if __name__ == "__main__":
    raise SystemExit(main())
