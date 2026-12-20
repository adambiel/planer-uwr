import json
import tempfile
import unittest
from pathlib import Path
from urllib.parse import parse_qs, urlparse

from usosweb.parser import parse_detail_page, parse_listing_page
from usosweb.scrape import _valid_next_url, run_scrape


ROOT = Path(__file__).parent
BASE = "https://usosweb.uwr.edu.pl"
LIST_URL = BASE + "/kontroler.php?_action=katalog2%2Fprzedmioty%2FszukajPrzedmiotu&jed_org_kod=2812&method=faculty_organized&tab0350_offset=0&tab0350_limit=500"
DETAIL_URL = BASE + "/kontroler.php?_action=katalog2%2Fprzedmioty%2FpokazPrzedmiot&prz_kod=28-MT-S-oAnMat1"


def fixture(name):
    return (ROOT / "fixtures" / name).read_text(encoding="utf-8")


class USOSwebParserTests(unittest.TestCase):
    def test_listing_keeps_only_configured_math_unit_and_description(self):
        page = parse_listing_page(fixture("usosweb_math_list.html"), LIST_URL)
        self.assertEqual(page["declaredCount"], 3)
        self.assertEqual([course["externalId"] for course in page["courses"]], [
            "28-MT-S-oAnMat1", "28-MT-S-oAnMat2AI", "28-MT-S-oAnMat3",
        ])
        self.assertEqual(
            page["courses"][0]["description"],
            "Celem przedmiotu jest poznanie podstawowych metod analizy matematycznej.",
        )
        self.assertIsNone(page["courses"][1]["description"])
        self.assertNotIn("28-INF-S-DOAM", [course["externalId"] for course in page["courses"]])
        self.assertNotIn("callback=", page["courses"][0]["sourceUrl"])

    def test_detail_extracts_ects_as_conditional_raw_text_and_term_metadata(self):
        detail = parse_detail_page(fixture("usosweb_math_detail.html"), DETAIL_URL)
        self.assertEqual(detail["unitName"], "Instytut Matematyczny")
        self.assertEqual(detail["ectsRaw"], "0 LUB 5.00 LUB 11.00 (w zależności od programu)")
        self.assertEqual(detail["terms"][0]["termLabel"], "Semestr zimowy 2026/27")
        self.assertEqual(detail["terms"][0]["periodRaw"], "2026-10-01 - 2027-02-05")
        self.assertIn("60 godzin", detail["terms"][0]["hoursRaw"])
        self.assertIn("Egzamin", detail["terms"][0]["assessmentRaw"])

    def test_detail_rejects_non_math_unit(self):
        body = fixture("usosweb_math_detail.html").replace("Instytut Matematyczny", "Instytut Informatyki")
        with self.assertRaisesRegex(ValueError, "does not belong"):
            parse_detail_page(body, DETAIL_URL)

    def test_details_limit_has_a_hard_upper_bound(self):
        with self.assertRaisesRegex(ValueError, "between 0 and 261"):
            run_scrape(max_details=262, request_fn=lambda _: self.fail("network must not be used"))

    def test_next_page_must_be_https_same_origin_and_advance_offset(self):
        good = BASE + "/kontroler.php?tab0350_offset=0&tabef26_offset=30&tabef26_limit=30"
        bad_host = "https://example.com/kontroler.php?tabef26_offset=30&tabef26_limit=30"
        self.assertTrue(_valid_next_url(good, BASE, 30))
        self.assertFalse(_valid_next_url(bad_host, BASE, 30))
        self.assertFalse(_valid_next_url(good, BASE, 60))

    def test_listing_only_run_is_unknown_and_does_not_issue_detail_requests(self):
        calls = []

        def request(url):
            calls.append(url)
            return 200, url, fixture("usosweb_math_list.html")

        result = run_scrape(max_pages=1, request_fn=request, sleep_fn=lambda _: None)
        self.assertEqual(len(calls), 1)
        self.assertEqual(result["ingestion"]["declaredListingCount"], 3)
        self.assertEqual(result["ingestion"]["uniqueListingCount"], 3)
        self.assertEqual(result["ingestion"]["detailCompleteness"], "unknown")
        self.assertEqual(result["snapshot"]["manifest"]["completeness"], "unknown")

    def test_bounded_detail_run_keeps_ects_unknown_and_is_deterministic(self):
        list_page = fixture("usosweb_math_list.html")
        detail_page = fixture("usosweb_math_detail.html")

        def request(url):
            if "pokazPrzedmiot" in url:
                return 200, url, detail_page
            return 200, url, list_page

        first = run_scrape(max_pages=1, max_details=1, request_fn=request, sleep_fn=lambda _: None)
        second = run_scrape(max_pages=1, max_details=1, request_fn=request, sleep_fn=lambda _: None)
        self.assertEqual(first["snapshot"]["manifest"]["snapshotId"], second["snapshot"]["manifest"]["snapshotId"])
        self.assertEqual(first["ingestion"]["detailsFetched"], 1)
        self.assertEqual(first["snapshot"]["courseEditions"][0]["ects"], {"status": "unknown", "value": None})
        self.assertIn("0 LUB 5.00 LUB 11.00", first["sourceMetadata"][0]["ectsRaw"])
        self.assertEqual(first["ingestion"]["detailCompleteness"], "partial")

    def test_page_cap_marks_listing_partial(self):
        html = fixture("usosweb_math_list.html").replace(
            "<table-nav-bar elements-count='3'></table-nav-bar>",
            "<table-nav-bar elements-count='3' next-page-url='/kontroler.php?tab0350_offset=0&amp;tabef26_offset=3&amp;tabef26_limit=3'></table-nav-bar>",
        )

        def request(url):
            return 200, url, html

        result = run_scrape(max_pages=1, request_fn=request, sleep_fn=lambda _: None)
        self.assertFalse(result["ingestion"]["listTerminalPageReached"])
        self.assertEqual(result["ingestion"]["listingCompleteness"], "partial")

    def test_pagination_follows_source_offset_and_reaches_terminal_page(self):
        first = fixture("usosweb_math_list.html").replace(
            "<table-nav-bar elements-count='3'></table-nav-bar>",
            "<table-nav-bar elements-count='3' next-page-url='/kontroler.php?tab0350_offset=0&amp;tabef26_offset=3&amp;tabef26_limit=3'></table-nav-bar>",
        )
        second = fixture("usosweb_math_list.html")
        calls = []

        def request(url):
            calls.append(url)
            return (200, url, first if len(calls) == 1 else second)

        result = run_scrape(max_pages=2, request_fn=request, sleep_fn=lambda _: None)
        self.assertEqual(len(calls), 2)
        self.assertTrue(result["ingestion"]["listTerminalPageReached"])
        self.assertEqual(result["ingestion"]["listingCountMatchesDeclared"], True)
        self.assertEqual(result["ingestion"]["listingCompleteness"], "unknown")

    def test_persistent_cache_allows_rerun_without_network_requests(self):
        calls = []

        def request(url):
            calls.append(url)
            return (200, url, fixture("usosweb_math_list.html"))

        with tempfile.TemporaryDirectory() as cache:
            run_scrape(max_pages=1, cache_dir=cache, request_fn=request, sleep_fn=lambda _: None)
            self.assertEqual(len(calls), 1)
            again = run_scrape(max_pages=1, cache_dir=cache, request_fn=request, sleep_fn=lambda _: None)
            self.assertEqual(len(calls), 1)
            self.assertEqual(again["ingestion"]["uniqueListingCount"], 3)


if __name__ == "__main__":
    unittest.main()
