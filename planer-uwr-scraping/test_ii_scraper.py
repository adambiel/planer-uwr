import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from scrapy.http import HtmlResponse

from scrap import build_bundle, main, publish_bundle
from spiders.courses import CoursesSpider
from spiders.offer import OfferSpider


FIXTURES = Path(__file__).parent / "fixtures"
BASE = "https://zapisy.ii.uni.wroc.pl"


def response(path, body):
    return HtmlResponse(BASE + path, body=body.encode(), encoding="utf-8")


def listing(source):
    rows = json.loads((FIXTURES / f"{source}.json").read_text())
    for item in rows:
        for field in ("ects", "exam", "hours", "description"):
            item.pop(field, None)
        if source == "courses":
            item.pop("semester")
    return f'<script id="courses-data" type="application/json">{json.dumps(rows)}</script>'


def details(hours, exam, credits):
    return f"""<table class="table table-infobox"><tbody>
      <tr><th>Egzamin</th><td>{exam}</td></tr>
      <tr><th>Liczba godzin</th><td id="hours">{hours}</td></tr>
      <tr><th><abbr>ECTS</abbr></th><td>{credits}</td></tr>
    </tbody></table><div class="description"><span class="markdown">Opis <b>kursu</b></span></div>"""


class ScraperTests(unittest.TestCase):
    def test_both_sources_preserve_details_and_edition_identity(self):
        semester = '<a class="dropdown-item semester-link" href="/courses/semester/354">2026/27 zimowy</a>'
        courses = CoursesSpider()
        links = list(courses.parse(response("/courses/", semester + listing("courses"))))
        self.assertEqual(len(links), 1)
        request, = links[0].callback(response("/courses/semester/354", listing("courses")))
        course, = request.callback(response("/courses/ai-i-spoeczenstwo-202627-zimowy",
                                             details("<ul><li>15 (sem.)</li></ul>", "Nie", "1")))
        offer, = OfferSpider().parse(response("/offer/", listing("offer")))
        proposal, = offer.callback(response("/offer/2500-advanced-data-mining/",
                                            details("<span>30 (wyk.)</span><span>30 (ćw-prac.)</span>", "Tak", "6")))
        bundle = build_bundle([course], [proposal], partial=False)
        self.assertEqual(bundle["snapshot"]["manifest"]["completeness"], "unknown")
        self.assertEqual(bundle["snapshot"]["manifest"]["errors"], [])
        self.assertEqual([e["termLabel"] for e in bundle["snapshot"]["courseEditions"]], ["2026/27 zimowy", "l"])
        self.assertEqual([m["exam"] for m in bundle["legacyMetadata"]], [False, True])
        self.assertEqual(bundle["legacyMetadata"][0]["hours"], ["15 (sem.)"])
        self.assertEqual(bundle["legacyMetadata"][1]["hours"], ["30 (wyk.)", "30 (ćw-prac.)"])
        self.assertEqual(bundle["legacyMetadata"][0]["description"], "Opis kursu")
        self.assertEqual(bundle["localClassifications"][1]["tags"], [8, 21, 7])

    def test_missing_credits_and_unrecognized_exam_are_unknown(self):
        request, = OfferSpider().parse(response("/offer/", listing("offer")))
        item, = request.callback(response("/offer/2500-advanced-data-mining/", details("", "–", "")))
        bundle = build_bundle([], [item], partial=True)
        self.assertEqual(bundle["snapshot"]["courseEditions"][0]["ects"], {"status": "unknown", "value": None})
        self.assertIsNone(bundle["legacyMetadata"][0]["exam"])
        self.assertEqual(bundle["snapshot"]["manifest"]["completeness"], "partial")

    def test_changed_page_and_external_link_are_rejected(self):
        spider = OfferSpider()
        with self.assertRaises(ValueError):
            list(spider.parse(response("/offer/", "<html></html>")))
        with self.assertRaises(ValueError):
            list(spider.parse(response("/offer/", listing("offer").replace("/offer/", "//example.org/"))))
        request, = spider.parse(response("/offer/", listing("offer")))
        with self.assertRaises(ValueError):
            list(request.callback(response("/offer/2500-advanced-data-mining/", "<html></html>")))
        for path in ("/offer/invalid path", "/offer/foo\\bar", BASE + "/offer/../courses/item",
                     "/offer/%2e%2e/courses/item"):
            body = listing("offer").replace('"/offer/2500-advanced-data-mining/"', json.dumps(path))
            with self.assertRaises(ValueError):
                list(spider.parse(response("/offer/", body)))

    def test_limit_and_full_publication(self):
        rows = json.loads((FIXTURES / "offer.json").read_text())
        body = f'<script id="courses-data">{json.dumps(rows * 2)}</script>'
        self.assertEqual(len(list(OfferSpider(max_details=1).parse(response("/offer/", body)))), 1)
        courses = json.loads((FIXTURES / "courses.json").read_text())
        with tempfile.TemporaryDirectory() as directory, patch("scrap.collect", return_value=(courses, rows)) as fetch:
            output = Path(directory) / "ii.json"
            self.assertEqual(main(["--output", str(output)]), 0)
            fetch.assert_called_once_with(1, output.parent / "ii-cache")
            self.assertFalse(output.exists())
            self.assertEqual(main(["--full", "--output", str(output)]), 0)
            snapshot = json.loads(output.read_text())["snapshot"]
            self.assertEqual(snapshot["manifest"]["completeness"], "unknown")
            self.assertEqual(len(snapshot["courseEditions"]), 2)

    def test_partial_or_invalid_bundle_cannot_replace_previous_file(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory) / "ii.json"
            output.write_text("previous")
            rows = json.loads((FIXTURES / "offer.json").read_text())
            for bundle in (build_bundle([], rows, partial=True), build_bundle([], rows, partial=False)):
                with self.assertRaises(ValueError):
                    publish_bundle(bundle, output)
                self.assertEqual(output.read_text(), "previous")


if __name__ == "__main__":
    unittest.main()
